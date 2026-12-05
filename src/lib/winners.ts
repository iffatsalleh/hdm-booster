// Prize categories (Admin > Pemenang): top 10 by kg lost and top 10 by % lost. The % list includes everyone;
// members placed in the kg prizes (top KG_PRIZES) carry a "Menang KG" note there so the admin can decide.
// Facts come from admin_weight_board; ranking happens here (unit-tested).

export type BoardRow = {
  uid: string;
  full_name: string | null;
  email: string | null;
  phone: string | null;
  sex?: string | null;
  start_kg: number | string;
  start_date?: string | null;
  latest_kg: number | string;
  latest_date: string;
  first_log: string | null;
  weigh_ins: number;
  photos: number;
};

export type Scored = BoardRow & { startKg: number; latestKg: number; lostKg: number; lostPct: number; flags: string[] };

export const TOP_N = 10;
/** kg prize places (Johan + 2nd..5th on the sales page). */
export const KG_PRIZES = 5;

/** Reasons the admin should look twice before awarding. */
export function flagsFor(r: { startKg: number; latestKg: number; lostPct: number; weigh_ins: number; photos: number }): string[] {
  const f: string[] = [];
  if (r.lostPct > 25) f.push('Turun lebih 25%: semak berat');
  if (r.weigh_ins < 4) f.push('Kurang 4 rekod berat');
  if (r.photos < 2) f.push('Tiada gambar sebelum & terkini');
  return f;
}

export function score(rows: readonly BoardRow[]): Scored[] {
  return rows.map((r) => {
    const startKg = Number(r.start_kg);
    const latestKg = Number(r.latest_kg);
    const lostKg = Math.round((startKg - latestKg) * 10) / 10;
    const lostPct = startKg > 0 ? Math.round((lostKg / startKg) * 1000) / 10 : 0;
    const base = { ...r, startKg, latestKg, lostKg, lostPct, flags: [] as string[] };
    return { ...base, flags: flagsFor(base) };
  }).filter((r) => Number.isFinite(r.lostKg) && r.lostKg > 0);
}

/** Ranked lists (best first; ties keep the earlier latest date) and the kg prize place of each kg winner. */
export function rankWinners(rows: readonly BoardRow[]) {
  const all = score(rows);
  const byDate = (a: Scored, b: Scored) => (a.latest_date < b.latest_date ? -1 : a.latest_date > b.latest_date ? 1 : 0);
  const kg = [...all].sort((a, b) => b.lostKg - a.lostKg || b.lostPct - a.lostPct || byDate(a, b));
  const pct = [...all].sort((a, b) => b.lostPct - a.lostPct || b.lostKg - a.lostKg || byDate(a, b));
  const kgPlace = new Map(kg.slice(0, KG_PRIZES).map((r, i) => [r.uid, i + 1]));
  return { kg: kg.slice(0, TOP_N), pct: pct.slice(0, TOP_N), kgPlace, total: all.length, all };
}

export type BoardSummary = {
  lostTotalKg: number; losers: number; weighed: number; avgKg: number; avgPct: number;
  bySex: Record<'L' | 'P' | '?', { n: number; kg: number }>;
};

/** Totals over every member with a weight: kg lost (only losses count), averages, and kg lost by sex. */
export function summarize(rows: readonly BoardRow[]): BoardSummary {
  const losers = score(rows);
  const r1 = (n: number) => Math.round(n * 10) / 10;
  const bySex: BoardSummary['bySex'] = { L: { n: 0, kg: 0 }, P: { n: 0, kg: 0 }, '?': { n: 0, kg: 0 } };
  for (const r of losers) {
    const k = r.sex === 'L' || r.sex === 'P' ? r.sex : '?';
    bySex[k].n++;
    bySex[k].kg = r1(bySex[k].kg + r.lostKg);
  }
  const lostTotalKg = r1(losers.reduce((a, r) => a + r.lostKg, 0));
  return {
    lostTotalKg,
    losers: losers.length,
    weighed: rows.length,
    avgKg: losers.length ? r1(lostTotalKg / losers.length) : 0,
    avgPct: losers.length ? r1(losers.reduce((a, r) => a + r.lostPct, 0) / losers.length) : 0,
    bySex,
  };
}
