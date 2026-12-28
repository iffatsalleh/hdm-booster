// DEV MOCK ONLY: answers the Worker routes this task uses, with the Worker's reasons and BM messages.
import { ApiError } from '../lib/errors';
import { normalizeEmail, normalizePhone } from '../lib/phone';
import { normalizeCode } from '../lib/codes';
import { bootstrapFor, catalog, GROUPS, packages, PURCHASES, UNCLAIMED_PURCHASE } from './fixtures';
import { db, delay } from './db';
import { issueTicket } from './gas';
import { adminMock, mockTable } from './admin';
import { packageLabel } from '../lib/home';

const fail = (status: number, reason: string, message = ''): never => {
  throw new ApiError(reason, message, status);
};

export async function mockApi<T>(method: string, path: string, body?: unknown): Promise<T> {
  await delay();
  const key = `${method} ${path}`;

  if (key === 'POST /api/password-reset') return {} as T;

  if (key === 'POST /api/register') {
    const b = (body ?? {}) as Record<string, unknown>;
    const email = normalizeEmail(String(b.email ?? ''));
    const phone = normalizePhone(String(b.phone ?? ''));
    const name = String(b.name ?? '').trim().replace(/\s+/g, ' ');
    const password = String(b.password ?? '');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) fail(400, 'data_tidak_sah', 'Emel tidak sah.');
    if (!phone) fail(400, 'data_tidak_sah', 'Nombor telefon tidak sah. Contoh: 0123456789.');
    if (!name) fail(400, 'data_tidak_sah', 'Sila masukkan nama penuh (maksimum 100 aksara).');
    if (password.length < 8) fail(400, 'data_tidak_sah', 'Kata laluan mesti sekurang-kurangnya 8 aksara.');
    if (b.privacyAck !== true) fail(400, 'data_tidak_sah', 'Sila tandakan pengakuan privasi untuk meneruskan.');
    if (db.byEmail(email)) {
      fail(409, 'sudah_didaftar', 'Emel ini sudah ada akaun. Sila log masuk atau tekan Lupa Kata Laluan.');
    }
    if (email !== UNCLAIMED_PURCHASE.email || phone !== UNCLAIMED_PURCHASE.phone) {
      fail(400, 'tiada_pembelian',
        'Emel/telefon ini tiada rekod pembelian. Pastikan sama seperti semasa beli di BCL, atau WhatsApp 60134417042.');
    }
    db.add({
      uid: `mock-${Date.now()}`, email, password, full_name: name, phone: phone!, onboarded_at: null, roles: [],
      entitlements: UNCLAIMED_PURCHASE.entitlements,
    });
    return { entitlements: UNCLAIMED_PURCHASE.entitlements } as T;
  }

  const me = db.current();
  if (!me) return fail(401, 'perlu_log_masuk', 'Sila log masuk semula.');
  if (key === 'GET /api/me') {
    const { profile, ...rest } = bootstrapFor(me);
    return { profile, ...rest } as T;
  }
  const b = (body ?? {}) as Record<string, unknown>;

  if (key === 'PUT /api/me/onboarding') {
    if (b.health_ack !== true || b.privacy_ack !== true) {
      fail(400, 'data_tidak_sah', 'Sila lengkapkan borang dan tandakan kedua-dua pengakuan (kesihatan dan privasi).');
    }
    const n = (k: string) => (b[k] == null || b[k] === '' ? null : Number(b[k]));
    const [h, w, act, by, bf] = [n('height_cm'), n('start_weight_kg'), n('activity_level'), n('birth_year'), n('start_body_fat_pct')];
    const bad = (b.sex !== 'L' && b.sex !== 'P') || act == null || act < 1 || act > 5 || h == null || !(h > 0 && h <= 300)
      || w == null || !(w > 0 && w <= 500) || (by != null && (by < 1900 || by > new Date().getFullYear()))
      || (bf != null && !(bf > 0 && bf < 100));
    if (bad) fail(400, 'data_tidak_sah');
    const keys = ['sex', 'birth_year', 'height_cm', 'start_weight_kg', 'start_body_fat_pct', 'start_waist_cm', 'activity_level',
      'target_weight_kg', 'protein_target_g'];
    const profile: Record<string, unknown> = {};
    for (const k of keys) if (b[k] !== undefined) profile[k] = b[k];
    db.update(me.uid, { onboarded_at: new Date().toISOString(), profile });
    return {} as T;
  }

  if (key === 'PUT /api/me/targets') {
    if (!me.entitlements.includes('tdee')) {
      fail(403, 'tiada_akses', 'Kalkulator TDEE tiada dalam akses anda. Aktifkan pakej anda atau hubungi admin.');
    }
    const t = ['tdee_kcal', 'kcal_target', 'protein_target_g'].map((k) => Number(b[k]));
    if (t.some((v) => !Number.isInteger(v) || v <= 0)) fail(400, 'data_tidak_sah');
    db.update(me.uid, { profile: { tdee_kcal: t[0], kcal_target: t[1], protein_target_g: t[2] } });
    return {} as T;
  }

  if (key === 'PUT /api/me/name') {
    const name = typeof b.full_name === 'string' ? b.full_name.trim().replace(/\s+/g, ' ') : '';
    if (!name || name.length > 100) fail(400, 'data_tidak_sah', 'Sila masukkan nama penuh (maksimum 100 aksara).');
    db.update(me.uid, { full_name: name });
    return { full_name: name } as T;
  }

  if (key === 'PUT /api/me/avatar') {
    const b64 = typeof b.jpeg_b64 === 'string' ? b.jpeg_b64 : '';
    if (!b64.startsWith('/9j/') || b64.length > 120000) fail(400, 'data_tidak_sah');
    const avatar_key = crypto.randomUUID();
    db.update(me.uid, { profile: { avatar_key } });
    return { avatar_key } as T;
  }
  if (key === 'DELETE /api/me/avatar') {
    db.update(me.uid, { profile: { avatar_key: null } });
    return { avatar_key: null } as T;
  }

  if (key === 'GET /api/me/access') {
    const name = (id: string) => packages.find((k) => k.id === id)?.name ?? null;
    const codes = db.codes().filter((c) => c.redeemed_by === me.uid).map((c) => ({
      id: c.code, code: c.code, package_id: c.package_id, package_name: name(c.package_id), status: c.status, batch_id: null,
      redeemed_at: c.redeemed_at ?? null, access_starts_at: c.redeemed_at ?? null, access_ends_at: null,
      entitlements: packages.find((k) => k.id === c.package_id)?.items ?? [],
    }));
    return { purchases: PURCHASES[me.uid] ?? [], codes } as T;
  }

  if (key === 'GET /api/announcements') {
    const tier = packageLabel(new Set(me.entitlements), packages).id;
    const today = new Date(Date.now() + 8 * 3600_000).toISOString().slice(0, 10);
    return mockTable('announcements')
      .filter((a) => a.active !== false && (!a.show_until || String(a.show_until) >= today)
        && (a.audience === 'semua' || !a.audience || a.audience === tier))
      .sort((a, b) => String(b.created_at ?? '').localeCompare(String(a.created_at ?? '')))
      .slice(0, 10)
      .map((a) => ({ id: a.id, title: a.title, body: a.body, created_at: a.created_at })) as T;
  }

  if (key === 'GET /api/videos') {
    const V = [
      { id: 'v1', title: 'Pengenalan HDM BOOSTER', description: 'Cara guna sistem dan apa yang perlu dibuat minggu pertama.', duration: '5:40', sort: 1, item: 'sistem', yt: 'aqz-KE-bpKQ' },
      { id: 'v2', title: 'Kira TDEE & sasaran protein', description: null, duration: '6:55', sort: 2, item: 'sistem', yt: 'ScMzIvxBSi4' },
      { id: 'v3', title: 'Latihan otot di rumah', description: null, duration: '7:10', sort: 3, item: 'group_muscle_mania', yt: 'ysz5S6PUM-U' },
    ];
    return V.map((v) => {
      const locked = !me.entitlements.includes(v.item);
      return { id: v.id, title: v.title, description: v.description, duration: v.duration, sort: v.sort, item_key: v.item,
        locked, youtube_id: locked ? null : v.yt };
    }) as T;
  }

  if (key === 'GET /api/groups') {
    const sort = (k: string) => catalog.items.find((i) => i.key === k)?.sort ?? 99;
    return GROUPS.map((g) => {
      const locked = !me.entitlements.includes(g.item_key);
      return { ...g, invite_url: locked ? null : g.invite_url, locked };
    }).sort((x, y) => sort(x.item_key) - sort(y.item_key)) as T;
  }

  if (key === 'POST /api/codes/redeem') {
    if (redeemFailures >= 5) fail(429, 'terlalu_banyak_cubaan', 'Terlalu banyak cubaan. Cuba lagi selepas 15 minit.');
    const miss = (reason: string, message: string) => {
      redeemFailures++;
      return fail(400, reason, message);
    };
    const code = typeof b.code === 'string' ? normalizeCode(b.code) : null;
    const c = code ? db.codes().find((x) => x.code === code) : undefined;
    if (!c) return miss('tidak_sah', 'Kod tidak sah. Semak semula kod anda.');
    if (c.status === 'dibatalkan') return miss('dibatalkan', 'Kod ini telah dibatalkan, sila hubungi admin.');
    if (c.status === 'aktif') return miss('sudah_digunakan', 'Kod ini telah digunakan.');
    if (c.expired) return miss('tamat_tempoh', 'Kod ini telah tamat tempoh, sila hubungi admin.');
    const add = packages.find((k) => k.id === c.package_id)?.items ?? [];
    const items = add.filter((k) => !me.entitlements.includes(k)).sort();
    db.update(me.uid, { entitlements: [...new Set([...me.entitlements, ...add])].sort() });
    db.updateCode(c.code, { status: 'aktif', redeemed_by: me.uid, redeemed_at: new Date().toISOString() });
    redeemFailures = 0;
    return { items } as T;
  }

  // ---- Rekod harian + Ranking (mock: logs in localStorage per uid) ----
  const LOGS_K = `hdm_mock_logs_${me.uid}`;
  const readLogs = (): Record<string, unknown>[] => {
    try { return JSON.parse(localStorage.getItem(LOGS_K) ?? '[]'); } catch { return []; }
  };
  const PH_K = `hdm_mock_photos_${me.uid}`;
  const readPhotos = (): Record<string, string> => {
    try { return JSON.parse(localStorage.getItem(PH_K) ?? '{}'); } catch { return {}; }
  };
  const ph = /^(GET|PUT|DELETE) \/api\/rekod\/(\d{4}-\d{2}-\d{2})\/photo$/.exec(key);
  if (ph) {
    const all = readPhotos();
    if (ph[1] === 'GET') return (all[ph[2]] ? { log_date: ph[2], jpeg_b64: all[ph[2]] } : fail(404, 'tiada')) as T;
    if (ph[1] === 'PUT') {
      const b64 = String(b.jpeg_b64 ?? '');
      if (!b64.startsWith('/9j/')) fail(400, 'data_tidak_sah');
      try { localStorage.setItem(PH_K, JSON.stringify({ ...all, [ph[2]]: b64 })); } catch { fail(413, 'terlalu_besar'); }
      return {} as T;
    }
    delete all[ph[2]];
    localStorage.setItem(PH_K, JSON.stringify(all));
    return {} as T;
  }
  const MEAS = ['arm_cm', 'waist_cm', 'hip_cm', 'chest_cm', 'thigh_cm', 'height_cm'];
  const needsMeas = () => !readLogs().some((l) => MEAS.every((k) => l[k] != null));
  const prof = (me.profile ?? {}) as Record<string, unknown>;
  // like program_start(): first weigh-in from 10/12/2026, else the onboarding weight
  const first = readLogs().filter((l) => l.weight_kg != null && String(l.log_date) >= '2026-12-10')
    .sort((x, y) => (String(x.log_date) < String(y.log_date) ? -1 : 1))[0];
  if (key === 'GET /api/rekod') {
    return {
      logs: readLogs().sort((x, y) => (String(x.log_date) < String(y.log_date) ? 1 : -1)),
      needs_measurements: needsMeas(),
      photo_dates: Object.keys(readPhotos()).sort(),
      start_weight_kg: first?.weight_kg ?? prof.start_weight_kg ?? null,
      start_date: first?.log_date ?? null,
      height_cm: prof.height_cm ?? null,
    } as T;
  }
  const rk = /^PUT \/api\/rekod\/(\d{4}-\d{2}-\d{2})$/.exec(key);
  if (rk) {
    const today = new Date(Date.now() + 8 * 3600e3).toISOString().slice(0, 10);
    const diff = (Date.parse(today) - Date.parse(rk[1])) / 864e5;
    if (diff < 0 || diff > 7) fail(400, 'tarikh_tidak_sah', 'Rekod hanya boleh diisi untuk hari ini dan 7 hari lepas.');
    const fields = ['weight_kg', 'protein_g', 'kcal', 'water_l', 'eat_start', 'eat_end', 'exercise', 'exercise_type',
      'exercise_min', 'sleep_h', 'mood', 'note', ...MEAS];
    const log: Record<string, unknown> = { log_date: rk[1], updated_at: new Date().toISOString() };
    for (const f of fields) log[f] = b[f] ?? null;
    if (fields.every((f) => log[f] === null)) fail(400, 'kosong', 'Isi sekurang-kurangnya satu maklumat sebelum simpan.');
    if (needsMeas() && MEAS.some((k) => log[k] === null)) {
      fail(400, 'ukuran_wajib', 'Rekod pertama: sila isi tinggi dan ukuran lilit lengan, dada, pinggang, pinggul dan paha.');
    }
    const w = log.weight_kg as number | null;
    if (w !== null && (w < 20 || w > 400)) fail(400, 'data_tidak_sah');
    localStorage.setItem(LOGS_K, JSON.stringify([...readLogs().filter((l) => l.log_date !== rk[1]), log]));
    return { log } as T;
  }
  if (key === 'GET /api/ranking') {
    const start = Number(first?.weight_kg ?? prof.start_weight_kg) || 0;
    const latest = readLogs().filter((l) => l.weight_kg != null).sort((x, y) => (String(x.log_date) < String(y.log_date) ? 1 : -1))[0];
    const others = [
      { name: 'Siti A.', lost_kg: 6.2, lost_pct: 8.1 }, { name: 'Farid H.', lost_kg: 5.9, lost_pct: 6.4 },
      { name: 'Nurul I.', lost_kg: 3.8, lost_pct: 5.9 }, { name: 'Hakim R.', lost_kg: 4.1, lost_pct: 4.7 },
      { name: 'Aisyah M.', lost_kg: 2.6, lost_pct: 4.0 }, { name: 'Zul K.', lost_kg: 3.0, lost_pct: 3.3 },
      { name: 'Mira S.', lost_kg: 1.9, lost_pct: 2.9 }, { name: 'Danial F.', lost_kg: 2.0, lost_pct: 2.2 },
      { name: 'Liyana Z.', lost_kg: 1.2, lost_pct: 1.8 }, { name: 'Azman Y.', lost_kg: 1.0, lost_pct: 1.1 },
      { name: 'Hana B.', lost_kg: 0.5, lost_pct: 0.7 },
    ].map((r) => ({ ...r, me: false }));
    const rows = [...others];
    if (start > 0 && latest) {
      const lost = start - Number(latest.weight_kg);
      rows.push({ name: me.full_name?.split(' ')[0] ?? 'Anda', lost_kg: Math.round(lost * 10) / 10,
        lost_pct: Math.round((lost / start) * 10000) / 100, me: true });
    }
    rows.sort((x, y) => y.lost_pct - x.lost_pct);
    const ranked = rows.map((r, i) => ({ rank: i + 1, ...r }));
    const mine = ranked.find((r) => r.me);
    return {
      total: ranked.length, top: ranked.slice(0, 10),
      me: mine ? { rank: mine.rank, lost_kg: mine.lost_kg, lost_pct: mine.lost_pct } : null,
      has_start: start > 0, has_weight: !!latest,
    } as T;
  }

  const eb = /^(POST|PUT) \/api\/ebook\/([^/]+)\/(ticket|progress)$/.exec(key);
  if (eb) {
    const e = catalog.ebooks.find((x) => x.id === eb[2]);
    if (!e || !me.entitlements.includes(e.item_key)) fail(403, 'tiada_akses', 'Ebook ini tersedia dalam Pakej Complete.');
    if (eb[1] === 'POST' && eb[3] === 'ticket') {
      return { ticket: issueTicket(e!.id), updatedAt: e!.file_updated_at, allowDownload: e!.allow_download } as T;
    }
    if (eb[1] === 'PUT' && eb[3] === 'progress') {
      const lp = b.last_page;
      const fin = b.finished ?? false;
      if (typeof lp !== 'number' || !Number.isInteger(lp) || lp < 0 || lp > 100000 || typeof fin !== 'boolean') {
        fail(400, 'data_tidak_sah');
      }
      const now = new Date().toISOString();
      const prev = (me.reading ?? []).find((r) => r.ebook_id === e!.id);
      const row = { user_id: me.uid, ebook_id: e!.id, last_page: lp as number,
        finished_at: fin ? prev?.finished_at ?? now : prev?.finished_at ?? null, updated_at: now };
      db.update(me.uid, { reading: [...(me.reading ?? []).filter((r) => r.ebook_id !== e!.id), row] });
      return {} as T;
    }
  }

  if (path.startsWith('/api/admin/')) return adminMock<T>(method, path, body, me);

  return fail(404, 'tiada', 'Halaman atau tindakan tidak dijumpai.');
}

let redeemFailures = 0;
