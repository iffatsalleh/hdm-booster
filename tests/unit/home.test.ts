import { describe, it, expect } from 'vitest';
import { countdownParts, daysLeft, heroMode, startInstant, packageLabel, ebookStats, firstName, initials, phaseIndex } from '../../src/lib/home';

const packages = [
  { id: 'basic', name: 'Pakej Basic', items: ['ebook_strategi', 'graduation', 'group_hdm', 'sistem', 'tdee'] },
  {
    id: 'complete', name: 'Pakej Complete',
    items: ['ebook_emergency', 'ebook_food_swap', 'ebook_muscle_mania', 'ebook_strategi', 'ebook_supplement', 'ebook_tas',
      'ebook_traditional_remedy', 'graduation', 'group_hdm', 'group_muscle_mania', 'sistem', 'tdee'],
  },
  { id: 'upgrade_a_b', name: 'Naik Taraf A ke B', items: ['ebook_muscle_mania'] },
];

describe('countdown', () => {
  it('program start is 00:00 MYT', () => {
    expect(new Date(startInstant('2026-12-10')).toISOString()).toBe('2026-12-09T16:00:00.000Z');
  });

  it('splits the remaining time', () => {
    const start = startInstant('2026-12-10');
    const now = start - (25 * 86400 + 8 * 3600 + 14 * 60 + 52) * 1000;
    expect(countdownParts(start, now)).toEqual({ days: 25, hours: 8, minutes: 14, seconds: 52, done: false });
  });

  it('boundary: 00:30 MYT on 09/12/2026 -> 0 days 23:30:00, and the "N hari" text agrees with the grid', () => {
    const now = Date.parse('2026-12-09T00:30:00+08:00');
    const c = countdownParts(startInstant('2026-12-10'), now);
    expect(c).toEqual({ days: 0, hours: 23, minutes: 30, seconds: 0, done: false });
    expect(daysLeft('2026-12-10', now)).toBe(c.days);
  });

  it('daysLeft is floor(remaining ms / 1 day) from 00:00 MYT', () => {
    expect(daysLeft('2026-12-10', Date.parse('2026-12-08T23:59:59+08:00'))).toBe(1);
    expect(daysLeft('2026-12-10', Date.parse('2026-12-09T00:00:00+08:00'))).toBe(1);
    expect(daysLeft('2026-12-10', Date.parse('2026-12-09T00:00:01+08:00'))).toBe(0);
    expect(daysLeft('2026-12-10', Date.parse('2026-11-14T22:20:00+08:00'))).toBe(25);
    expect(daysLeft('2026-12-10', Date.parse('2026-12-11T09:00:00+08:00'))).toBe(0);
  });

  it('clamps at zero once started', () => {
    expect(countdownParts(1000, 5000)).toEqual({ days: 0, hours: 0, minutes: 0, seconds: 0, done: true });
  });
});

describe('packageLabel', () => {
  it('complete when every complete item is held', () => {
    const all = new Set(packages[1].items);
    expect(packageLabel(all, packages)).toEqual({ id: 'complete', label: 'HDM BOOSTER COMPLETE' });
  });
  it('basic when basic items are held', () => {
    expect(packageLabel(new Set(packages[0].items), packages)).toEqual({ id: 'basic', label: 'HDM BOOSTER BASIC' });
  });
  it('partial / none', () => {
    expect(packageLabel(new Set(['tdee']), packages)).toEqual({ id: 'separa', label: 'Akses separa' });
    expect(packageLabel(new Set(), packages)).toEqual({ id: 'tiada', label: 'Tiada pakej aktif' });
  });
});

describe('ebookStats', () => {
  const ebooks = ['ebook_strategi', 'ebook_muscle_mania', 'ebook_tas'].map((k) => ({ item_key: k }));
  it('counts unlocked and locked ebooks', () => {
    expect(ebookStats(ebooks, new Set(['ebook_strategi', 'tdee']))).toEqual({ open: 1, total: 3, locked: 2 });
  });
});

describe('names', () => {
  it('firstName / initials', () => {
    expect(firstName('  Ali Bin Abu ')).toBe('Ali');
    expect(initials('Ali Bin Abu')).toBe('AL');
    expect(initials('')).toBe('?');
    expect(firstName(null)).toBe('');
  });
});

describe('phaseIndex', () => {
  const phases = [
    { key: 'rejab' as const, start: '2026-12-10', end: '2027-01-08' },
    { key: 'syaaban' as const, start: '2027-01-09', end: '2027-02-07' },
    { key: 'ramadan' as const, start: '2027-02-08', end: '2027-03-09' },
  ];
  it('before start highlights the first phase', () => {
    expect(phaseIndex(phases, '2026-11-14')).toBe(0);
  });
  it('current phase', () => {
    expect(phaseIndex(phases, '2027-01-20')).toBe(1);
    expect(phaseIndex(phases, '2027-03-01')).toBe(2);
  });
  it('after the end highlights all', () => {
    expect(phaseIndex(phases, '2027-04-01')).toBe(2);
  });
});

describe('heroMode (countdown -> Minggu X / Y switch)', () => {
  const b = { program_start: '2026-12-10', program_end: '2027-03-10' };
  const start = Date.parse('2026-12-10T00:00:00+08:00');
  it('no batch', () => {
    expect(heroMode(null, start)).toEqual({ mode: 'none' });
  });
  it('one second before start: countdown at 0 days 00:00:01', () => {
    const m = heroMode(b, start - 1000);
    expect(m.mode).toBe('countdown');
    expect(m.mode === 'countdown' && m.c).toEqual({ days: 0, hours: 0, minutes: 0, seconds: 1, done: false });
  });
  it('the instant the countdown reaches zero: Minggu 1 / 13', () => {
    expect(heroMode(b, start)).toEqual({ mode: 'week', week: 1, total: 13 });
  });
  it('later weeks', () => {
    expect(heroMode(b, Date.parse('2026-12-17T00:00:00+08:00'))).toEqual({ mode: 'week', week: 2, total: 13 });
  });
});

import { phaseFill } from '../../src/lib/home';

describe('phaseFill (bar fills day by day)', () => {
  const rejab = { start: '2026-12-01', end: '2026-12-30' }; // 30 days
  it('0 before, grows each day, full after the last day', () => {
    expect(phaseFill(rejab, '2026-11-30')).toBe(0);
    expect(phaseFill(rejab, '2026-12-01')).toBeCloseTo(1 / 30);
    expect(phaseFill(rejab, '2026-12-05')).toBeCloseTo(5 / 30);
    expect(phaseFill(rejab, '2026-12-30')).toBe(1);
    expect(phaseFill(rejab, '2027-01-02')).toBe(1);
  });
  it('bad dates -> 0', () => {
    expect(phaseFill({ start: 'x', end: '2026-12-30' }, '2026-12-05')).toBe(0);
    expect(phaseFill({ start: '2026-12-30', end: '2026-12-01' }, '2026-12-05')).toBe(0);
  });
});
