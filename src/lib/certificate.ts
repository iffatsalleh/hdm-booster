// HDM BOOSTER graduation certificate: A4 portrait, drawn on a canvas (one picture for screen, PNG download and
// print). Brand: navy, blue, yellow; Outfit / Quicksand; moon & stars; the three phases Rejab, Syaaban, Ramadan.

export type CertData = {
  name: string;
  startKg: number | null;
  endKg: number | null;
  batchName: string;
  programStart: string; // YYYY-MM-DD
  programEnd: string; // YYYY-MM-DD
  issued: string; // YYYY-MM-DD
  certNo: string;
};

/** A4 at 200 dpi. */
export const CERT_W = 1654;
export const CERT_H = 2339;

const NAVY = '#0f172a';
const NAVY2 = '#1e293b';
const BLUE = '#2563eb';
const YELLOW = '#facc15';
const MUTED = '#475569';

const dmy = (iso: string) => {
  const [y, m, d] = iso.split('-');
  return y && m && d ? `${d}/${m}/${y}` : iso;
};

/** kg and % lost (positive = lost), or null when there is nothing to show. */
export function weightLost(startKg: number | null, endKg: number | null): { kg: number; pct: number } | null {
  if (!startKg || !endKg || startKg <= 0) return null;
  const kg = Math.round((startKg - endKg) * 10) / 10;
  if (kg <= 0) return null;
  return { kg, pct: Math.round((kg / startKg) * 1000) / 10 };
}

/** Stable certificate number from the account id: HDM-1448-XXXXXX. */
export function certNumber(uid: string, prefix = 'HDM-1448'): string {
  let h = 2166136261;
  for (let i = 0; i < uid.length; i++) {
    h ^= uid.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return `${prefix}-${h.toString(36).toUpperCase().padStart(6, '0').slice(-6)}`;
}

function star(ctx: CanvasRenderingContext2D, x: number, y: number, r: number) {
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = (Math.PI / 5) * i - Math.PI / 2;
    const rr = i % 2 ? r * 0.42 : r;
    ctx.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
  }
  ctx.closePath();
  ctx.fill();
}

function moon(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, bg: string) {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.save();
  ctx.fillStyle = bg;
  ctx.beginPath();
  ctx.arc(x + r * 0.45, y - r * 0.25, r * 0.85, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/** Shrink the font until the text fits maxW; returns the size used. */
function fit(ctx: CanvasRenderingContext2D, text: string, weight: number, family: string, size: number, maxW: number) {
  let s = size;
  ctx.font = `${weight} ${s}px ${family}`;
  while (ctx.measureText(text).width > maxW && s > 20) {
    s -= 2;
    ctx.font = `${weight} ${s}px ${family}`;
  }
  return s;
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/** Load the brand fonts before drawing (canvas text does not wait for web fonts). */
const SIGN_FONT = "'Great Vibes', 'Gloria Hallelujah', cursive";

export async function loadCertFonts(): Promise<void> {
  if (!('fonts' in document)) return;
  // handwritten font for the coaches' signatures (only this page needs it)
  if (!document.getElementById('cert-sign-font')) {
    const l = document.createElement('link');
    l.id = 'cert-sign-font';
    l.rel = 'stylesheet';
    l.href = 'https://fonts.googleapis.com/css2?family=Great+Vibes&display=swap';
    document.head.appendChild(l);
    await new Promise<void>((r) => { l.onload = () => r(); l.onerror = () => r(); setTimeout(r, 4000); });
  }
  await Promise.all([
    document.fonts.load("72px 'Great Vibes'"),
    document.fonts.load("800 80px Outfit"), document.fonts.load("700 40px Outfit"),
    document.fonts.load("600 40px Quicksand"), document.fonts.load("700 40px Quicksand"),
  ]).catch(() => undefined);
}

export function drawCertificate(ctx: CanvasRenderingContext2D, d: CertData) {
  const W = CERT_W;
  const H = CERT_H;
  const cx = W / 2;
  const OUT = "'Outfit', 'Inter', Arial, sans-serif";
  const QS = "'Quicksand', Arial, sans-serif";
  ctx.save();
  ctx.textBaseline = 'alphabetic';

  // paper + double frame
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = NAVY;
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = '#fffdf7';
  roundRect(ctx, 48, 48, W - 96, H - 96, 28);
  ctx.fill();
  ctx.strokeStyle = YELLOW;
  ctx.lineWidth = 6;
  roundRect(ctx, 78, 78, W - 156, H - 156, 20);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(37,99,235,.25)';
  ctx.lineWidth = 2;
  roundRect(ctx, 92, 92, W - 184, H - 184, 16);
  ctx.stroke();

  // header band
  const band = ctx.createLinearGradient(0, 92, 0, 560);
  band.addColorStop(0, NAVY);
  band.addColorStop(1, NAVY2);
  ctx.fillStyle = band;
  roundRect(ctx, 92, 92, W - 184, 470, 16);
  ctx.fill();
  ctx.fillStyle = 'rgba(37,99,235,.35)';
  ctx.beginPath();
  ctx.ellipse(cx, 92, 620, 260, 0, 0, Math.PI);
  ctx.fill();
  // moon and stars
  ctx.fillStyle = 'rgba(250,204,21,.95)';
  moon(ctx, W - 260, 230, 62, NAVY);
  ctx.fillStyle = YELLOW;
  for (const [x, y, r] of [[W - 380, 170, 14], [W - 330, 300, 9], [260, 190, 12], [330, 290, 8], [200, 330, 6], [W - 200, 380, 7]]) star(ctx, x, y, r);
  // wordmark
  ctx.textAlign = 'center';
  ctx.font = `800 96px ${OUT}`;
  const hdm = 'HDM ';
  const boost = 'BOOSTER';
  const wHdm = ctx.measureText(hdm).width;
  const wBoost = ctx.measureText(boost).width;
  const x0 = cx - (wHdm + wBoost) / 2;
  ctx.textAlign = 'left';
  ctx.fillStyle = '#ffffff';
  ctx.fillText(hdm, x0, 260);
  ctx.fillStyle = YELLOW;
  ctx.fillText(boost, x0 + wHdm, 260);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#cbd5e1';
  ctx.font = `700 30px ${QS}`;
  ctx.fillText('THE 3-MONTH BODY TRANSFORMATION PROGRAM', cx, 320);
  // phase chips
  const chips: [string, string][] = [['REJAB', BLUE], ['SYAABAN', '#f97316'], ['RAMADAN', '#16a34a']];
  ctx.font = `800 28px ${OUT}`;
  const cw = 230;
  const gap = 24;
  let chipX = cx - (cw * 3 + gap * 2) / 2;
  for (const [t, c] of chips) {
    ctx.fillStyle = c;
    roundRect(ctx, chipX, 380, cw, 64, 32);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.fillText(t, chipX + cw / 2, 423);
    chipX += cw + gap;
  }
  ctx.fillStyle = '#e2e8f0';
  ctx.font = `600 30px ${QS}`;
  ctx.fillText(`${d.batchName} · ${dmy(d.programStart)} – ${dmy(d.programEnd)}`, cx, 510);

  // title
  ctx.fillStyle = BLUE;
  ctx.font = `800 40px ${OUT}`;
  ctx.fillText('SIJIL PENCAPAIAN', cx, 690);
  ctx.fillStyle = YELLOW;
  ctx.fillRect(cx - 90, 715, 180, 8);
  ctx.fillStyle = MUTED;
  ctx.font = `600 36px ${QS}`;
  ctx.fillText('Dengan bangganya diakui bahawa', cx, 810);

  // name
  ctx.fillStyle = NAVY;
  fit(ctx, d.name, 800, OUT, 104, W - 360);
  ctx.fillText(d.name, cx, 950);
  ctx.strokeStyle = 'rgba(15,23,42,.18)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(260, 995);
  ctx.lineTo(W - 260, 995);
  ctx.stroke();

  ctx.fillStyle = MUTED;
  ctx.font = `600 36px ${QS}`;
  ctx.fillText('telah berjaya menamatkan program HDM BOOSTER', cx, 1080);
  ctx.fillText('selama 3 bulan bersama komuniti HDM', cx, 1130);

  // achievement medallion
  const lost = weightLost(d.startKg, d.endKg);
  const my = 1430;
  const glow = ctx.createRadialGradient(cx, my, 40, cx, my, 300);
  glow.addColorStop(0, 'rgba(250,204,21,.35)');
  glow.addColorStop(1, 'rgba(250,204,21,0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(cx, my, 300, 0, Math.PI * 2);
  ctx.fill();
  // rosette
  ctx.fillStyle = YELLOW;
  ctx.beginPath();
  for (let i = 0; i < 48; i++) {
    const a = (Math.PI * 2 * i) / 48;
    const r = i % 2 ? 228 : 250;
    ctx.lineTo(cx + Math.cos(a) * r, my + Math.sin(a) * r);
  }
  ctx.closePath();
  ctx.fill();
  const disc = ctx.createLinearGradient(cx, my - 210, cx, my + 210);
  disc.addColorStop(0, BLUE);
  disc.addColorStop(1, '#1e3a8a');
  ctx.fillStyle = disc;
  ctx.beginPath();
  ctx.arc(cx, my, 210, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,.35)';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(cx, my, 186, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = '#ffffff';
  if (lost) {
    ctx.font = `700 30px ${QS}`;
    ctx.fillText('BERAT TURUN', cx, my - 80);
    ctx.fillStyle = YELLOW;
    fit(ctx, `${lost.kg.toFixed(1)} kg`, 800, OUT, 118, 340);
    ctx.fillText(`${lost.kg.toFixed(1)} kg`, cx, my + 40);
    ctx.fillStyle = '#ffffff';
    ctx.font = `700 34px ${QS}`;
    ctx.fillText(`(${lost.pct.toFixed(1)}%)`, cx, my + 100);
  } else {
    ctx.font = `800 64px ${OUT}`;
    ctx.fillText('TAMAT', cx, my - 10);
    ctx.font = `700 32px ${QS}`;
    ctx.fillText('PROGRAM', cx, my + 45);
  }
  // ribbons
  ctx.fillStyle = BLUE;
  for (const s of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(cx + s * 70, my + 200);
    ctx.lineTo(cx + s * 150, my + 360);
    ctx.lineTo(cx + s * 105, my + 335);
    ctx.lineTo(cx + s * 85, my + 385);
    ctx.lineTo(cx + s * 20, my + 225);
    ctx.closePath();
    ctx.fill();
  }

  if (lost && d.startKg && d.endKg) {
    ctx.fillStyle = NAVY;
    ctx.font = `700 40px ${OUT}`;
    ctx.fillText(`${d.startKg.toFixed(1)} kg  →  ${d.endKg.toFixed(1)} kg`, cx, 1868);
    ctx.fillStyle = MUTED;
    ctx.font = `600 30px ${QS}`;
    ctx.fillText('berat permulaan → berat akhir program', cx, 1910);
  } else {
    ctx.fillStyle = MUTED;
    ctx.font = `600 32px ${QS}`;
    ctx.fillText('Terima kasih atas komitmen anda sepanjang 3 bulan', cx, 1900);
  }

  // signatures
  const sy = 2080;
  for (const [x, nm, role, sign] of [[W * 0.3, 'Coach Iffat Salleh', 'Pengasas HDM', 'Iffat'],
    [W * 0.7, 'Coach Anuar Yusof (Toy)', 'Coach Muscle Blueprint', 'Anuar']] as const) {
    // handwritten signature in blue ink, slightly tilted, sitting on the line
    ctx.save();
    ctx.translate(x, sy - 34);
    ctx.rotate(-0.06);
    ctx.fillStyle = '#1e3a8a';
    ctx.font = `400 96px ${SIGN_FONT}`;
    ctx.fillText(sign, 0, 0);
    ctx.restore();
    ctx.strokeStyle = NAVY;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(x - 220, sy);
    ctx.lineTo(x + 220, sy);
    ctx.stroke();
    ctx.fillStyle = NAVY;
    ctx.font = `700 32px ${OUT}`;
    ctx.fillText(nm, x, sy + 48);
    ctx.fillStyle = MUTED;
    ctx.font = `600 26px ${QS}`;
    ctx.fillText(role, x, sy + 86);
  }

  // footer
  ctx.fillStyle = '#94a3b8';
  ctx.font = `600 24px ${QS}`;
  ctx.textAlign = 'left';
  ctx.fillText(`No. sijil: ${d.certNo}`, 130, H - 130);
  ctx.textAlign = 'right';
  ctx.fillText(`Dikeluarkan: ${dmy(d.issued)}`, W - 130, H - 130);
  ctx.restore();
}
