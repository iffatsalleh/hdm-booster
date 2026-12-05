import { describe, it, expect } from 'vitest';
import { autoTdeeInput, calcTdee, latestMeasures } from '../../src/lib/tdee';

describe('calcTdee', () => {
  it('male example', () => {
    const t = calcTdee({ sex: 'L', age: 30, heightCm: 175, weightKg: 80, activity: 3 });
    expect(t.bmr).toBeCloseTo(1748.75, 1);
    expect(Math.round(t.tdee)).toBe(2711);
    expect(t.proteinG).toEqual({ min: 128, max: 160 });
    expect(t.deficits.map((d) => d.label)).toEqual(['Ringan (-15%)', 'Sederhana (-20%)', 'Agresif (-25%)']);
    expect(t.deficits.map((d) => d.pct)).toEqual([15, 20, 25]);
    expect(t.deficits.map((d) => d.kcal)).toEqual([2304, 2168, 2033]);
    expect(t.macros).toEqual({ proteinG: 144, fatG: 60, carbG: 263 });
  });
  it('female bmr', () => {
    expect(calcTdee({ sex: 'P', age: 30, heightCm: 160, weightKg: 60, activity: 1 }).bmr).toBeCloseTo(1289, 0);
  });
});

describe('auto TDEE from Rekod', () => {
  const profile = { sex: 'L', birth_year: 1990, height_cm: 170, start_weight_kg: 85, activity_level: 2 };
  it('uses the newest recorded weight and height', () => {
    const m = latestMeasures([
      { log_date: '2026-12-01', weight_kg: 84, height_cm: 171 },
      { log_date: '2026-12-05', weight_kg: 82.5 },
      { log_date: '2026-12-06', weight_kg: null },
    ]);
    expect(m).toEqual({ weightKg: 82.5, weightDate: '2026-12-05', heightCm: 171 });
    const r = autoTdeeInput(profile, m, 2026);
    expect(r).toEqual({ input: { sex: 'L', age: 36, heightCm: 171, weightKg: 82.5, activity: 2 }, weightFrom: 'rekod' });
  });
  it('falls back to the onboarding weight, and needs sex/age/activity', () => {
    const none = latestMeasures([]);
    expect(autoTdeeInput(profile, none, 2026).input?.weightKg).toBe(85);
    expect(autoTdeeInput(profile, none, 2026).weightFrom).toBe('mula');
    expect(autoTdeeInput({ ...profile, sex: null }, none, 2026).input).toBeNull();
    expect(autoTdeeInput({ ...profile, activity_level: null }, none, 2026).input).toBeNull();
  });
  it('a lower weight lowers TDEE', () => {
    const a = calcTdee(autoTdeeInput(profile, { weightKg: 85, heightCm: null }, 2026).input!).tdee;
    const b = calcTdee(autoTdeeInput(profile, { weightKg: 80, heightCm: null }, 2026).input!).tdee;
    expect(b).toBeLessThan(a);
  });
});

describe('water and fiber targets', () => {
  it('water 35 ml/kg, fiber 14 g per 1,000 kcal (min 25 g)', () => {
    const r = calcTdee({ sex: 'L', age: 36, heightCm: 170, weightKg: 80, activity: 2 });
    expect(r.waterL).toBe(2.8);
    expect(r.fiberG).toBe(Math.max(25, Math.round((r.deficits[1].kcal / 1000) * 14)));
    const small = calcTdee({ sex: 'P', age: 60, heightCm: 150, weightKg: 45, activity: 1 });
    expect(small.fiberG).toBeGreaterThanOrEqual(25);
  });
});
