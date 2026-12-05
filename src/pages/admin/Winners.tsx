// #/admin/pemenang: prize lists for the end of the batch. Top 10 by kg lost and top 10 by % lost (start weight
// from onboarding -> latest weight in Rekod). The % list includes everyone and marks kg prize winners.
// Flags point at entries to check (large drop, few weigh-ins, no photos) before awarding.
import { dateMYT } from '../../lib/admin';
import { KG_PRIZES, rankWinners, type BoardRow, type Scored } from '../../lib/winners';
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
                  <td class="num">{r.startKg.toFixed(1)} → {r.latestKg.toFixed(1)} kg<div class="tiny muted">terkini {dateMYT(r.latest_date)}</div></td>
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

export function Winners() {
  const d = useLoad(() => adminApi<BoardRow[]>('GET', '/api/admin/winners'), []);
  const r = d.data ? rankWinners(d.data) : null;
  return (
    <AdminShell section="pemenang" title="Pemenang">
      <p class="small muted" style="margin-bottom:12px">
        Penurunan dikira daripada <b>berat permulaan</b> (data permulaan) ke <b>berat terkini</b> dalam Rekod. Staf tidak
        disenaraikan. Peserta yang berada dalam {KG_PRIZES} teratas KG ditanda <b>Menang KG</b> dalam senarai peratus.
        Tekan <b>Semak</b> untuk lihat gambar sebelum &amp; terkini sebelum mengesahkan pemenang.
      </p>
      {d.error ? <ErrorBox text={d.error} retry={() => void d.reload()} /> : null}
      {d.loading && !d.data ? <Loading /> : null}
      {r ? (
        <>
          <p class="small" style="margin-bottom:10px">{r.total} peserta dengan penurunan berat.</p>
          <Board title="Penurunan KG terbanyak" icon="ph-scales" rows={r.kg} metric="kg" kgPlace={r.kgPlace} />
          <Board title="Penurunan peratus terbanyak" icon="ph-percent" rows={r.pct} metric="pct" kgPlace={r.kgPlace} />
        </>
      ) : null}
    </AdminShell>
  );
}
