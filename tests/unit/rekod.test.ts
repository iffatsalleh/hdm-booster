import { describe, it, expect, vi } from 'vitest';
import {
  canEdit, cellText, monthGrid, monthName, shiftMonth, weightSeries, MEASURE_REQUIRED_MSG, dayLabel, editableDates, emptyForm, fastingHours, flushPending, formFromLog, readPending, streak, toPayload,
  writePending, type RekodForm,
} from '../../src/lib/rekod';

const mem = () => {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) };
};
const form = (p: Partial<RekodForm>): RekodForm => ({ ...emptyForm(), ...p });

describe('toPayload', () => {
  it('turns typed text into numbers, comma decimals allowed', () => {
    const r = toPayload(form({ weight_kg: '75,5', protein_g: '140', water_l: '2.5', sleep_h: '7', mood: '4' }));
    expect(r.ok && r.payload).toMatchObject({ weight_kg: 75.5, protein_g: 140, water_l: 2.5, sleep_h: 7, mood: 4, exercise: null });
  });
  it('empty form is refused', () => {
    expect(toPayload(emptyForm())).toEqual({ ok: false, error: 'Isi sekurang-kurangnya satu maklumat sebelum simpan.' });
  });
  it('ranges match the database', () => {
    expect(toPayload(form({ weight_kg: '8' })).ok).toBe(false);
    expect(toPayload(form({ protein_g: '12.5' })).ok).toBe(false);
    expect(toPayload(form({ sleep_h: '25' })).ok).toBe(false);
    expect(toPayload(form({ weight_kg: 'abc' })).ok).toBe(false);
  });
  it('eating window needs both times', () => {
    expect(toPayload(form({ eat_start: '12:00' })).ok).toBe(false);
    expect(toPayload(form({ eat_start: '12:00', eat_end: '20:00' })).ok).toBe(true);
  });
  it('exercise details only kept when exercise is yes', () => {
    const no = toPayload(form({ exercise: 'tidak', exercise_type: 'Gym', exercise_min: '30' }));
    expect(no.ok && no.payload).toMatchObject({ exercise: false, exercise_type: null, exercise_min: null });
    const yes = toPayload(form({ exercise: 'ya', exercise_type: ' Gym ', exercise_min: '30' }));
    expect(yes.ok && yes.payload).toMatchObject({ exercise: true, exercise_type: 'Gym', exercise_min: 30 });
  });
  it('round-trips through formFromLog', () => {
    const r = toPayload(form({ weight_kg: '80', exercise: 'ya', exercise_min: '20', note: 'ok' }));
    if (!r.ok) throw new Error('bad');
    expect(toPayload(formFromLog({ log_date: '2026-12-01', ...r.payload }))).toEqual(r);
  });
});

describe('dates', () => {
  it('today plus 7 days back, newest first', () => {
    const d = editableDates('2026-12-10');
    expect(d).toHaveLength(8);
    expect(d[0]).toBe('2026-12-10');
    expect(d[7]).toBe('2026-12-03');
    expect(canEdit('2026-12-03', '2026-12-10')).toBe(true);
    expect(canEdit('2026-12-02', '2026-12-10')).toBe(false);
    expect(canEdit('2026-12-11', '2026-12-10')).toBe(false);
  });
  it('labels', () => {
    expect(dayLabel('2026-12-10', '2026-12-10')).toBe('Hari ini');
    expect(dayLabel('2026-12-09', '2026-12-10')).toBe('Semalam');
    expect(dayLabel('2026-12-06', '2026-12-10')).toBe('Ahd 06/12');
  });
  it('fasting hours, including windows past midnight', () => {
    expect(fastingHours('12:00', '20:00')).toBe(16);
    expect(fastingHours('20:00', '02:00')).toBe(18);
    expect(fastingHours('x', '20:00')).toBeNull();
  });
  it('streak counts back from today, or from yesterday when today is empty', () => {
    expect(streak(['2026-12-10', '2026-12-09', '2026-12-08', '2026-12-06'], '2026-12-10')).toBe(3);
    expect(streak(['2026-12-09', '2026-12-08'], '2026-12-10')).toBe(2);
    expect(streak(['2026-12-07'], '2026-12-10')).toBe(0);
  });
});

describe('pending queue', () => {
  const p = { weight_kg: 80, protein_g: null, kcal: null, water_l: null, eat_start: null, eat_end: null, exercise: null,
    exercise_type: null, exercise_min: null, sleep_h: null, mood: null, note: null,
    arm_cm: null, waist_cm: null, hip_cm: null, chest_cm: null, thigh_cm: null, height_cm: null };
  it('sends queued saves and clears them', async () => {
    const st = mem();
    writePending('u1', { '2026-12-09': p, '2026-12-10': p }, st);
    const send = vi.fn(async () => ({}));
    const r = await flushPending('u1', send, () => true, st);
    expect(r.sent).toEqual(['2026-12-09', '2026-12-10']);
    expect(readPending('u1', st)).toEqual({});
  });
  it('network failure keeps the item; server rejection drops it', async () => {
    const st = mem();
    writePending('u1', { '2026-12-01': p, '2026-12-09': p }, st);
    const send = vi.fn(async (d: string) => { throw new Error(d === '2026-12-01' ? 'rejected' : 'offline'); });
    const r = await flushPending('u1', send, (e) => (e as Error).message === 'offline', st);
    expect(r.dropped).toEqual(['2026-12-01']);
    expect(Object.keys(readPending('u1', st))).toEqual(['2026-12-09']);
  });
  it('queues are per user', () => {
    const st = mem();
    writePending('u1', { '2026-12-09': p }, st);
    expect(readPending('u2', st)).toEqual({});
  });
});

describe('measurements (first record only)', () => {
  const all = { height_cm: '170', arm_cm: '32', chest_cm: '98', waist_cm: '90', hip_cm: '100', thigh_cm: '55' };
  it('required when asked, all six', () => {
    expect(toPayload(form({ weight_kg: '80' }), { requireMeasures: true })).toEqual({ ok: false, error: MEASURE_REQUIRED_MSG });
    expect(toPayload(form({ weight_kg: '80', ...all, thigh_cm: '' }), { requireMeasures: true }).ok).toBe(false);
    const r = toPayload(form({ weight_kg: '80', ...all }), { requireMeasures: true });
    expect(r.ok && r.payload).toMatchObject({ height_cm: 170, arm_cm: 32, thigh_cm: 55 });
  });
  it('optional afterwards, but still range-checked', () => {
    expect(toPayload(form({ weight_kg: '80' })).ok).toBe(true);
    expect(toPayload(form({ arm_cm: '5' })).ok).toBe(false);
    expect(toPayload(form({ waist_cm: '88.5' })).ok).toBe(true);
  });
});

describe('calendar', () => {
  it('Monday-first weeks with blanks outside the month', () => {
    const g = monthGrid('2026-12'); // 1 Dec 2026 is a Tuesday
    expect(g[0]).toEqual([null, '2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05', '2026-12-06']);
    expect(g.flat().filter(Boolean)).toHaveLength(31);
    expect(g.every((w) => w.length === 7)).toBe(true);
  });
  it('month navigation and names', () => {
    expect(shiftMonth('2026-12', 1)).toBe('2027-01');
    expect(shiftMonth('2026-01', -1)).toBe('2025-12');
    expect(monthName('2026-12')).toBe('Disember 2026');
  });
  it('cell text shows the weight, or a tick for a day without weight', () => {
    expect(cellText({ weight_kg: 78.4 })).toBe('78.4');
    expect(cellText({ weight_kg: null })).toBe('✓');
    expect(cellText(undefined)).toBeNull();
  });
});

describe('weightSeries', () => {
  it('oldest first, start weight prepended the day before the first log', () => {
    const s = weightSeries([
      { log_date: '2026-12-12', weight_kg: 78 }, { log_date: '2026-12-10', weight_kg: 79 }, { log_date: '2026-12-11', weight_kg: null },
    ], 80);
    expect(s).toEqual([{ date: '2026-12-09', kg: 80 }, { date: '2026-12-10', kg: 79 }, { date: '2026-12-12', kg: 78 }]);
    expect(weightSeries([], 80)).toEqual([]);
    // program start known: chart begins at that weigh-in, earlier logs and the onboarding weight are left out
    expect(weightSeries([
      { log_date: '2026-12-13', weight_kg: 75.2 }, { log_date: '2026-12-10', weight_kg: 76.9 }, { log_date: '2026-12-09', weight_kg: 76.9 },
    ], 76.9, '2026-12-10')).toEqual([{ date: '2026-12-10', kg: 76.9 }, { date: '2026-12-13', kg: 75.2 }]);
    expect(weightSeries([{ log_date: '2026-12-10', weight_kg: 79 }], null)).toEqual([{ date: '2026-12-10', kg: 79 }]);
  });
});
