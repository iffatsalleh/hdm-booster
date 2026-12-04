// Print an ebook without handing out the PDF: every page is rendered by pdf.js into a canvas, the buyer's name
// watermark is drawn into it (same as on screen), and the JPEG images go into a hidden iframe that is printed.
// The original PDF bytes never leave the reader.
import { drawWatermark } from './reader';
import type { PdfDoc } from './pdf';

/** Pixel width a page is rendered at for print: ~150 dpi on A4 (210 mm), capped for huge page sizes. */
export const PRINT_WIDTH_PX = 1240;

export function printScale(pageWidthPt: number): number {
  return pageWidthPt > 0 ? Math.min(PRINT_WIDTH_PX / pageWidthPt, 3) : 1;
}

/** The iframe document: one full-width image per printed page, no margins, a page break after each. */
export function printDocHtml(title: string, urls: readonly string[]): string {
  const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
  return '<!DOCTYPE html><html><head><meta charset="utf-8"><title>' + esc(title) + '</title><style>'
    + '@page{margin:0}html,body{margin:0;padding:0;background:#fff}'
    + 'img{display:block;width:100%;height:auto;break-after:page;page-break-after:always}'
    + 'img:last-child{break-after:auto;page-break-after:auto}'
    + '</style></head><body>'
    + urls.map((u, i) => `<img src="${esc(u)}" alt="Halaman ${i + 1}">`).join('')
    + '</body></html>';
}

export type PrintProgress = { done: number; total: number };

/**
 * Render, watermark and print every page. Resolves once the print dialog has been opened (cleanup happens after
 * printing, or after a timeout). `shouldStop()` lets the caller cancel between pages.
 */
export async function printEbook(
  doc: PdfDoc,
  title: string,
  wm: string,
  onProgress: (p: PrintProgress) => void,
  shouldStop: () => boolean = () => false,
): Promise<'printed' | 'cancelled'> {
  const total = doc.numPages;
  const urls: string[] = [];
  const cleanupUrls = () => urls.forEach((u) => URL.revokeObjectURL(u));
  try {
    for (let i = 1; i <= total; i++) {
      if (shouldStop()) {
        cleanupUrls();
        return 'cancelled';
      }
      const pg = await doc.getPage(i);
      const vp = pg.getViewport({ scale: printScale(pg.getViewport({ scale: 1 }).width) });
      const c = document.createElement('canvas');
      c.width = Math.floor(vp.width);
      c.height = Math.floor(vp.height);
      const ctx = c.getContext('2d');
      if (!ctx) throw new Error('canvas');
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, c.width, c.height);
      await pg.render({ canvasContext: ctx, viewport: vp }).promise;
      drawWatermark(ctx, c.width, c.height, wm);
      const blob = await new Promise<Blob | null>((res) => c.toBlob(res, 'image/jpeg', 0.85));
      c.width = 0;
      c.height = 0;
      pg.cleanup();
      if (!blob) throw new Error('blob');
      urls.push(URL.createObjectURL(blob));
      onProgress({ done: i, total });
    }
  } catch (e) {
    cleanupUrls();
    throw e;
  }

  const frame = document.createElement('iframe');
  frame.setAttribute('aria-hidden', 'true');
  frame.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;opacity:0';
  document.body.appendChild(frame);
  const fdoc = frame.contentDocument!;
  fdoc.open();
  fdoc.write(printDocHtml(title, urls));
  fdoc.close();
  // wait for every image to decode, or the dialog may show blank pages
  await Promise.all([...fdoc.images].map((im) => (im.complete ? Promise.resolve() : new Promise<void>((r) => {
    im.onload = () => r();
    im.onerror = () => r();
  }))));
  let done = false;
  const cleanup = () => {
    if (done) return;
    done = true;
    frame.remove();
    cleanupUrls();
  };
  frame.contentWindow?.addEventListener('afterprint', () => setTimeout(cleanup, 1000));
  setTimeout(cleanup, 10 * 60 * 1000); // never keep the images around forever
  frame.contentWindow?.focus();
  frame.contentWindow?.print();
  return 'printed';
}
