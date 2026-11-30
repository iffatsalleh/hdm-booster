import { describe, it, expect, vi, afterEach } from 'vitest';
import {
  createDebouncer, ebookFilename, ebookNo, isEbookOpen, slugify, drawWatermark, watermarkLine, watermarkText, WM_ALPHA,
} from '../../src/lib/reader';
import { pdfModuleUrl, pdfWorkerUrl } from '../../src/lib/pdf';

describe('watermark', () => {
  it('is the buyer name only, never phone or email', () => {
    expect(watermarkText({ full_name: '  Ali   Bin Abu ', phone: '60123456789', email: 'ali@gmail.com' })).toBe('Ali Bin Abu');
    expect(watermarkText({ full_name: null, phone: '60123456789', email: 'ali@gmail.com' })).toBe('');
    expect(watermarkText({ full_name: 'Ali', phone: null, email: 'ali@gmail.com' })).not.toMatch(/@|\d/);
  });

  it('one line at the page foot, centred, font scales with width', () => {
    expect(WM_ALPHA).toBeGreaterThan(0);
    expect(WM_ALPHA).toBeLessThan(0.5);
    const l = watermarkLine(800, 1131);
    expect(l.x).toBe(400);
    expect(l.y).toBeGreaterThan(1131 * 0.9);
    expect(l.y).toBeLessThan(1131);
    expect(watermarkLine(1600, 2262).fontPx).toBeGreaterThan(l.fontPx);
  });

  it('draws exactly one line', () => {
    const fillText = vi.fn();
    const ctx = { save() {}, restore() {}, fillText, font: '', globalAlpha: 1, fillStyle: '', textAlign: '', textBaseline: '' };
    drawWatermark(ctx as unknown as CanvasRenderingContext2D, 800, 1131, 'Ali Bin Abu');
    expect(fillText).toHaveBeenCalledTimes(1);
    drawWatermark(ctx as unknown as CanvasRenderingContext2D, 800, 1131, '');
    expect(fillText).toHaveBeenCalledTimes(1);
  });
});

describe('debounce', () => {
  afterEach(() => vi.useRealTimers());

  it('saves once, with the last value, 2 s after the last change', () => {
    vi.useFakeTimers();
    const save = vi.fn();
    const d = createDebouncer(save, 2000);
    d.call(3);
    vi.advanceTimersByTime(1500);
    d.call(4);
    vi.advanceTimersByTime(1999);
    expect(save).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(save).toHaveBeenCalledTimes(1);
    expect(save).toHaveBeenCalledWith(4);
  });

  it('flush runs a pending save now; cancel drops it', () => {
    vi.useFakeTimers();
    const save = vi.fn();
    const d = createDebouncer(save, 2000);
    d.flush();
    expect(save).not.toHaveBeenCalled();
    d.call(7);
    d.flush();
    expect(save).toHaveBeenCalledWith(7);
    vi.advanceTimersByTime(5000);
    expect(save).toHaveBeenCalledTimes(1);
    d.call(8);
    d.cancel();
    vi.advanceTimersByTime(5000);
    expect(save).toHaveBeenCalledTimes(1);
  });
});

describe('ebook helpers', () => {
  it('numbers are two digits', () => {
    expect(ebookNo({ number: 1, sort: 9 })).toBe('01');
    expect(ebookNo({ number: null, sort: 7 })).toBe('07');
  });
  it('download filename HDM-<number>-<slug>.pdf', () => {
    expect(slugify('Ebook Strategi HDM BOOSTER (Updated Version)')).toBe('ebook-strategi-hdm-booster-updated-version');
    expect(ebookFilename({ number: 1, sort: 1, title: 'Ebook Strategi HDM BOOSTER (Updated Version)' }))
      .toBe('HDM-01-ebook-strategi-hdm-booster-updated-version.pdf');
    expect(ebookFilename({ number: 5, sort: 5, title: '  ' })).toBe('HDM-05-ebook.pdf');
  });
  it('open iff the item is in entitlements', () => {
    expect(isEbookOpen({ item_key: 'ebook_tas' }, new Set(['ebook_tas']))).toBe(true);
    expect(isEbookOpen({ item_key: 'ebook_tas' }, new Set(['ebook_strategi']))).toBe(false);
  });
  it('pdf.js worker is loaded from jsDelivr at the exact installed version', () => {
    expect(pdfWorkerUrl('4.10.38')).toBe('https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/legacy/build/pdf.worker.min.mjs');
    expect(pdfModuleUrl('4.10.38')).toBe('https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/legacy/build/pdf.min.mjs');
  });
});

describe('openEbookDoc (Reader open + page sizes)', () => {
  type Doc = { numPages: number; destroyed: number; getPage(i: number): Promise<{ getViewport(o: { scale: number }): { width: number; height: number } }>; destroy(): Promise<void> };
  const fakeDoc = (n: number, opts: { failPage?: number; onPage?: (i: number) => void } = {}): Doc => {
    const d: Doc = {
      numPages: n,
      destroyed: 0,
      async getPage(i) {
        opts.onPage?.(i);
        if (i === opts.failPage) throw new Error('bad page');
        return { getViewport: () => ({ width: 100 * i, height: 200 }) };
      },
      async destroy() { d.destroyed++; },
    };
    return d;
  };

  it('returns the doc and every page size while live', async () => {
    const { openEbookDoc } = await import('../../src/lib/reader');
    const doc = fakeDoc(3);
    const forget = vi.fn(async () => {});
    const r = await openEbookDoc(new ArrayBuffer(1), { open: async () => doc, forget, live: () => true });
    expect(r?.doc).toBe(doc);
    expect(r?.sizes).toEqual([{ w: 100, h: 200 }, { w: 200, h: 200 }, { w: 300, h: 200 }]);
    expect(doc.destroyed).toBe(0);
    expect(forget).not.toHaveBeenCalled();
  });

  it('unmounted while opening -> destroys the doc, returns null', async () => {
    const { openEbookDoc } = await import('../../src/lib/reader');
    const doc = fakeDoc(3);
    let live = true;
    const r = await openEbookDoc(new ArrayBuffer(1), { open: async () => { live = false; return doc; }, forget: async () => {}, live: () => live });
    expect(r).toBeNull();
    expect(doc.destroyed).toBe(1);
  });

  it('unmounted during the size loop -> destroys the doc, stops reading pages', async () => {
    const { openEbookDoc } = await import('../../src/lib/reader');
    let live = true;
    const seen: number[] = [];
    const doc = fakeDoc(50, { onPage: (i) => { seen.push(i); if (i === 2) live = false; } });
    const r = await openEbookDoc(new ArrayBuffer(1), { open: async () => doc, forget: async () => {}, live: () => live });
    expect(r).toBeNull();
    expect(doc.destroyed).toBe(1);
    expect(seen).toEqual([1, 2]);
  });

  it('ANY open failure forgets the cached file and throws the BM message', async () => {
    const { openEbookDoc } = await import('../../src/lib/reader');
    for (const err of [Object.assign(new Error('x'), { name: 'InvalidPDFException' }), new Error('worker failed'), 'odd']) {
      const forget = vi.fn(async () => {});
      await expect(openEbookDoc(new ArrayBuffer(1), { open: async () => { throw err; }, forget, live: () => true }))
        .rejects.toMatchObject({ reason: 'ralat_pelayan', message: 'Ebook tidak dapat dibuka. Sila cuba lagi.' });
      expect(forget).toHaveBeenCalledTimes(1);
    }
  });

  it('a page that cannot be read -> doc destroyed, cache forgotten, BM error; a failing forget is ignored', async () => {
    const { openEbookDoc } = await import('../../src/lib/reader');
    const doc = fakeDoc(3, { failPage: 2 });
    const forget = vi.fn(async () => { throw new Error('idb gone'); });
    await expect(openEbookDoc(new ArrayBuffer(1), { open: async () => doc, forget, live: () => true }))
      .rejects.toMatchObject({ message: 'Ebook tidak dapat dibuka. Sila cuba lagi.' });
    expect(doc.destroyed).toBe(1);
    expect(forget).toHaveBeenCalledTimes(1);
  });
});
