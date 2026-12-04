// #/video: the program's videos (YouTube, unlisted). The YouTube id only arrives for members holding the
// video's item; others see the card locked. #/video/:id plays one inside the app (youtube-nocookie embed).
import { useEffect, useState } from 'preact/hooks';
import { api } from '../lib/api';
import { bm } from '../lib/errors';
import { Layout } from '../ui/Layout';
import { Card, HealthNote } from '../ui/Card';
import { Empty } from '../ui/Empty';
import { LockBadge } from '../ui/LockBadge';
import { UpgradeButton } from '../ui/Upgrade';

export type Video = {
  id: string;
  title: string;
  description: string | null;
  duration: string | null;
  sort: number;
  locked: boolean;
  youtube_id: string | null;
};

const YT_ID = /^[A-Za-z0-9_-]{11}$/;
export const thumbUrl = (yt: string) => `https://i.ytimg.com/vi/${yt}/hqdefault.jpg`;
/** Privacy-enhanced embed: no related videos from other channels, no YouTube branding overlay. */
export const embedUrl = (yt: string) =>
  `https://www.youtube-nocookie.com/embed/${yt}?rel=0&modestbranding=1&playsinline=1`;

let cache: Video[] | null = null;

function useVideos() {
  const [list, setList] = useState<Video[] | null>(cache);
  const [err, setErr] = useState<string | null>(null);
  const load = async () => {
    setErr(null);
    try {
      cache = await api<Video[]>('GET', '/api/videos');
      setList(cache);
    } catch (e) {
      setErr(bm(e));
    }
  };
  useEffect(() => void load(), []);
  return { list, err, load };
}

function Thumb({ v }: { v: Video }) {
  const yt = v.youtube_id && YT_ID.test(v.youtube_id) ? v.youtube_id : null;
  return (
    <div style="position:relative;aspect-ratio:16/9;border-radius:12px;overflow:hidden;background:var(--navy)">
      {yt ? <img src={thumbUrl(yt)} alt="" loading="lazy" style="width:100%;height:100%;object-fit:cover;display:block" /> : null}
      <span style="position:absolute;inset:0;display:grid;place-items:center">
        <i class={`ph-fill ${v.locked ? 'ph-lock-key' : 'ph-play-circle'}`} aria-hidden="true"
          style="font-size:46px;color:#fff;filter:drop-shadow(0 2px 6px rgba(0,0,0,.5))" />
      </span>
      {v.duration ? (
        <span class="tiny" style="position:absolute;right:8px;bottom:8px;background:rgba(15,23,42,.8);color:#fff;padding:2px 6px;border-radius:6px;font-weight:700">
          {v.duration}
        </span>
      ) : null}
    </div>
  );
}

export function Videos() {
  const { list, err, load } = useVideos();
  return (
    <Layout route="video">
      <h1 style="font-size:24px">Video</h1>
      <p class="small muted" style="margin-top:2px">Tonton video program HDM BOOSTER terus di sini.</p>
      {err ? (
        <p class="small" style="margin-top:12px;color:var(--red-d)">{err} <a href="#/video" onClick={(e) => { e.preventDefault(); void load(); }}>Cuba lagi</a></p>
      ) : null}
      {!list && !err ? <p class="small muted" style="margin-top:12px">Memuatkan…</p> : null}
      {list && !list.length ? (
        <div style="margin-top:14px"><Empty icon="ph-bold ph-video" title="Tiada video lagi" text="Video akan dipaparkan di sini apabila tersedia." /></div>
      ) : null}
      <div class="grid2" style="margin-top:14px">
        {(list ?? []).map((v) => (v.locked ? (
          <article key={v.id} class="card locked">
            <div class="dim"><Thumb v={v} /></div>
            <h3 style="font-size:15px;margin-top:10px">{v.title}</h3>
            <LockBadge />
            <UpgradeButton sm style="margin-top:8px" />
          </article>
        ) : (
          <a key={v.id} class="card" href={`#/video/${encodeURIComponent(v.id)}`} style="color:inherit;display:block">
            <Thumb v={v} />
            <h3 style="font-size:15px;margin-top:10px">{v.title}</h3>
            {v.description ? <p class="tiny muted" style="margin-top:4px">{v.description}</p> : null}
          </a>
        )))}
      </div>
      <HealthNote />
    </Layout>
  );
}

export function VideoPlay({ id }: { id: string }) {
  const { list, err, load } = useVideos();
  const v = list?.find((x) => x.id === id) ?? null;
  const idx = list && v ? list.indexOf(v) : -1;
  const next = list && idx >= 0 ? list.slice(idx + 1).find((x) => !x.locked) ?? null : null;
  const yt = v?.youtube_id && YT_ID.test(v.youtube_id) ? v.youtube_id : null;
  return (
    <Layout route="video" title={v?.title ?? 'Video'} back="#/video">
      {err ? <p class="small" style="color:var(--red-d)">{err} <a href="#/video" onClick={(e) => { e.preventDefault(); void load(); }}>Cuba lagi</a></p> : null}
      {!list && !err ? <p class="small muted">Memuatkan…</p> : null}
      {list && !v ? <Card><p class="small">Video tidak dijumpai. <a href="#/video">Kembali ke senarai video</a></p></Card> : null}
      {v && v.locked ? (
        <Card class="locked"><LockBadge /><p class="small muted" style="margin-top:8px">Video ini tiada dalam pakej anda.</p><UpgradeButton style="margin-top:10px" /></Card>
      ) : null}
      {v && yt ? (
        <>
          <div style="position:relative;aspect-ratio:16/9;border-radius:14px;overflow:hidden;background:#000">
            <iframe src={embedUrl(yt)} title={v.title} style="position:absolute;inset:0;width:100%;height:100%;border:0"
              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen"
              allowFullScreen referrerpolicy="strict-origin-when-cross-origin" loading="lazy" />
          </div>
          <h2 style="font-size:18px;margin-top:12px">{v.title}</h2>
          {v.duration ? <p class="tiny muted">{v.duration}</p> : null}
          {v.description ? <p class="small" style="margin-top:8px;white-space:pre-line">{v.description}</p> : null}
          {next ? (
            <a class="card row" href={`#/video/${encodeURIComponent(next.id)}`} style="margin-top:14px;gap:12px;color:inherit;display:flex">
              <div style="width:120px;flex:none"><Thumb v={next} /></div>
              <div style="min-width:0"><p class="tiny muted">Seterusnya</p><b class="small">{next.title}</b></div>
            </a>
          ) : null}
        </>
      ) : null}
    </Layout>
  );
}
