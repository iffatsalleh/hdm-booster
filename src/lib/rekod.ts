// Daily tracker (Rekod harian) helpers, unit-tested: form <-> payload, editable dates (today + 7 days back, MYT),
// fasting hours, streak, and a small per-user queue in localStorage for saves that failed (offline / network).

export type DailyLog = {
  log_date: string;
  weight_kg: number | null;
  protein_g: number | null;
  kcal: number | null;
  water_l: number | null;
  eat_start: string | null;
  eat_end: string | null;
  exercise: boolean | null;
  exercise_type: string | null;
  exercise_min: number | null;
  sleep_h: number | null;
  mood: number | null;
  note: string | null;
  updated_at?: string;
};

/** Form state: every field as typed text ('' = empty), exercise as 'ya' | 'tidak' | ''. */
export type RekodForm = {
  weight_kg: string; protein_g: string; kcal: string; water_l: string; eat_start: string; eat_end: string;
  exercise: '' | 'ya' | 'tidak'; exercise_type: string; exercise_min: string; sleep_h: string; mood: string; note: string;
};

export type Payload = Omit<DailyLog, 'log_date' | 'updated_at'>;

export const EDIT_DAYS = 7;
const DAY_MS = 86_400_000;

export const emptyForm = (): RekodForm => ({
  weight_kg: '', protein_g: '', kcal: '', water_l: '', eat_start: '', eat_end: '', exercise: '', exercise_type: '',
  exercise_min: '', sleep_h: '', mood: '', note: '',
});

const str = (v: unknown) => (v === null || v === undefined ? '' : String(v));

export function formFromLog(l: DailyLog | null | undefined): RekodForm {
  if (!l) return emptyForm();
  return {
    weight_kg: str(l.weight_kg), protein_g: str(l.protein_g), kcal: str(l.kcal), water_l: str(l.water_l),
    eat_start: str(l.eat_start), eat_end: str(l.eat_end),
    exercise: l.exercise === true ? 'ya' : l.exercise === false ? 'tidak' : '',
    exercise_type: str(l.exercise_type), exercise_min: str(l.exercise_min), sleep_h: str(l.sleep_h),
    mood: str(l.mood), note: str(l.note),
  };
}

/** Same ranges as save_daily_log (db/migrations/0008). */
const RANGES: Record<string, [number, number, string, boolean]> = {
  weight_kg: [20, 400, 'Berat', false],
  protein_g: [0, 1000, 'Protein', true],
  kcal: [0, 10000, 'Kalori', true],
  water_l: [0, 15, 'Air', false],
  exercise_min: [0, 600, 'Minit senaman', true],
  sleep_h: [0, 24, 'Tidur', false],
};

const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

/** Validated payload, or the first problem in BM. */
export function toPayload(f: RekodForm): { ok: true; payload: Payload } | { ok: false; error: string } {
  const num = (k: keyof typeof RANGES): number | null | string => {
    const raw = (f as Record<string, string>)[k].trim().replace(',', '.');
    if (raw === '') return null;
    const n = Number(raw);
    const [lo, hi, label, int] = RANGES[k];
    if (!Number.isFinite(n) || n < lo || n > hi || (int && !Number.isInteger(n))) return `${label} mesti antara ${lo} dan ${hi}.`;
    return n;
  };
  const out: Record<string, unknown> = {};
  for (const k of Object.keys(RANGES)) {
    const v = num(k);
    if (typeof v === 'string') return { ok: false, error: v };
    out[k] = v;
  }
  const s = f.eat_start.trim();
  const e = f.eat_end.trim();
  if ((s && !TIME_RE.test(s)) || (e && !TIME_RE.test(e))) return { ok: false, error: 'Masa makan tidak sah.' };
  if (!!s !== !!e) return { ok: false, error: 'Isi kedua-dua masa mula dan tamat makan, atau biar kedua-duanya kosong.' };
  const mood = f.mood.trim() ? Number(f.mood) : null;
  if (mood !== null && !(Number.isInteger(mood) && mood >= 1 && mood <= 5)) return { ok: false, error: 'Mood mesti 1 hingga 5.' };
  const ex = f.exercise === 'ya' ? true : f.exercise === 'tidak' ? false : null;
  const type = f.exercise_type.trim();
  const note = f.note.trim();
  if (type.length > 60) return { ok: false, error: 'Jenis senaman terlalu panjang (maksimum 60 aksara).' };
  if (note.length > 500) return { ok: false, error: 'Nota terlalu panjang (maksimum 500 aksara).' };
  const payload: Payload = {
    weight_kg: out.weight_kg as number | null,
    protein_g: out.protein_g as number | null,
    kcal: out.kcal as number | null,
    water_l: out.water_l as number | null,
    eat_start: s || null,
    eat_end: e || null,
    exercise: ex,
    exercise_type: ex ? type || null : null,
    exercise_min: ex ? (out.exercise_min as number | null) : null,
    sleep_h: out.sleep_h as number | null,
    mood,
    note: note || null,
  };
  const filled = Object.values(payload).some((v) => v !== null);
  if (!filled) return { ok: false, error: 'Isi sekurang-kurangnya satu maklumat sebelum simpan.' };
  return { ok: true, payload };
}

const dayNum = (iso: string) => Math.round(Date.parse(iso + 'T00:00:00Z') / DAY_MS);
const isoOf = (n: number) => new Date(n * DAY_MS).toISOString().slice(0, 10);

/** Dates a participant may fill: today first, then the 7 days before. */
export function editableDates(today: string): string[] {
  const t = dayNum(today);
  return Array.from({ length: EDIT_DAYS + 1 }, (_, i) => isoOf(t - i));
}

export function canEdit(date: string, today: string): boolean {
  const d = dayNum(date) - dayNum(today);
  return d <= 0 && d >= -EDIT_DAYS;
}

/** "Hari ini" / "Semalam" / weekday + DD/MM. */
export function dayLabel(date: string, today: string): string {
  const d = dayNum(today) - dayNum(date);
  if (d === 0) return 'Hari ini';
  if (d === 1) return 'Semalam';
  const days = ['Ahd', 'Isn', 'Sel', 'Rab', 'Kha', 'Jum', 'Sab'];
  const [, m, dd] = date.split('-');
  return `${days[new Date(date + 'T00:00:00Z').getUTCDay()]} ${dd}/${m}`;
}

/** Hours fasted from eating-window end to the next start (e.g. eat 12:00–20:00 -> 16). */
export function fastingHours(start: string, end: string): number | null {
  if (!TIME_RE.test(start) || !TIME_RE.test(end)) return null;
  const mins = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3));
  let eat = mins(end) - mins(start);
  if (eat < 0) eat += 24 * 60;
  return Math.round(((24 * 60 - eat) / 60) * 10) / 10;
}

/** Consecutive days with a log ending today (or yesterday, so an unfilled today does not break it yet). */
export function streak(dates: readonly string[], today: string): number {
  const have = new Set(dates);
  let d = dayNum(today);
  if (!have.has(isoOf(d))) d -= 1;
  let n = 0;
  while (have.has(isoOf(d))) {
    n++;
    d--;
  }
  return n;
}

// ---------- pending saves (device queue) ----------

type Pending = Record<string, Payload>;
const pendingKey = (uid: string) => `hdm_rekod_pending_${uid}`;

export function readPending(uid: string, store: Pick<Storage, 'getItem'> | null = safeStorage()): Pending {
  try {
    const v = store?.getItem(pendingKey(uid));
    const o = v ? JSON.parse(v) : {};
    return o && typeof o === 'object' && !Array.isArray(o) ? (o as Pending) : {};
  } catch {
    return {};
  }
}

export function writePending(uid: string, p: Pending, store: Pick<Storage, 'setItem' | 'removeItem'> | null = safeStorage()) {
  try {
    if (Object.keys(p).length) store?.setItem(pendingKey(uid), JSON.stringify(p));
    else store?.removeItem(pendingKey(uid));
  } catch {
    /* private mode: queue lives only in memory for this visit */
  }
}

function safeStorage(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

/**
 * Send every queued save. Network-type failures keep the item; a rejection by the server (bad data, date no longer
 * editable) drops it so it cannot block the queue forever. Returns the dates sent and the dates dropped.
 */
export async function flushPending(
  uid: string,
  send: (date: string, p: Payload) => Promise<unknown>,
  isRetryable: (e: unknown) => boolean,
  store: (Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>) | null = safeStorage(),
): Promise<{ sent: string[]; dropped: string[] }> {
  const q = readPending(uid, store);
  const sent: string[] = [];
  const dropped: string[] = [];
  for (const date of Object.keys(q).sort()) {
    try {
      await send(date, q[date]);
      sent.push(date);
      delete q[date];
    } catch (e) {
      if (isRetryable(e)) break;
      dropped.push(date);
      delete q[date];
    }
  }
  writePending(uid, q, store);
  return { sent, dropped };
}
