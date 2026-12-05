export type TdeeInput = {
  sex: 'L' | 'P';
  age: number;
  heightCm: number;
  weightKg: number;
  activity: 1 | 2 | 3 | 4 | 5;
};

const FACTORS = [1.2, 1.375, 1.55, 1.725, 1.9];

export function calcTdee(i: TdeeInput) {
  const bmr = 10 * i.weightKg + 6.25 * i.heightCm - 5 * i.age + (i.sex === 'L' ? 5 : -161);
  const tdee = bmr * FACTORS[i.activity - 1];
  const deficits = [
    { label: 'Ringan (-15%)', pct: 15 },
    { label: 'Sederhana (-20%)', pct: 20 },
    { label: 'Agresif (-25%)', pct: 25 },
  ].map((d) => ({ ...d, kcal: Math.round(tdee * (1 - d.pct / 100)) }));
  const target = deficits[1].kcal;
  const proteinG = Math.round(1.8 * i.weightKg);
  const fatG = Math.round((0.25 * target) / 9);
  const carbG = Math.round((target - proteinG * 4 - fatG * 9) / 4);
  // water: 35 ml per kg body weight; fiber: 14 g per 1,000 kcal eaten (at least 25 g)
  const waterL = Math.round(i.weightKg * 0.035 * 10) / 10;
  const fiberG = Math.max(25, Math.round((target / 1000) * 14));
  return {
    bmr,
    tdee,
    deficits,
    waterL,
    fiberG,
    proteinG: { min: Math.round(1.6 * i.weightKg), max: Math.round(2.0 * i.weightKg) },
    macros: { proteinG, fatG, carbG },
  };
}

/** Latest recorded weight (and height) from Rekod logs, newest date wins; null when none. */
export function latestMeasures(logs: readonly { log_date: string; weight_kg: number | null; height_cm?: number | null }[]) {
  const sorted = [...logs].sort((a, b) => (a.log_date < b.log_date ? 1 : -1));
  const w = sorted.find((l) => l.weight_kg !== null && l.weight_kg !== undefined);
  const h = sorted.find((l) => l.height_cm !== null && l.height_cm !== undefined);
  return {
    weightKg: w ? Number(w.weight_kg) : null,
    weightDate: w ? w.log_date : null,
    heightCm: h ? Number(h.height_cm) : null,
  };
}

type ProfileLike = Record<string, unknown>;

/**
 * Today's TDEE input from the profile (sex, age, activity) with the latest Rekod weight/height, falling back to the
 * onboarding values. `missing` names what the profile still lacks (then input is null).
 */
export function autoTdeeInput(
  p: ProfileLike | null | undefined,
  latest: { weightKg: number | null; heightCm: number | null },
  year: number,
): { input: TdeeInput | null; weightFrom: 'rekod' | 'mula' | null } {
  const sex = p?.sex === 'L' || p?.sex === 'P' ? p.sex : null;
  const by = Number(p?.birth_year);
  const age = Number.isFinite(by) && by > 1900 ? year - by : NaN;
  const act = Number(p?.activity_level);
  const h = latest.heightCm ?? (Number(p?.height_cm) || NaN);
  const start = Number(p?.start_weight_kg) || NaN;
  const w = latest.weightKg ?? start;
  const weightFrom = latest.weightKg !== null ? 'rekod' : Number.isFinite(start) ? 'mula' : null;
  if (!sex || !(age >= 1 && age <= 120) || !(act >= 1 && act <= 5) || !(h > 0 && h <= 300) || !(w > 0 && w <= 500)) {
    return { input: null, weightFrom };
  }
  return { input: { sex, age, heightCm: h, weightKg: w, activity: act as 1 | 2 | 3 | 4 | 5 }, weightFrom };
}
