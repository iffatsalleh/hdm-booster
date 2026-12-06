import { describe, it, expect } from 'vitest';
import { fitSize, squareCrop, toDataUrl } from '../../src/lib/photo';

describe('photo sizing', () => {
  it('fits the long edge, keeps the ratio, never enlarges', () => {
    expect(fitSize(4032, 3024, 1080)).toEqual({ w: 1080, h: 810 });
    expect(fitSize(3024, 4032, 1080)).toEqual({ w: 810, h: 1080 });
    expect(fitSize(600, 400, 1080)).toEqual({ w: 600, h: 400 });
    expect(fitSize(0, 400)).toEqual({ w: 0, h: 0 });
  });
  it('data URL', () => expect(toDataUrl('/9j/AA')).toBe('data:image/jpeg;base64,/9j/AA'));
});

describe('avatar crop', () => {
  it('takes the centred square of portrait, landscape and square images', () => {
    expect(squareCrop(1080, 1920)).toEqual({ sx: 0, sy: 420, side: 1080 });
    expect(squareCrop(1920, 1080)).toEqual({ sx: 420, sy: 0, side: 1080 });
    expect(squareCrop(500, 500)).toEqual({ sx: 0, sy: 0, side: 500 });
  });
});
