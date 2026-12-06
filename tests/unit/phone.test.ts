import { describe, it, expect } from 'vitest';
import { normalizePhone, normalizeEmail } from '../../src/lib/phone';

describe('normalizePhone', () => {
  it('normalises Malaysian mobiles', () => {
    expect(normalizePhone('012-345 6789')).toBe('60123456789');
    expect(normalizePhone('+60123456789')).toBe('60123456789');
    expect(normalizePhone('0123456789')).toBe('60123456789');
    expect(normalizePhone('60 11-2345 6789')).toBe('601123456789');
    expect(normalizePhone('123456789')).toBe('60123456789');
  });
  it('rejects invalid', () => {
    expect(normalizePhone('12345')).toBeNull();
    expect(normalizePhone('0312345678')).toBeNull();
    expect(normalizePhone('')).toBeNull();
    expect(normalizePhone(null as unknown as string)).toBeNull();
    expect(normalizePhone(undefined as unknown as string)).toBeNull();
  });
});

describe('normalizeEmail', () => {
  it('trims and lowercases', () => {
    expect(normalizeEmail('  Ali@Gmail.COM ')).toBe('ali@gmail.com');
  });
});

describe('international numbers (Brunei, Singapore, others)', () => {
  it.each([
    ['+673 712 3456', '6737123456'], ['7123456', '6737123456'], ['673-8123456', '6738123456'],
    ['+65 8123 4567', '6581234567'], ['81234567', '6581234567'], ['0065 9123 4567', '6591234567'],
    ['+62 812-3456-7890', '6281234567890'], ['+44 7700 900123', '447700900123'],
  ])('%s -> %s', (raw, want) => expect(normalizePhone(raw)).toBe(want));
  it('Malaysia unchanged', () => {
    expect(normalizePhone('012-345 6789')).toBe('60123456789');
    expect(normalizePhone('+60 11-2345 6789')).toBe('601123456789');
    expect(normalizePhone('0312345678')).toBeNull();
    expect(normalizePhone('12345')).toBeNull();
  });
});
