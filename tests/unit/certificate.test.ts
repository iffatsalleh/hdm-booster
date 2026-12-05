import { describe, it, expect } from 'vitest';
import { certNumber, weightLost } from '../../src/lib/certificate';
import { certOpenDate, CERT_OPEN_DEFAULT } from '../../src/pages/Sijil';

describe('certificate', () => {
  it('weight lost in kg and % (only when it went down)', () => {
    expect(weightLost(96, 83.4)).toEqual({ kg: 12.6, pct: 13.1 });
    expect(weightLost(80, 80)).toBeNull();
    expect(weightLost(80, 82)).toBeNull();
    expect(weightLost(null, 70)).toBeNull();
  });
  it('certificate number is stable per account and differs between accounts', () => {
    expect(certNumber('abc')).toBe(certNumber('abc'));
    expect(certNumber('abc')).not.toBe(certNumber('abd'));
    expect(certNumber('abc')).toMatch(/^HDM-1448-[0-9A-Z]{6}$/);
  });
  it('opening date comes from the setting when valid, else 15/03/2027', () => {
    expect(certOpenDate('2027-04-01')).toBe('2027-04-01');
    expect(certOpenDate('')).toBe(CERT_OPEN_DEFAULT);
    expect(certOpenDate('esok')).toBe('2027-03-15');
  });
});
