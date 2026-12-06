// Crop screen for the profile photo: the picked image fills a round frame; the member drags it to move,
// and zooms with the slider, a pinch (two fingers) or the mouse wheel. "Guna gambar" returns the chosen square.
import { useEffect, useRef, useState } from 'preact/hooks';
import { clampOffset, coverScale, cropFromView, type Crop } from '../lib/photo';
import { Button } from './Button';

const VIEW = 280;
const ZOOM_MAX = 4;

export function AvatarCropper({ file, onCancel, onDone }: {
  file: Blob;
  onCancel: () => void;
  onDone: (crop: Crop) => void;
}) {
  const [url] = useState(() => URL.createObjectURL(file));
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);
  const [zoom, setZoom] = useState(1);
  const [off, setOff] = useState({ ox: 0, oy: 0 });
  const pts = useRef(new Map<number, { x: number; y: number }>());
  const pinch = useRef<{ dist: number; zoom: number } | null>(null);

  useEffect(() => () => URL.revokeObjectURL(url), [url]);
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') onCancel(); };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [onCancel]);

  const loaded = (e: Event) => {
    const im = e.currentTarget as HTMLImageElement;
    const w = im.naturalWidth;
    const h = im.naturalHeight;
    const k = coverScale(w, h, VIEW);
    setSize({ w, h });
    setOff({ ox: (VIEW - w * k) / 2, oy: (VIEW - h * k) / 2 }); // start centred
  };

  /** Zoom to z keeping the view centre on the same image point. */
  const zoomTo = (z: number) => {
    if (!size) return;
    const nz = Math.min(ZOOM_MAX, Math.max(1, z));
    const k0 = coverScale(size.w, size.h, VIEW) * zoom;
    const k1 = coverScale(size.w, size.h, VIEW) * nz;
    const cx = (VIEW / 2 - off.ox) / k0;
    const cy = (VIEW / 2 - off.oy) / k0;
    setZoom(nz);
    setOff(clampOffset(VIEW / 2 - cx * k1, VIEW / 2 - cy * k1, size.w, size.h, VIEW, nz));
  };

  const down = (e: PointerEvent) => {
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    pts.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pts.current.size === 2) {
      const [a, b] = [...pts.current.values()];
      pinch.current = { dist: Math.hypot(a.x - b.x, a.y - b.y), zoom };
    }
  };
  const move = (e: PointerEvent) => {
    const prev = pts.current.get(e.pointerId);
    if (!prev || !size) return;
    pts.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pts.current.size >= 2 && pinch.current) {
      const [a, b] = [...pts.current.values()];
      zoomTo(pinch.current.zoom * (Math.hypot(a.x - b.x, a.y - b.y) / Math.max(1, pinch.current.dist)));
      return;
    }
    // the frame may be drawn smaller than VIEW on narrow screens: convert screen px to view px
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    const f = VIEW / Math.max(1, r.width);
    setOff((o) => clampOffset(o.ox + (e.clientX - prev.x) * f, o.oy + (e.clientY - prev.y) * f, size.w, size.h, VIEW, zoom));
  };
  const up = (e: PointerEvent) => {
    pts.current.delete(e.pointerId);
    if (pts.current.size < 2) pinch.current = null;
  };

  const k = size ? coverScale(size.w, size.h, VIEW) * zoom : 0;

  return (
    <div role="dialog" aria-modal="true" aria-labelledby="crop-t"
      style="position:fixed;inset:0;z-index:1000;background:rgba(15,23,42,.82);display:grid;place-items:center;padding:16px">
      <div class="card" style="width:100%;max-width:340px;text-align:center">
        <h2 id="crop-t" style="font-size:17px">Pilih bahagian gambar</h2>
        <p class="tiny muted" style="margin-top:2px">Seret gambar untuk alih. Guna slider atau cubit untuk zum.</p>
        <div onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}
          onWheel={(e) => { e.preventDefault(); zoomTo(zoom * (e.deltaY < 0 ? 1.1 : 1 / 1.1)); }}
          style={`position:relative;width:100%;max-width:${VIEW}px;aspect-ratio:1;margin:12px auto 0;overflow:hidden;border-radius:12px;background:#0f172a;touch-action:none;cursor:grab;user-select:none`}>
          <div style={`position:absolute;left:0;top:0;width:${VIEW}px;height:${VIEW}px;transform-origin:0 0;transform:scale(var(--f,1))`}
            ref={(el) => {
              // scale the VIEW-sized stage down to the frame's real width
              if (el?.parentElement) el.style.setProperty('--f', String(el.parentElement.clientWidth / VIEW));
            }}>
            <img src={url} alt="" draggable={false} onLoad={loaded}
              style={size
                ? `position:absolute;left:${off.ox}px;top:${off.oy}px;width:${size.w * k}px;height:${size.h * k}px;max-width:none;pointer-events:none`
                : 'opacity:0'} />
          </div>
          {/* round guide: outside the circle is dimmed */}
          <div aria-hidden="true" style="position:absolute;inset:0;border-radius:50%;box-shadow:0 0 0 999px rgba(15,23,42,.55);border:2px solid #fff;pointer-events:none" />
        </div>
        <label class="row" style="gap:8px;margin-top:12px;justify-content:center">
          <i class="ph-bold ph-magnifying-glass-minus" aria-hidden="true" />
          <input type="range" min={1} max={ZOOM_MAX} step={0.01} value={zoom} aria-label="Zum"
            onInput={(e) => zoomTo(Number((e.currentTarget as HTMLInputElement).value))} style="flex:1" />
          <i class="ph-bold ph-magnifying-glass-plus" aria-hidden="true" />
        </label>
        <div class="grid2" style="margin-top:14px">
          <Button variant="outline" sm onClick={onCancel}>Batal</Button>
          <Button sm disabled={!size} onClick={() => size && onDone(cropFromView(off.ox, off.oy, size.w, size.h, VIEW, zoom))}>Guna gambar</Button>
        </div>
      </div>
    </div>
  );
}
