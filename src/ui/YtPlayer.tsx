// YouTube player without YouTube's own UI: the IFrame API with controls off, our own play/pause, seek bar,
// time and fullscreen, and a click-blocking layer over the iframe so the title, logo and "Watch on YouTube"
// cannot be reached. Before the first play, while paused and at the end, our own cover hides YouTube's screens.
import { useEffect, useRef, useState } from 'preact/hooks';

type YTPlayer = {
  playVideo(): void;
  pauseVideo(): void;
  seekTo(s: number, allow: boolean): void;
  getCurrentTime(): number;
  getDuration(): number;
  destroy(): void;
};
type YTNamespace = {
  Player: new (el: HTMLElement, opts: Record<string, unknown>) => YTPlayer;
  PlayerState: { ENDED: number; PLAYING: number; PAUSED: number; BUFFERING: number };
};

let apiReady: Promise<YTNamespace> | null = null;
function loadYt(): Promise<YTNamespace> {
  const w = window as unknown as { YT?: YTNamespace & { loaded?: number }; onYouTubeIframeAPIReady?: () => void };
  if (w.YT?.Player) return Promise.resolve(w.YT);
  apiReady ??= new Promise((resolve, reject) => {
    const prev = w.onYouTubeIframeAPIReady;
    w.onYouTubeIframeAPIReady = () => {
      prev?.();
      resolve(w.YT!);
    };
    const s = document.createElement('script');
    s.src = 'https://www.youtube.com/iframe_api';
    s.async = true;
    s.onerror = () => {
      apiReady = null;
      reject(new Error('yt'));
    };
    document.head.appendChild(s);
  });
  return apiReady;
}

export const fmtTime = (s: number) => {
  const t = Math.max(0, Math.floor(s || 0));
  const h = Math.floor(t / 3600);
  const m = Math.floor((t % 3600) / 60);
  const ss = String(t % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`;
};

type State = 'idle' | 'loading' | 'playing' | 'paused' | 'ended' | 'error';

export function YtPlayer({ id, title, thumb }: { id: string; title: string; thumb: string }) {
  const wrap = useRef<HTMLDivElement>(null);
  const host = useRef<HTMLDivElement>(null);
  const player = useRef<YTPlayer | null>(null);
  const [st, setSt] = useState<State>('idle');
  const [t, setT] = useState(0);
  const [dur, setDur] = useState(0);
  const [fs, setFs] = useState(false);

  useEffect(() => () => player.current?.destroy(), [id]);

  // progress clock while playing
  useEffect(() => {
    if (st !== 'playing') return;
    const iv = setInterval(() => {
      const p = player.current;
      if (!p) return;
      setT(p.getCurrentTime());
      setDur(p.getDuration());
    }, 250);
    return () => clearInterval(iv);
  }, [st]);

  useEffect(() => {
    const on = () => setFs(document.fullscreenElement === wrap.current);
    document.addEventListener('fullscreenchange', on);
    return () => document.removeEventListener('fullscreenchange', on);
  }, []);

  const start = async () => {
    if (player.current) {
      player.current.playVideo();
      return;
    }
    setSt('loading');
    try {
      const YT = await loadYt();
      const el = document.createElement('div');
      host.current!.appendChild(el);
      player.current = new YT.Player(el, {
        videoId: id,
        width: '100%',
        height: '100%',
        host: 'https://www.youtube-nocookie.com',
        playerVars: {
          autoplay: 1, controls: 0, disablekb: 1, fs: 0, rel: 0, modestbranding: 1, playsinline: 1,
          iv_load_policy: 3, cc_load_policy: 0, origin: location.origin,
        },
        events: {
          onReady: (e: { target: YTPlayer }) => {
            setDur(e.target.getDuration());
            e.target.playVideo();
          },
          onStateChange: (e: { data: number }) => {
            if (e.data === YT.PlayerState.PLAYING) setSt('playing');
            else if (e.data === YT.PlayerState.PAUSED) setSt('paused');
            else if (e.data === YT.PlayerState.ENDED) setSt('ended');
          },
          onError: () => setSt('error'),
        },
      });
    } catch {
      setSt('error');
    }
  };

  const toggle = () => {
    const p = player.current;
    if (st === 'playing') p?.pauseVideo();
    else if (st === 'ended') {
      p?.seekTo(0, true);
      p?.playVideo();
    } else void start();
  };

  const seek = (e: MouseEvent) => {
    const bar = e.currentTarget as HTMLElement;
    const r = bar.getBoundingClientRect();
    const x = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width));
    if (player.current && dur) {
      player.current.seekTo(x * dur, true);
      setT(x * dur);
    }
  };

  const fullscreen = () => {
    const el = wrap.current;
    if (!el) return;
    if (document.fullscreenElement) void document.exitFullscreen();
    else void el.requestFullscreen?.().catch(() => undefined);
  };

  const cover = st !== 'playing' && st !== 'loading';
  const pct = dur ? Math.min(100, (t / dur) * 100) : 0;

  return (
    <div ref={wrap} class="ytp" style={`position:relative;aspect-ratio:16/9;${fs ? 'width:100%;height:100%' : ''};border-radius:${fs ? 0 : 14}px;overflow:hidden;background:#000;user-select:none`}>
      {/* the iframe is enlarged and cropped so YouTube's top title bar and bottom logo fall outside the box */}
      <div ref={host} aria-hidden="true" style="position:absolute;left:0;right:0;top:-60px;bottom:-60px" />
      {/* click-blocking layer: taps toggle play/pause, never reach YouTube */}
      <div role="button" tabIndex={0} aria-label={st === 'playing' ? 'Jeda' : 'Main'} onClick={toggle}
        onKeyDown={(e) => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); toggle(); } }}
        style="position:absolute;inset:0;cursor:pointer;background:transparent" />
      {cover ? (
        <div style="position:absolute;inset:0;pointer-events:none">
          <img src={thumb} alt="" style={`width:100%;height:100%;object-fit:cover;${st === 'idle' ? '' : 'filter:brightness(.45)'}`} />
          <div style="position:absolute;inset:0;display:grid;place-items:center">
            <div style="text-align:center;color:#fff">
              <i class={`ph-fill ${st === 'ended' ? 'ph-arrow-counter-clockwise' : st === 'error' ? 'ph-warning-circle' : 'ph-play-circle'}`}
                aria-hidden="true" style="font-size:64px;filter:drop-shadow(0 2px 8px rgba(0,0,0,.6))" />
              {st === 'ended' ? <p class="small" style="font-weight:700">Tonton semula</p> : null}
              {st === 'error' ? <p class="small" style="font-weight:700">Video tidak dapat dimainkan. Cuba lagi.</p> : null}
            </div>
          </div>
        </div>
      ) : null}
      {st === 'loading' ? (
        <div style="position:absolute;inset:0;display:grid;place-items:center;pointer-events:none">
          <i class="ph-bold ph-spinner spin" aria-hidden="true" style="font-size:40px;color:#fff" />
        </div>
      ) : null}
      {st !== 'idle' ? (
        <div style="position:absolute;left:0;right:0;bottom:0;padding:8px 10px;background:linear-gradient(transparent,rgba(0,0,0,.75));display:flex;align-items:center;gap:10px;color:#fff">
          <button type="button" onClick={toggle} aria-label={st === 'playing' ? 'Jeda' : 'Main'}
            style="background:none;border:0;color:#fff;font-size:22px;cursor:pointer;display:grid;place-items:center">
            <i class={`ph-fill ${st === 'playing' ? 'ph-pause' : 'ph-play'}`} aria-hidden="true" />
          </button>
          <div role="slider" aria-label={`Kedudukan ${title}`} aria-valuemin={0} aria-valuemax={Math.round(dur)} aria-valuenow={Math.round(t)}
            tabIndex={0} onClick={seek} style="flex:1;height:18px;display:flex;align-items:center;cursor:pointer">
            <div style="position:relative;width:100%;height:4px;border-radius:4px;background:rgba(255,255,255,.3)">
              <div style={`position:absolute;left:0;top:0;bottom:0;width:${pct}%;border-radius:4px;background:var(--blue,#2563eb)`} />
            </div>
          </div>
          <span class="tiny num" style="white-space:nowrap">{fmtTime(t)} / {fmtTime(dur)}</span>
          {document.fullscreenEnabled ? (
            <button type="button" onClick={fullscreen} aria-label={fs ? 'Keluar skrin penuh' : 'Skrin penuh'}
              style="background:none;border:0;color:#fff;font-size:20px;cursor:pointer;display:grid;place-items:center">
              <i class={`ph-bold ${fs ? 'ph-corners-in' : 'ph-corners-out'}`} aria-hidden="true" />
            </button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
