// Ebook covers from page 1: the admin's browser fetches the PDF (admin ticket, same Apps Script chunks as the
// reader), renders page 1 small with pdf.js, and uploads a JPEG. Readers then load it from GET /api/cover/:id.
import { config } from './config';
import { loadEbook, type LoadProgress } from './ebookCache';
import { openPdf } from './pdf';

export const COVER_WIDTH = 420;
const MAX_B64 = 190_000;

/** Public URL of an ebook's generated cover (cache-busted by the file version). */
export function coverSrc(id: string, version: string | null | undefined): string {
  const base = String(config.apiUrl || '').replace(/\/+$/, '');
  return `${base}/api/cover/${encodeURIComponent(id)}${version ? `?v=${encodeURIComponent(version)}` : ''}`;
}

/** base64 body of a JPEG data URL, or null when it is not one. */
export function jpegBase64(dataUrl: string): string | null {
  const m = /^data:image\/jpeg;base64,([A-Za-z0-9+/]+={0,2})$/.exec(dataUrl);
  return m ? m[1] : null;
}

type AdminApi = <T>(method: 'POST', path: string, body?: unknown) => Promise<T>;

/** Make and upload the cover of one ebook. `onProgress` reports the PDF download. */
export async function makeCover(id: string, adminApi: AdminApi, onProgress?: (p: LoadProgress) => void): Promise<void> {
  const first = await adminApi<{ ticket: string; updatedAt: string | null }>('POST', `/api/admin/ebooks/${id}/ticket`);
  let used = false;
  const getTicket = async () => {
    if (!used) {
      used = true;
      return first.ticket;
    }
    return (await adminApi<{ ticket: string }>('POST', `/api/admin/ebooks/${id}/ticket`)).ticket;
  };
  const buf = await loadEbook(id, first.updatedAt, getTicket, onProgress);
  const doc = await openPdf(buf);
  try {
    const pg = await doc.getPage(1);
    const vp = pg.getViewport({ scale: COVER_WIDTH / pg.getViewport({ scale: 1 }).width });
    const c = document.createElement('canvas');
    c.width = Math.floor(vp.width);
    c.height = Math.floor(vp.height);
    const ctx = c.getContext('2d');
    if (!ctx) throw new Error('canvas');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, c.width, c.height);
    await pg.render({ canvasContext: ctx, viewport: vp }).promise;
    let b64: string | null = null;
    for (const q of [0.8, 0.65, 0.5]) {
      b64 = jpegBase64(c.toDataURL('image/jpeg', q));
      if (b64 && b64.length <= MAX_B64) break;
    }
    c.width = 0;
    if (!b64 || b64.length > MAX_B64) throw new Error('Cover terlalu besar.');
    await adminApi('POST', `/api/admin/ebooks/${id}/cover`, { jpeg_b64: b64 });
  } finally {
    void doc.destroy();
  }
}
