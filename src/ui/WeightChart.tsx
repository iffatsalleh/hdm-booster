// Weight trend for Utama: hero numbers (latest weight, change since start) over a single-series line chart.
// One series -> no legend (the title names it); 2px line, 8px markers, recessive grid, crosshair + tooltip on
// hover/tap, and a visually hidden table for screen readers.
import { useMemo, useState } from 'preact/hooks';
import { formatDMY } from '../lib/dates';
import type { WeightPoint } from '../lib/rekod';

const W = 320;
const H = 150;
const PAD = { l: 34, r: 12, t: 12, b: 22 };
const LINE = 'var(--blue)';

const dm = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
const kg1 = (n: number) => (Math.round(n * 10) / 10).toFixed(1);

/** Nice y-axis bounds and 3 ticks around the data (at least a 2 kg span so a flat line stays readable). */
export function yScale(vals: number[]): { lo: number; hi: number; ticks: number[] } {
  let lo = Math.min(...vals);
  let hi = Math.max(...vals);
  if (hi - lo < 2) {
    const mid = (hi + lo) / 2;
    lo = mid - 1;
    hi = mid + 1;
  }
  lo = Math.floor(lo - 0.5);
  hi = Math.ceil(hi + 0.5);
  const mid = Math.round(((lo + hi) / 2) * 10) / 10;
  return { lo, hi, ticks: [lo, mid, hi] };
}

export function WeightChart({ points, startKg }: { points: WeightPoint[]; startKg: number | null }) {
  const [hover, setHover] = useState<number | null>(null);
  const latest = points.length ? points[points.length - 1] : null;
  const change = latest && startKg ? latest.kg - startKg : null;

  const geo = useMemo(() => {
    if (points.length < 2) return null;
    const { lo, hi, ticks } = yScale(points.map((p) => p.kg));
    const t0 = Date.parse(points[0].date);
    const t1 = Date.parse(points[points.length - 1].date);
    const x = (d: string) => PAD.l + ((Date.parse(d) - t0) / Math.max(1, t1 - t0)) * (W - PAD.l - PAD.r);
    const y = (v: number) => PAD.t + (1 - (v - lo) / (hi - lo)) * (H - PAD.t - PAD.b);
    const xy = points.map((p) => ({ ...p, x: x(p.date), y: y(p.kg) }));
    return { xy, ticks, y, path: xy.map((p, i) => `${i ? 'L' : 'M'}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ') };
  }, [points]);

  const pick = (e: PointerEvent) => {
    if (!geo) return;
    const svg = e.currentTarget as SVGSVGElement;
    const r = svg.getBoundingClientRect();
    const px = ((e.clientX - r.left) / r.width) * W;
    let best = 0;
    for (let i = 1; i < geo.xy.length; i++) if (Math.abs(geo.xy[i].x - px) < Math.abs(geo.xy[best].x - px)) best = i;
    setHover(best);
  };

  const h = geo && hover !== null ? geo.xy[hover] : null;

  return (
    <section class="card" aria-labelledby="wc-title">
      <div class="row" style="justify-content:space-between;align-items:flex-start;gap:10px">
        <div>
          <h2 id="wc-title" style="font-size:16px">Penurunan berat</h2>
          <p class="tiny muted">{latest ? `Terkini ${formatDMY(latest.date)}` : 'Belum ada berat direkod'}</p>
        </div>
        <a class="btn sm outline" href="#/rekod"><i class="ph-bold ph-plus" aria-hidden="true" /> Rekod</a>
      </div>

      <div class="row" style="gap:18px;margin-top:10px;align-items:flex-end">
        <div>
          <p class="tiny muted">Berat terkini</p>
          <p><span class="num" style="font-size:30px;font-weight:800;color:var(--navy)">{latest ? kg1(latest.kg) : '—'}</span> <span class="small muted">kg</span></p>
        </div>
        {change !== null ? (
          <div>
            <p class="tiny muted">Sejak mula{startKg ? ` (${kg1(startKg)} kg)` : ''}</p>
            <p class="num" style="font-size:18px;font-weight:800;color:var(--navy)">
              <i class={`ph-bold ${change <= 0 ? 'ph-trend-down' : 'ph-trend-up'}`} aria-hidden="true"
                style={`color:${change <= 0 ? 'var(--green)' : 'var(--muted)'}`} />{' '}
              {Math.abs(change) < 0.05 ? '' : change < 0 ? '−' : '+'}{kg1(Math.abs(change))} kg
            </p>
          </div>
        ) : null}
      </div>

      {geo ? (
        <div style="position:relative;margin-top:8px">
          <svg viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label="Carta berat badan mengikut tarikh"
            style="display:block;touch-action:pan-y;cursor:crosshair" onPointerMove={pick} onPointerDown={pick}
            onPointerLeave={() => setHover(null)}>
            {geo.ticks.map((t) => (
              <g key={t}>
                <line x1={PAD.l} x2={W - PAD.r} y1={geo.y(t)} y2={geo.y(t)} stroke="var(--line)" stroke-width="1" />
                <text x={PAD.l - 6} y={geo.y(t) + 3} text-anchor="end" font-size="9" fill="var(--subtle)">{kg1(t)}</text>
              </g>
            ))}
            <text x={PAD.l} y={H - 6} font-size="9" fill="var(--subtle)">{dm(geo.xy[0].date)}</text>
            <text x={W - PAD.r} y={H - 6} font-size="9" fill="var(--subtle)" text-anchor="end">{dm(geo.xy[geo.xy.length - 1].date)}</text>
            <path d={geo.path} fill="none" stroke={LINE} stroke-width="2" stroke-linejoin="round" stroke-linecap="round" />
            {h ? <line x1={h.x} x2={h.x} y1={PAD.t} y2={H - PAD.b} stroke="var(--subtle)" stroke-width="1" stroke-dasharray="3 3" /> : null}
            {geo.xy.length <= 40 || h
              ? geo.xy.map((p, i) => (i === hover || geo.xy.length <= 40 || i === geo.xy.length - 1 ? (
                <circle key={p.date} cx={p.x} cy={p.y} r={i === hover ? 5 : 4} fill={LINE} stroke="#fff" stroke-width="2" />
              ) : null))
              : <circle cx={geo.xy[geo.xy.length - 1].x} cy={geo.xy[geo.xy.length - 1].y} r={4} fill={LINE} stroke="#fff" stroke-width="2" />}
          </svg>
          {h ? (
            <div role="status" style={`position:absolute;top:0;${h.x > W / 2 ? 'right' : 'left'}:${h.x > W / 2 ? ((W - h.x) / W) * 100 + 3 : (h.x / W) * 100 + 3}%;background:var(--navy);color:#fff;border-radius:8px;padding:4px 8px;font-size:12px;pointer-events:none;white-space:nowrap`}>
              <b>{kg1(h.kg)} kg</b> · {formatDMY(h.date)}{hover === 0 && startKg ? ' (berat permulaan)' : ''}
            </div>
          ) : null}
          <table class="sr-only">
            <caption>Berat badan</caption>
            <thead><tr><th>Tarikh</th><th>Berat (kg)</th></tr></thead>
            <tbody>{points.map((p) => <tr key={p.date}><td>{formatDMY(p.date)}</td><td>{kg1(p.kg)}</td></tr>)}</tbody>
          </table>
        </div>
      ) : (
        <p class="small muted" style="margin-top:10px">
          {latest ? 'Rekod berat sekurang-kurangnya dua hari untuk lihat graf.' : 'Isi berat anda di Rekod untuk mula lihat graf penurunan.'}
        </p>
      )}
    </section>
  );
}
