// Admin menu pure logic (unit-tested): sections + coach permission matrix, confirm-required actions,
// query builders, MYT dates / CSV filenames, CSV row builders and WhatsApp texts. The Worker enforces roles anyway.
import { ApiError, bm } from './errors';
import { fillTemplate } from './wa';
import { normalizeEmail, normalizePhone } from './phone';

export type AdminSection = 'ringkasan' | 'pembelian' | 'kod' | 'peserta' | 'pemenang' | 'pengumuman' | 'bcl' | 'kandungan' | 'export' | 'audit';
export type SectionDef = { key: AdminSection; path: string; label: string; icon: string; coach: boolean };

/** Sidebar order. `coach: true` = a coach may open it (read-only). */
export const SECTIONS: SectionDef[] = [
  { key: 'ringkasan', path: '', label: 'Ringkasan', icon: 'squares-four', coach: true },
  { key: 'pembelian', path: 'pembelian', label: 'Pembelian', icon: 'receipt', coach: false },
  { key: 'kod', path: 'kod', label: 'Kod Akses', icon: 'key', coach: false },
  { key: 'peserta', path: 'peserta', label: 'Peserta', icon: 'users-three', coach: true },
  { key: 'pemenang', path: 'pemenang', label: 'Pemenang', icon: 'trophy', coach: true },
  { key: 'pengumuman', path: 'pengumuman', label: 'Pengumuman', icon: 'megaphone', coach: false },
  { key: 'bcl', path: 'bcl', label: 'Pemetaan BCL', icon: 'plugs-connected', coach: false },
  { key: 'kandungan', path: 'kandungan', label: 'Kandungan', icon: 'books', coach: false },
  { key: 'export', path: 'export', label: 'Export', icon: 'download-simple', coach: false },
  { key: 'audit', path: 'audit', label: 'Audit', icon: 'clipboard-text', coach: false },
];

export const isSuperadmin = (roles: readonly string[]) => roles.includes('superadmin');
export const isCoach = (roles: readonly string[]) => roles.includes('coach');

export function canView(section: AdminSection, roles: readonly string[]): boolean {
  if (isSuperadmin(roles)) return true;
  return isCoach(roles) && !!SECTIONS.find((s) => s.key === section)?.coach;
}

/** Grant / revoke / reset / every write: superadmin only. */
export const canMutate = (roles: readonly string[]) => isSuperadmin(roles);

export const visibleSections = (roles: readonly string[]) => SECTIONS.filter((s) => canView(s.key, roles));

export const sectionHref = (s: SectionDef) => (s.path ? `#/admin/${s.path}` : '#/admin');

/** `route.params.rest` of #/admin/<rest> to a section (+ participant uid for #/admin/peserta/:uid). */
export function parseAdminPath(rest: string | undefined): { section: AdminSection | null; uid?: string } {
  const parts = (rest ?? '').split('/').filter(Boolean);
  if (!parts.length) return { section: 'ringkasan' };
  const s = SECTIONS.find((x) => x.path && x.path === parts[0]);
  if (!s) return { section: null };
  if (parts.length === 1) return { section: s.key };
  if (s.key === 'peserta' && parts.length === 2) return { section: 'peserta', uid: parts[1] };
  return { section: null };
}

/** Destructive actions: always go through the in-app confirm dialog. */
export const CONFIRM_ACTIONS: ReadonlySet<string> = new Set([
  'purchase.cancel', 'code.cancel', 'code.release', 'grant.revoke', 'participant.reset_password', 'bcl_map.delete',
  'content.delete',
]);
export const needsConfirm = (action: string) => CONFIRM_ACTIONS.has(action);

/** `?a=1&b=2` from non-empty (trimmed) values, in key order; '' when nothing is set. */
export function buildQuery(f: Record<string, string | number | null | undefined>): string {
  const parts: string[] = [];
  for (const [k, v] of Object.entries(f)) {
    if (v == null) continue;
    const s = String(v).trim();
    if (s) parts.push(`${encodeURIComponent(k)}=${encodeURIComponent(s)}`);
  }
  return parts.length ? '?' + parts.join('&') : '';
}

// ---------------- dates (Asia/Kuala_Lumpur, UTC+8, no DST) ----------------
const MYT_MS = 8 * 60 * 60 * 1000;
const myt = (ms: number) => new Date(ms + MYT_MS).toISOString(); // "YYYY-MM-DDTHH:MM..." in MYT

function parts(iso: string | null | undefined): string | null {
  if (!iso) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(iso)) return iso + 'T00:00';
  const t = Date.parse(iso);
  return Number.isNaN(t) ? null : myt(t);
}

/** DD/MM/YYYY in MYT; a plain YYYY-MM-DD date is shown as-is. */
export function dateMYT(iso: string | null | undefined): string {
  const p = parts(iso);
  return p ? `${p.slice(8, 10)}/${p.slice(5, 7)}/${p.slice(0, 4)}` : '—';
}

/** DD/MM/YYYY HH:MM in MYT. */
export function dateTimeMYT(iso: string | null | undefined): string {
  const p = parts(iso);
  return p ? `${p.slice(8, 10)}/${p.slice(5, 7)}/${p.slice(0, 4)} ${p.slice(11, 16)}` : '—';
}

/** DDMMYYYY (MYT) for filenames. */
export function dmyMYT(now: Date = new Date()): string {
  const p = myt(now.getTime());
  return p.slice(8, 10) + p.slice(5, 7) + p.slice(0, 4);
}

/** ISO timestamp to an <input type="datetime-local"> value in MYT. */
export function toLocalInput(iso: string | null | undefined): string {
  if (!iso) return '';
  const t = Date.parse(iso);
  return Number.isNaN(t) ? '' : myt(t).slice(0, 16);
}

/** <input type="datetime-local"> value (read as MYT) to an ISO string with +08:00, or null. */
export function fromLocalInput(v: string): string | null {
  return /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(v) ? `${v}:00+08:00` : null;
}

export function slugLabel(label: string | null | undefined): string {
  const s = String(label ?? '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  return s.slice(0, 40) || 'kod';
}

export const codesFilename = (label: string | null | undefined, now: Date = new Date()) =>
  `kod-${slugLabel(label)}-${dmyMYT(now)}.csv`;

export function exportFilename(kind: 'peserta' | 'pembelian' | 'kod', now: Date = new Date()): string {
  return `${kind === 'kod' ? 'kod-semua' : kind}-${dmyMYT(now)}.csv`;
}

// ---------------- CSV rows ----------------
type Row = Record<string, unknown>;
const t = (v: unknown) => (v == null ? '' : String(v));

/** Generated codes: exactly `kod, pakej, batch`. */
export function codesCsvRows(codes: Row[]) {
  return codes.map((c) => ({ kod: t(c.code), pakej: t(c.package_name ?? c.package_id), batch: t(c.batch_label) }));
}

export function codesExportRows(codes: Row[]) {
  return codes.map((c) => ({
    kod: t(c.code),
    pakej: t(c.package_name ?? c.package_id),
    batch: t(c.batch_label),
    status: t(c.status),
    ditebus_oleh: t(c.redeemed_by),
    tarikh_tebus: c.redeemed_at ? dateTimeMYT(c.redeemed_at as string) : '',
    tamat: c.access_ends_at ? dateMYT(c.access_ends_at as string) : '',
    pembeli: t(c.buyer_name),
    dijana: c.created_at ? dateTimeMYT(c.created_at as string) : '',
  }));
}

export function participantsCsvRows(list: Row[]) {
  return list.map((p) => ({
    nama: t(p.full_name),
    emel: t(p.email),
    telefon: t(p.phone),
    onboarding: p.onboarded_at ? 'selesai' : 'belum',
    daftar: p.created_at ? dateTimeMYT(p.created_at as string) : '',
    hak_akses: Array.isArray(p.entitlements) ? (p.entitlements as string[]).join(' ') : '',
    uid: t(p.id),
  }));
}

export function purchasesCsvRows(list: Row[]) {
  return list.map((p) => ({
    order_ref: t(p.order_ref),
    nama: t(p.buyer_name),
    emel: t(p.email),
    telefon: t(p.phone),
    pakej: t(p.package_name ?? p.package_id),
    jumlah_rm: p.amount_rm ?? '',
    tarikh_bayar: p.paid_at ? dateTimeMYT(p.paid_at as string) : '',
    status: t(p.status),
    sebab_semakan: t(p.review_reason),
    sumber: t(p.source),
  }));
}

// ---------------- WhatsApp ----------------
/** App base URL (no hash / query): explicit config wins, else origin + pathname. */
export function appUrl(loc: { origin: string; pathname: string }, configured?: string | null): string {
  if (configured && configured.trim()) return configured.trim();
  return loc.origin + loc.pathname;
}

const CODE_TPL = 'Salam {nama}, ini kod akses HDM BOOSTER anda: {kod}. Aktifkan di {pautan}.';
const PURCHASE_TPL =
  'Salam {nama}, terima kasih atas pembelian HDM BOOSTER. Daftar akaun di {pautan} guna emel dan nombor telefon yang sama semasa pembelian.';

const tplOr = (tpl: unknown, fallback: string) => (typeof tpl === 'string' && tpl.trim() ? tpl : fallback);

/** `wa_template_code` with {nama, kod, pautan = app#/aktif}. */
export function codeWaText(tpl: unknown, v: { nama: string | null | undefined; kod: string }, base: string): string {
  return fillTemplate(tplOr(tpl, CODE_TPL), { nama: (v.nama ?? '').trim(), kod: v.kod, pautan: `${base}#/aktif` });
}

/** `wa_template_purchase` with {nama, pautan = app#/daftar}. */
export function purchaseWaText(tpl: unknown, nama: string | null | undefined, base: string): string {
  return fillTemplate(tplOr(tpl, PURCHASE_TPL), { nama: (nama ?? '').trim(), pautan: `${base}#/daftar` });
}

// ---------------- errors ----------------
export const NO_PERMISSION = 'Tiada kebenaran untuk tindakan ini.';

/** Worker BM message; any 403 reads "Tiada kebenaran untuk tindakan ini." */
export function adminError(e: unknown): string {
  if (e instanceof ApiError && e.status === 403) return NO_PERMISSION;
  return bm(e);
}

// ---------------- recovery (unmatched buyers / orders) ----------------
export type Tone = 'green' | 'yellow' | 'red';
type ReprocessRes = { ok?: unknown; reason?: unknown; result?: unknown };

/**
 * Toast for "Proses semula": the Worker returns Apps Script's answer, whose `result` is either the Worker
 * /internal/purchase response ({ok:true, data:{inserted, reevaluated, changed, status, review_reason}}) or
 * {ok:false, reason} from processOrder. The text says what really happened.
 */
export function reprocessMessage(res: ReprocessRes): { tone: Tone; text: string } {
  const r = (res?.result && typeof res.result === 'object' ? res.result : {}) as { ok?: unknown; reason?: unknown; data?: unknown };
  const d = (r.data && typeof r.data === 'object' ? r.data : null) as
    | { inserted?: boolean; reevaluated?: boolean; changed?: boolean; status?: string; review_reason?: string | null }
    | null;
  if (r.ok === true && d) {
    if (d.inserted) return { tone: 'green', text: `Pembelian baharu direkodkan (status: ${d.status}).` };
    if (d.reevaluated && d.changed) return { tone: 'green', text: `Order dinilai semula: status sekarang ${d.status}.` };
    if (d.reevaluated) {
      return {
        tone: 'yellow',
        text: `Order dinilai semula: tiada perubahan (masih perlu semakan${d.review_reason ? `: ${d.review_reason}` : ''}).`,
      };
    }
    return { tone: 'yellow', text: `Tiada perubahan: pembelian ini sudah berstatus ${d.status}.` };
  }
  if (r.reason === 'unmapped') {
    return { tone: 'yellow', text: 'Borang BCL order ini tiada dalam Pemetaan BCL. Tambah pemetaan dahulu, kemudian proses semula.' };
  }
  if (r.reason === 'not_paid_live') {
    return { tone: 'yellow', text: 'Bayaran order ini belum disahkan oleh BCL (bukan transaksi live yang dibayar). Tiada perubahan.' };
  }
  const reason = res?.reason ?? r.reason;
  return { tone: 'red', text: `Apps Script: ${typeof reason === 'string' && reason ? reason : 'tidak berjaya'}` };
}

type BatchLike = { id: unknown; sales_open_at?: unknown; sales_close_at?: unknown };
/** Batch for a new manual purchase: the one whose sales window contains `now`, else the latest opening one. */
export function defaultBatchId(batches: BatchLike[], now: number = Date.now()): string {
  const t = (v: unknown) => (typeof v === 'string' ? Date.parse(v) : NaN);
  const open = batches
    .filter((b) => t(b.sales_open_at) <= now && now <= t(b.sales_close_at))
    .sort((a, b) => t(b.sales_open_at) - t(a.sales_open_at))[0];
  if (open) return String(open.id);
  const latest = [...batches].sort((a, b) => (t(b.sales_open_at) || 0) - (t(a.sales_open_at) || 0))[0];
  return latest ? String(latest.id) : '';
}

/** Client-side check of buyer details (the SQL re-checks): BM message or null. Same texts as the Worker. */
export function buyerProblem(b: { name: string; email: string; phone: string }): string | null {
  if (!b.name.trim()) return 'Sila isi nama pembeli.';
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(normalizeEmail(b.email))) return 'Emel tidak sah. Semak semula emel pembeli.';
  if (!normalizePhone(b.phone)) return 'Nombor telefon tidak sah. Guna nombor telefon bimbit Malaysia, contoh 0123456789.';
  return null;
}

/** Webhook log rows that are real errors (ignored / skipped orders belong to "Order tanpa pembelian"). */
export function isWebhookError(w: { kind?: unknown; ok?: unknown }): boolean {
  const k = typeof w.kind === 'string' ? w.kind : '';
  if (k === 'error' || k === 'ralat') return true;
  if (['ignored', 'skipped', 'processed', 'ok'].includes(k)) return false;
  return w.ok === false || w.ok === undefined;
}

// ---------------- paging ----------------
/** Page size of admin_participants / admin_purchases / admin_codes. */
export const PAGE_SIZE = 200;

/** Size of the whole filtered list: the `total` column every row carries (0006), else the row count. */
export function listTotal(rows: Record<string, unknown>[]): number {
  const t = Number(rows[0]?.total);
  return Number.isFinite(t) && t >= rows.length ? t : rows.length;
}

/** Fetches every page (`?offset=`) until `total` is reached, an empty page, or a short page without `total`. */
export async function fetchAllPages<T extends Record<string, unknown>>(
  fetchPage: (offset: number) => Promise<T[]>, maxPages = 1000,
): Promise<T[]> {
  const all: T[] = [];
  for (let page = 0; page < maxPages; page++) {
    const rows = await fetchPage(all.length);
    if (!rows.length) break;
    all.push(...rows);
    const total = Number(rows[0].total);
    if (Number.isFinite(total) ? all.length >= total : rows.length < PAGE_SIZE) break;
  }
  return all;
}

/** Admin tables show this many rows per page. */
export const ROWS_PER_PAGE = 20;
/** The Worker's admin lists return at most this many rows per `?offset=` request. */
export const SERVER_CHUNK = PAGE_SIZE;

/** Server offset of the chunk that holds this (0-based) table page. */
export function chunkOffset(page: number): number {
  return Math.floor((Math.max(0, page) * ROWS_PER_PAGE) / SERVER_CHUNK) * SERVER_CHUNK;
}

/** Number of table pages for `total` rows (at least 1). */
export function pageCount(total: number): number {
  return Math.max(1, Math.ceil(Math.max(0, total) / ROWS_PER_PAGE));
}

/** Page buttons to show (0-based): first, last and the pages around the current one; null marks a gap (…). */
export function pageNumbers(cur: number, count: number): (number | null)[] {
  const keep = new Set([0, count - 1, cur - 1, cur, cur + 1].filter((n) => n >= 0 && n < count));
  const out: (number | null)[] = [];
  [...keep].sort((a, b) => a - b).forEach((n, i, a) => {
    if (i && n - a[i - 1] > 1) out.push(n - a[i - 1] === 2 ? n - 1 : null);
    out.push(n);
  });
  return out;
}
