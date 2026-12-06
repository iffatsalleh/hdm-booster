// Progress photos: compressed on the phone before upload (a 4 MB camera photo becomes ~100-250 kB), and read
// back as base64 JPEG through the API (private: the Worker only returns the owner's photos, or to admins).
import { api } from './api';
import { getSession } from '../state/session';

export const PHOTO_MAX_EDGE = 1080;
export const PHOTO_MAX_B64 = 450_000;

/** Fit w x h inside maxEdge on the long side, never enlarging. */
export function fitSize(w: number, h: number, maxEdge = PHOTO_MAX_EDGE): { w: number; h: number } {
  if (w <= 0 || h <= 0) return { w: 0, h: 0 };
  const k = Math.min(1, maxEdge / Math.max(w, h));
  return { w: Math.round(w * k), h: Math.round(h * k) };
}

export const toDataUrl = (b64: string) => `data:image/jpeg;base64,${b64}`;

async function decode(file: Blob): Promise<{ src: CanvasImageSource; w: number; h: number; close(): void }> {
  // createImageBitmap applies the camera's EXIF rotation, so portrait photos stay upright
  if (typeof createImageBitmap === 'function') {
    try {
      const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' } as ImageBitmapOptions);
      return { src: bmp, w: bmp.width, h: bmp.height, close: () => bmp.close() };
    } catch {
      /* fall back to <img> */
    }
  }
  const url = URL.createObjectURL(file);
  const img = new Image();
  img.src = url;
  await img.decode();
  return { src: img, w: img.naturalWidth, h: img.naturalHeight, close: () => URL.revokeObjectURL(url) };
}

/** Compress any image file to a JPEG (base64 body, no data: prefix) under PHOTO_MAX_B64. */
export async function compressPhoto(file: Blob): Promise<string> {
  if (!/^image\//.test(file.type || 'image/')) throw new Error('Fail ini bukan gambar.');
  const d = await decode(file);
  try {
    for (const [edge, q] of [[PHOTO_MAX_EDGE, 0.78], [PHOTO_MAX_EDGE, 0.62], [800, 0.6], [640, 0.55]] as const) {
      const s = fitSize(d.w, d.h, edge);
      const c = document.createElement('canvas');
      c.width = s.w;
      c.height = s.h;
      const ctx = c.getContext('2d');
      if (!ctx) throw new Error('canvas');
      ctx.drawImage(d.src, 0, 0, s.w, s.h);
      const b64 = c.toDataURL('image/jpeg', q).split(',')[1] ?? '';
      c.width = 0;
      if (b64.startsWith('/9j/') && b64.length <= PHOTO_MAX_B64) return b64;
    }
    throw new Error('Gambar terlalu besar. Cuba gambar lain.');
  } finally {
    d.close();
  }
}

// Cached photos belong to the signed-in account: a different account on the same phone starts empty.
const cache = new Map<string, string>();
let cacheOwner: string | null = null;
function ownCache(): Map<string, string> {
  const uid = getSession().user?.uid ?? null;
  if (uid !== cacheOwner) {
    cache.clear();
    cacheOwner = uid;
  }
  return cache;
}

/** The member's own photo of a day, as a data URL (cached for this visit). */
export async function myPhoto(date: string): Promise<string> {
  const c = ownCache();
  const hit = c.get(date);
  if (hit) return hit;
  const r = await api<{ jpeg_b64: string }>('GET', `/api/rekod/${date}/photo`);
  const url = toDataUrl(r.jpeg_b64);
  ownCache().set(date, url);
  return url;
}

export async function uploadPhoto(date: string, b64: string): Promise<void> {
  await api('PUT', `/api/rekod/${date}/photo`, { jpeg_b64: b64 });
  ownCache().set(date, toDataUrl(b64));
}

export async function deletePhoto(date: string): Promise<void> {
  await api('DELETE', `/api/rekod/${date}/photo`);
  ownCache().delete(date);
}

// ---- Profile photo (avatar): a centred square crop, small enough to load fast in lists ----

export const AVATAR_EDGE = 320;
export const AVATAR_MAX_B64 = 110_000;

/** The centred square of a w x h image: source x, y and side. */
export function squareCrop(w: number, h: number): { sx: number; sy: number; side: number } {
  const side = Math.min(w, h);
  return { sx: Math.round((w - side) / 2), sy: Math.round((h - side) / 2), side };
}

export type Crop = { sx: number; sy: number; side: number };

/**
 * Crop chosen in the crop screen. The image (natural w x h) is shown in a square view of `view` px, scaled to
 * cover it at zoom 1, then zoomed by `zoom` and moved by (ox, oy) = its top-left corner in view pixels.
 */
export function coverScale(w: number, h: number, view: number): number {
  return view / Math.min(w, h);
}

/** Keep the image covering the view: the top-left corner may only move between (view - size) and 0. */
export function clampOffset(ox: number, oy: number, w: number, h: number, view: number, zoom: number): { ox: number; oy: number } {
  const k = coverScale(w, h, view) * zoom;
  const c = (v: number, len: number) => Math.min(0, Math.max(view - len * k, v));
  return { ox: c(ox, w), oy: c(oy, h) };
}

/** The source square (in image pixels) under the view. */
export function cropFromView(ox: number, oy: number, w: number, h: number, view: number, zoom: number): Crop {
  const k = coverScale(w, h, view) * zoom;
  const side = Math.min(view / k, w, h);
  const sx = Math.max(0, Math.min(w - side, -ox / k));
  const sy = Math.max(0, Math.min(h - side, -oy / k));
  return { sx, sy, side };
}

/** Compress an image file to a square JPEG (base64 body, no data: prefix) under AVATAR_MAX_B64.
 *  Without `crop`, takes the centred square. */
export async function compressAvatar(file: Blob, crop?: Crop): Promise<string> {
  if (!/^image\//.test(file.type || 'image/')) throw new Error('Fail ini bukan gambar.');
  const d = await decode(file);
  try {
    const { sx, sy, side } = crop ?? squareCrop(d.w, d.h);
    for (const [edge, q] of [[AVATAR_EDGE, 0.8], [AVATAR_EDGE, 0.65], [240, 0.6]] as const) {
      const out = Math.max(1, Math.round(Math.min(edge, side)));
      const c = document.createElement('canvas');
      c.width = out;
      c.height = out;
      const ctx = c.getContext('2d');
      if (!ctx) throw new Error('canvas');
      ctx.fillStyle = '#fff'; // transparent PNGs become white, not black
      ctx.fillRect(0, 0, out, out);
      ctx.drawImage(d.src, sx, sy, side, side, 0, 0, out, out);
      const b64 = c.toDataURL('image/jpeg', q).split(',')[1] ?? '';
      c.width = 0;
      if (b64.startsWith('/9j/') && b64.length <= AVATAR_MAX_B64) return b64;
    }
    throw new Error('Gambar terlalu besar. Cuba gambar lain.');
  } finally {
    d.close();
  }
}
