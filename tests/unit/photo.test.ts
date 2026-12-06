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

describe('avatar crop screen math', () => {
  it('zoom 1 centred on a portrait photo takes the middle square', async () => {
    const { coverScale, cropFromView } = await import('../../src/lib/photo');
    const k = coverScale(1000, 2000, 280);
    const c = cropFromView(0, (280 - 2000 * k) / 2, 1000, 2000, 280, 1);
    expect(c.side).toBeCloseTo(1000);
    expect(c.sx).toBeCloseTo(0);
    expect(c.sy).toBeCloseTo(500);
  });
  it('dragged to the top keeps the face area (sy 0)', async () => {
    const { cropFromView } = await import('../../src/lib/photo');
    expect(cropFromView(0, 0, 1000, 2000, 280, 1).sy).toBe(0);
  });
  it('zoom 2 halves the side; offsets never leave a gap', async () => {
    const { clampOffset, cropFromView } = await import('../../src/lib/photo');
    expect(cropFromView(0, 0, 1000, 1000, 280, 2).side).toBeCloseTo(500);
    expect(clampOffset(50, 50, 1000, 1000, 280, 1)).toEqual({ ox: 0, oy: 0 });
    expect(clampOffset(-9999, -9999, 1000, 1000, 280, 2)).toEqual({ ox: -280, oy: -280 });
  });
});
