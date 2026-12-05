import { describe, it, expect } from 'vitest';
import { rankWinners, score, TOP_N } from '../../src/lib/winners';

const row = (uid: string, start: number, latest: number, extra: Partial<{ weigh_ins: number; photos: number }> = {}) => ({
  uid, full_name: uid, email: null, phone: null, start_kg: String(start), latest_kg: latest,
  latest_date: '2027-03-10', first_log: '2026-12-10', weigh_ins: 10, photos: 3, ...extra,
});

describe('prize ranking', () => {
  it('kg and % lists best first, top 10 each; % includes kg winners, marked with their kg place', () => {
    const rows = [row('a', 120, 100), row('b', 110, 96), row('f', 60, 51), row('g', 70, 70)];
    const r = rankWinners(rows);
    expect(r.kg.map((x) => x.uid)).toEqual(['a', 'b', 'f']); // 20, 14, 9 kg
    expect(r.pct.map((x) => x.uid)).toEqual(['a', 'f', 'b']); // 16.7%, 15%, 12.7%
    expect(r.kgPlace.get('a')).toBe(1);
    expect(r.kgPlace.get('f')).toBe(3);
    expect(r.total).toBe(3); // no loss -> left out
  });
  it('lists stop at 10', () => {
    const many = Array.from({ length: 15 }, (_, i) => row(`u${i}`, 100, 99 - i));
    const r = rankWinners(many);
    expect(r.kg).toHaveLength(TOP_N);
    expect(r.pct).toHaveLength(TOP_N);
    expect(r.kgPlace.size).toBe(5);
  });
  it('flags implausible or thin evidence', () => {
    const [s] = score([row('x', 100, 70, { weigh_ins: 2, photos: 0 })]);
    expect(s.lostKg).toBe(30);
    expect(s.lostPct).toBe(30);
    expect(s.flags).toHaveLength(3);
  });
});
