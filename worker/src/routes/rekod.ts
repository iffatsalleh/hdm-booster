// Daily tracker (Rekod harian). Open to every registered participant (no package or challenge check).
// uid always from the verified token; body fields whitelisted; ranges and the date window enforced in SQL.
import { Hono } from 'hono';
import type { AppEnv, Deps } from '../types';
import { fail, ok, readBody } from '../errors';
import { requireUser } from '../guard';

type R = { ok: boolean; reason?: string; log?: unknown };

export const REKOD_FIELDS = [
  'weight_kg', 'protein_g', 'kcal', 'water_l', 'eat_start', 'eat_end', 'exercise', 'exercise_type', 'exercise_min',
  'sleep_h', 'mood', 'note', 'arm_cm', 'waist_cm', 'hip_cm', 'chest_cm', 'thigh_cm', 'height_cm',
] as const;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export function rekodRoutes(deps: Deps) {
  const r = new Hono<AppEnv>();
  const auth = requireUser(deps);

  r.get('/rekod', auth, async (c) => {
    // logs + whether the first-time measurements are still owed + profile values the form and chart start from
    const d = await deps.hive.json<{ logs: unknown[]; needs_measurements: boolean; start_weight_kg: number | null; height_cm: number | null }>(
      `select jsonb_build_object('logs', daily_logs_for($1, 120), 'needs_measurements', needs_measurements($1),
                                 'start_weight_kg', (select start_weight_kg from profiles where id = $1),
                                 'height_cm', (select height_cm from profiles where id = $1)) as r`,
      [c.get('user').uid],
    );
    return ok(c, {
      logs: Array.isArray(d?.logs) ? d.logs : [],
      needs_measurements: d?.needs_measurements === true,
      start_weight_kg: d?.start_weight_kg ?? null,
      height_cm: d?.height_cm ?? null,
    });
  });

  r.put('/rekod/:id', auth, async (c) => {
    const date = c.req.param('id'); // YYYY-MM-DD (named :id like every other route param)
    if (!DATE_RE.test(date) || Number.isNaN(Date.parse(date + 'T00:00:00Z'))) return fail(c, 400, 'tarikh_tidak_sah');
    const body = await readBody(c);
    if (!body) return fail(c, 400, 'data_tidak_sah');
    const p: Record<string, unknown> = {};
    for (const k of REKOD_FIELDS) if (body[k] !== undefined) p[k] = body[k];
    const res = await deps.hive.json<R>('select save_daily_log($1, $2::date, $3::jsonb) as r', [
      c.get('user').uid, date, JSON.stringify(p),
    ]);
    if (!res.ok) {
      const known = ['tarikh_tidak_sah', 'kosong', 'tiada_profil', 'ukuran_wajib'];
      const reason = res.reason && known.includes(res.reason) ? res.reason : 'data_tidak_sah';
      return fail(c, reason === 'tiada_profil' ? 403 : 400, reason);
    }
    return ok(c, { log: res.log });
  });

  r.get('/ranking', auth, async (c) => {
    const data = await deps.hive.json<Record<string, unknown>>('select weight_ranking($1) as r', [c.get('user').uid]);
    return ok(c, data);
  });

  return r;
}
