// #/admin/pemenang: prize lists for the end of the batch. Top 10 by kg lost and top 10 by % lost (start weight
// from onboarding -> latest weight in Rekod). The % list includes everyone and marks kg prize winners.
// Flags point at entries to check (large drop, few weigh-ins, no photos) before awarding.
import { dateMYT } from '../../lib/admin';
import { KG_PRIZES, rankWinners, summarize, type BoardRow, type Scored } from '../../lib/winners';
import { adminApi, AdminShell, ErrorBox, Loading, useLoad } from './ui';

function Board({ title, icon, rows, metric, kgPlace }: {
  title: string; icon: string; rows: Scored[]; metric: 'kg' | 'pct'; kgPlace: Map<string, number>;
}) {
  return (
    <section class="card" style="margin-bottom:14px">
      <div class="card-h"><h2><i class={`ph-bold ${icon}`} aria-hidden="true" /> {title}</h2><span class="badge blue">Top {rows.length}</span></div>
      {!rows.length ? <p class="small muted">Belum ada peserta dengan penurunan berat.</p> : null}
      <div class="tbl-wrap">
        <table class="t">
          <thead><tr><th>#</th><th>Peserta</th><th>Berat</th><th>{metric === 'kg' ? 'Turun (kg)' : 'Turun (%)'}</th><th>Bukti</th><th><span class="sr-only">Tindakan</span></th></tr></thead>
          <tbody>
            {rows.map((r, i) => {
              const place = kgPlace.get(r.uid);
              return (
                <tr key={r.uid}>
                  <td><b class="num" style={i < 3 ? 'color:var(--orange)' : undefined}>{i + 1}</b></td>
                  <td>
                    <b>{r.full_name ?? '—'}</b>
                    {metric === 'pct' && place ? <span class="badge yellow" style="margin-left:6px">Menang KG #{place}</span> : null}
                    <div class="small muted">{r.email ?? '—'} · {r.phone ?? '—'}</div>
                  </td>
                  <td class="num">{r.startKg.toFixed(1)} → {r.latestKg.toFixed(1)} kg
                    <div class="tiny muted">{r.start_date ? `${dateMYT(r.start_date)} → ` : ''}{dateMYT(r.latest_date)}</div></td>
                  <td class="num"><b>{metric === 'kg' ? `${r.lostKg.toFixed(1)} kg` : `${r.lostPct.toFixed(1)}%`}</b>
                    <div class="tiny muted">{metric === 'kg' ? `${r.lostPct.toFixed(1)}%` : `${r.lostKg.toFixed(1)} kg`}</div></td>
                  <td class="small">{r.weigh_ins} rekod · {r.photos} gambar
                    {r.flags.map((f) => <div key={f} class="tiny" style="color:var(--red-d)"><i class="ph-fill ph-warning" aria-hidden="true" /> {f}</div>)}
                  </td>
                  <td><a class="btn sm outline" href={`#/admin/peserta/${encodeURIComponent(r.uid)}`}>Semak</a></td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}

type MemberStats = { members: number; male: number; female: number; unknown: number; with_weight: number;
  window?: { from: string; to: string } | null };

function Tile({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div class="card" style="padding:14px">
      <p class="small muted">{label}</p>
      <p class="num" style="font-size:26px;font-weight:800;color:var(--navy);margin-top:2px">{value}</p>
      {sub ? <p class="tiny muted" style="margin-top:2px">{sub}</p> : null}
    </div>
  );
}

function Analysis({ rows }: { rows: BoardRow[] }) {
  const st = useLoad(() => adminApi<MemberStats>('GET', '/api/admin/winners/stats'), []);
  const sm = summarize(rows);
  const m = st.data;
  const pc = (n: number) => (m && m.members ? `${Math.round((n / m.members) * 100)}%` : '');
  return (
    <section style="margin-bottom:14px">
      {m?.window ? (
        <p class="small" style="background:var(--blue-t);border-radius:10px;padding:8px 12px;margin-bottom:10px">
          <i class="ph-bold ph-calendar-check" aria-hidden="true" /> Tempoh pertandingan: <b>{dateMYT(m.window.from)}</b> hingga <b>{dateMYT(m.window.to)}</b>.
          Berat mula = timbangan pertama dalam tempoh ini; berat akhir = timbangan terakhir. Perlu sekurang-kurangnya 2 timbangan.
        </p>
      ) : null}
      <h2 style="font-size:16px;margin-bottom:8px"><i class="ph-bold ph-chart-bar" aria-hidden="true" /> Analisis</h2>
      <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(170px,1fr));gap:10px">
        <Tile label="Jumlah berat berjaya turun" value={`${sm.lostTotalKg.toLocaleString('en-MY')} kg`}
          sub={`${sm.losers} peserta turun berat`} />
        <Tile label="Purata turun / peserta" value={`${sm.avgKg} kg`} sub={`purata ${sm.avgPct}% berat badan`} />
        <Tile label="Peserta layak (≥2 timbangan)" value={`${sm.weighed}`} sub={m ? `${m.with_weight} pernah rekod berat · ${m.members} berdaftar` : undefined} />
        <Tile label="Peserta lelaki" value={m ? `${m.male}` : '…'} sub={m ? `${pc(m.male)} · turun ${sm.bySex.L.kg} kg (${sm.bySex.L.n} orang)` : undefined} />
        <Tile label="Peserta perempuan" value={m ? `${m.female}` : '…'} sub={m ? `${pc(m.female)} · turun ${sm.bySex.P.kg} kg (${sm.bySex.P.n} orang)` : undefined} />
        {m && m.unknown ? <Tile label="Jantina tidak dinyatakan" value={`${m.unknown}`} sub="belum lengkapkan data permulaan" /> : null}
      </div>
      {st.error ? <p class="small" style="color:var(--red-d);margin-top:6px">{st.error}</p> : null}
    </section>
  );
}

export function Winners() {
  const d = useLoad(() => adminApi<BoardRow[]>('GET', '/api/admin/winners'), []);
  const r = d.data ? rankWinners(d.data) : null;
  return (
    <AdminShell section="pemenang" title="Pemenang">
      <p class="small muted" style="margin-bottom:12px">
        Penurunan dikira daripada <b>timbangan pertama</b> ke <b>timbangan terakhir</b> dalam tempoh pertandingan (Rekod).
        Staf tidak disenaraikan. Peserta yang berada dalam {KG_PRIZES} teratas KG ditanda <b>Menang KG</b> dalam senarai peratus.
        Tekan <b>Semak</b> untuk lihat gambar sebelum &amp; terkini sebelum mengesahkan pemenang.
      </p>
      {d.error ? <ErrorBox text={d.error} retry={() => void d.reload()} /> : null}
      {d.loading && !d.data ? <Loading /> : null}
      {r ? (
        <>
          <Analysis rows={d.data ?? []} />
          <Board title="Penurunan KG terbanyak" icon="ph-scales" rows={r.kg} metric="kg" kgPlace={r.kgPlace} />
          <Board title="Penurunan peratus terbanyak" icon="ph-percent" rows={r.pct} metric="pct" kgPlace={r.kgPlace} />
        </>
      ) : null}
    </AdminShell>
  );
}
