// #/ranking (replaces the Cabaran tab): weight-loss ranking for all members. Ranked by % of start weight lost
// (start = first weigh-in of the program, else the onboarding weight; now = latest weight in Rekod). Names are shortened by the server ("Ali B.").
import { useEffect, useState } from 'preact/hooks';
import { api } from '../lib/api';
import { bm } from '../lib/errors';
import { Layout } from '../ui/Layout';
import { Card, HealthNote } from '../ui/Card';
import { Button } from '../ui/Button';
import { Avatar } from '../ui/Avatar';

type Row = { rank: number; name: string; lost_kg: number; lost_pct: number; me: boolean; avatar?: string | null };
type Ranking = {
  total: number;
  top: Row[];
  me: { rank: number; lost_kg: number; lost_pct: number } | null;
  has_start: boolean;
  has_weight: boolean;
};

const MEDAL = ['#f5b301', '#9aa5b1', '#cd7f32'];
const pct = (n: number) => `${n > 0 ? '−' : n < 0 ? '+' : ''}${Math.abs(n).toFixed(1)}%`;
const kg = (n: number) => `${n > 0 ? '−' : n < 0 ? '+' : ''}${Math.abs(n).toFixed(1)} kg`;

export function RankingPage() {
  const [data, setData] = useState<Ranking | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const load = async () => {
    setErr(null);
    try {
      setData(await api<Ranking>('GET', '/api/ranking'));
    } catch (e) {
      setErr(bm(e));
    }
  };
  useEffect(() => void load(), []);

  const me = data?.me ?? null;
  const meInTop = !!data?.top.some((r) => r.me);

  return (
    <Layout route="ranking">
      <h1 style="font-size:24px">Ranking</h1>
      <p class="small muted" style="margin-top:2px">Penurunan berat semua ahli, ikut peratus daripada berat permulaan.</p>

      <section class="hero" style="margin-top:12px">
        <span class="pill-t"><i class="ph-fill ph-trophy" aria-hidden="true" /> Kedudukan anda</span>
        {me ? (
          <div class="glass" style="padding:12px;margin-top:10px;text-align:center">
            <span class="num" style="font-size:32px;color:var(--yellow)">#{me.rank}</span>{' '}
            <span style="font-weight:700">daripada {data!.total}</span>
            <p class="small" style="margin-top:4px">{pct(me.lost_pct)} · {kg(me.lost_kg)}</p>
          </div>
        ) : data ? (
          <div class="glass" style="padding:12px;margin-top:10px">
            <p class="small">
              {!data.has_start
                ? 'Lengkapkan data permulaan (berat permulaan) untuk masuk ranking.'
                : !data.has_weight
                  ? 'Isi berat anda di Rekod untuk masuk ranking.'
                  : 'Berat terkini anda belum dapat dikira. Semak semula berat di Rekod.'}
            </p>
            <Button href={!data.has_start ? '#/onboarding' : '#/rekod'} sm variant="yellow" style="margin-top:10px">
              {!data.has_start ? 'Lengkapkan data permulaan' : 'Isi berat di Rekod'}
            </Button>
          </div>
        ) : null}
      </section>

      <Card style="margin-top:12px">
        <h2 style="font-size:16px">Top 10</h2>
        {err ? (
          <p class="small" style="margin-top:8px;color:var(--red-d)">{err} <a href="#/ranking" onClick={(e) => { e.preventDefault(); void load(); }}>Cuba lagi</a></p>
        ) : null}
        {!data && !err ? <p class="small muted" style="margin-top:8px">Memuatkan…</p> : null}
        {data && data.top.length === 0 ? (
          <p class="small muted" style="margin-top:8px">Belum ada data. Ranking muncul bila ahli mula isi berat di Rekod.</p>
        ) : null}
        {(data?.top ?? []).map((r) => (
          <div key={`${r.rank}-${r.name}`} class="li" style={r.me ? 'background:var(--blue-50, #eef4ff);border-radius:10px;padding-left:8px;padding-right:8px' : undefined}>
            <div class="row" style="gap:10px;min-width:0">
              <span class="num" style={`width:28px;text-align:center;font-weight:800;${r.rank <= 3 ? `color:${MEDAL[r.rank - 1]}` : ''}`}>
                {r.rank <= 3 ? <i class="ph-fill ph-medal" aria-hidden="true" /> : null}{r.rank}
              </span>
              <Avatar name={r.name} avatarKey={r.avatar} size={36} />
              <b class="small" style="overflow-wrap:anywhere">{r.name}{r.me ? ' (anda)' : ''}</b>
            </div>
            <div style="text-align:right;flex:none">
              <b class="small num">{pct(r.lost_pct)}</b>
              <p class="tiny muted">{kg(r.lost_kg)}</p>
            </div>
          </div>
        ))}
        {me && !meInTop ? (
          <>
            <p class="tiny muted" style="text-align:center;margin:6px 0">⋯</p>
            <div class="li" style="background:var(--blue-50, #eef4ff);border-radius:10px;padding-left:8px;padding-right:8px">
              <div class="row" style="gap:10px"><span class="num" style="width:28px;text-align:center;font-weight:800">{me.rank}</span><b class="small">Anda</b></div>
              <div style="text-align:right"><b class="small num">{pct(me.lost_pct)}</b><p class="tiny muted">{kg(me.lost_kg)}</p></div>
            </div>
          </>
        ) : null}
        <p class="tiny muted" style="margin-top:10px">Dikira daripada rekod berat pertama anda sejak program bermula ke berat terkini dalam Rekod. Nama dipendekkan untuk privasi. Tukar gambar profil di Akaun.</p>
      </Card>
      <HealthNote />
    </Layout>
  );
}
