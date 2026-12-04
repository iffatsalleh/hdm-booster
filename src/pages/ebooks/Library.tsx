// Ebook library (mockup library-ebook.html): catalog.ebooks from GET /api/me; open iff the item is entitled.
// Each open ebook shows "Muat turun" until its PDF is saved on the device, a progress bar while it downloads
// (resumable, shared with the reader), then "Baca".
import { useEffect, useState } from 'preact/hooks';
import { api } from '../../lib/api';
import { bm } from '../../lib/errors';
import { loadEbookShared, savedState, watchEbook, type LoadProgress } from '../../lib/ebookCache';
import { openPdf } from '../../lib/pdf';
import { printEbook, type PrintProgress } from '../../lib/printEbook';
import { coverSrc } from '../../lib/coverGen';
import { toast } from '../../ui/Toast';
import { useSession, type CatalogEbook, type Reading } from '../../state/session';
import { Button } from '../../ui/Button';
import { coverTitle, dmy, ebookNo, isEbookOpen, knownPages, recentProgress, watermarkText } from '../../lib/reader';
import { Layout } from '../../ui/Layout';
import { HealthNote } from '../../ui/Card';
import { Empty } from '../../ui/Empty';
import { LockBadge } from '../../ui/LockBadge';
import { UpgradeButton, upgradeHref } from '../../ui/Upgrade';

const safeImg = (u: string | null) => (u && /^https:\/\//i.test(u) ? u : null);

export function Cover({ e }: { e: CatalogEbook }) {
  // an https cover_url set by the admin wins; else the cover generated from page 1; else the coloured tile
  const [failed, setFailed] = useState(false);
  const img = safeImg(e.cover_url) ?? (failed ? null : coverSrc(e.id, e.file_updated_at));
  return (
    <div class={`cover g${((e.sort - 1) % 4 + 4) % 4 + 1}`} style={img ? 'padding:0;background:#fff' : undefined}>
      {img ? (
        <img src={img} alt="" loading="lazy" style="width:100%;height:100%;object-fit:cover;object-position:top"
          onError={() => setFailed(true)} />
      ) : (
        <>
          <span class="no">{ebookNo(e)}</span>
          <span class="tt">{coverTitle(e.title)}</span>
        </>
      )}
    </div>
  );
}

function progressOf(e: CatalogEbook, rows: Reading[]) {
  const row = rows.find((r) => r.ebook_id === e.id);
  const mine = recentProgress(e.id);
  const page = mine?.last_page ?? row?.last_page ?? 0;
  const finished = !!mine?.finished || !!row?.finished_at;
  return { page, finished, total: knownPages(e.id) };
}

type DlState =
  | { k: 'checking' }
  | { k: 'none'; partial: boolean }
  | { k: 'downloading'; done: number; total: number }
  | { k: 'ready' }
  | { k: 'error'; msg: string };

const readHref = (e: CatalogEbook) => `#/ebook/${encodeURIComponent(e.id)}`;

function startDownload(e: CatalogEbook, onProgress: (p: LoadProgress) => void): Promise<ArrayBuffer> {
  const ticket = async () =>
    (await api<{ ticket: string }>('POST', `/api/ebook/${encodeURIComponent(e.id)}/ticket`)).ticket;
  return loadEbookShared(e.id, e.file_updated_at, ticket, onProgress, { queued: true });
}

/** "Cetak" on the card: the saved PDF is opened and printed page by page with the buyer-name watermark. */
function PrintButton({ e }: { e: CatalogEbook }) {
  const s = useSession();
  const [prog, setProg] = useState<PrintProgress | null>(null);
  const run = async () => {
    setProg({ done: 0, total: 0 });
    let doc: Awaited<ReturnType<typeof openPdf>> | null = null;
    try {
      const ticket = async () =>
        (await api<{ ticket: string }>('POST', `/api/ebook/${encodeURIComponent(e.id)}/ticket`)).ticket;
      const buf = await loadEbookShared(e.id, e.file_updated_at, ticket);
      doc = await openPdf(buf);
      const wm = watermarkText(s.profile ?? { full_name: null, phone: null, email: null });
      await printEbook(doc, `${ebookNo(e)} ${e.title}`, wm, setProg);
    } catch (err) {
      toast(bm(err) || 'Cetakan tidak dapat disediakan. Cuba lagi.', 'red', 7000);
    } finally {
      void doc?.destroy();
      setProg(null);
    }
  };
  if (prog) {
    return (
      <Button sm block variant="ghost" style="margin-top:6px" disabled>
        <i class="ph-bold ph-spinner spin" aria-hidden="true" /> {prog.total ? `Menyediakan ${prog.done}/${prog.total}` : 'Menyediakan…'}
      </Button>
    );
  }
  return (
    <Button sm block variant="outline" icon="ph-bold ph-printer" style="margin-top:6px" onClick={() => void run()}>Cetak</Button>
  );
}

function EbookAction({ e }: { e: CatalogEbook }) {
  const [st, setSt] = useState<DlState>({ k: 'checking' });

  const follow = (promise: Promise<ArrayBuffer>, live: () => boolean) =>
    promise.then(
      () => live() && setSt({ k: 'ready' }),
      (err) => live() && setSt({ k: 'error', msg: bm(err) }),
    );

  useEffect(() => {
    let live = true;
    const onP = (p: LoadProgress) => live && setSt({ k: 'downloading', done: p.done, total: p.total });
    const running = watchEbook(e.id, e.file_updated_at, onP);
    if (running) {
      setSt((cur) => (cur.k === 'downloading' ? cur : { k: 'downloading', done: 0, total: 0 }));
      void follow(running.promise, () => live);
    } else {
      void savedState(e.id, e.file_updated_at).then((s) => {
        if (live) setSt(s === 'full' ? { k: 'ready' } : { k: 'none', partial: s === 'partial' });
      });
    }
    return () => {
      live = false;
      running?.stop();
    };
  }, [e.id, e.file_updated_at]);

  const download = () => {
    setSt({ k: 'downloading', done: 0, total: 0 });
    let live = true;
    const onP = (p: LoadProgress) => live && setSt({ k: 'downloading', done: p.done, total: p.total });
    void follow(startDownload(e, onP), () => live).finally(() => { live = false; });
  };

  if (st.k === 'ready') {
    return (
      <>
        <Button href={readHref(e)} sm block icon="ph-bold ph-book-open" style="margin-top:10px">Baca</Button>
        <PrintButton e={e} />
      </>
    );
  }
  if (st.k === 'downloading') {
    const pct = st.total ? Math.round((st.done / st.total) * 100) : 0;
    return (
      <div style="margin-top:10px" role="status" aria-live="polite">
        <div class="bar"><span style={`width:${pct}%`} /></div>
        <p class="tiny muted" style="margin-top:4px">
          <i class="ph-bold ph-spinner spin" aria-hidden="true" /> {st.total ? `Memuat turun ${pct}%` : 'Menyediakan…'}
        </p>
      </div>
    );
  }
  if (st.k === 'checking') return <div style="height:38px;margin-top:10px" aria-hidden="true" />;
  return (
    <>
      {st.k === 'error' ? <p class="tiny" style="margin-top:8px;color:var(--red-d)">{st.msg}</p> : null}
      <Button sm block variant="outline" icon="ph-bold ph-download-simple" style="margin-top:10px" onClick={download}>
        {st.k === 'error' ? 'Cuba lagi' : st.partial ? 'Sambung muat turun' : 'Muat turun'}
      </Button>
    </>
  );
}

function OpenCard({ e, rows }: { e: CatalogEbook; rows: Reading[] }) {
  const p = progressOf(e, rows);
  const updated = dmy(e.file_updated_at);
  const pct = p.finished ? 100 : p.total && p.page ? Math.min(100, Math.round((p.page / p.total) * 100)) : 0;
  return (
    <article class="card ebook">
      <Cover e={e} />
      <h3>{e.title}</h3>
      <span class="badge green"><i class="ph-bold ph-lock-key-open" aria-hidden="true" /> Terbuka</span>
      {e.description ? <p class="tiny muted" style="margin-top:6px">{e.description}</p> : null}
      {updated ? <p class="tiny muted" style="margin-top:6px">Dikemas kini {updated}</p> : null}
      {p.finished || p.page > 0 ? (
        <>
          <div class="bar" style="margin-top:8px"><span style={`width:${pct}%`} /></div>
          <p class="tiny muted" style="margin-top:4px">
            {p.finished ? 'Selesai dibaca' : p.total ? `Hal. ${p.page}/${p.total}` : `Hal. ${p.page}`}
          </p>
        </>
      ) : null}
      <EbookAction e={e} />
    </article>
  );
}

function LockedCard({ e }: { e: CatalogEbook }) {
  const updated = dmy(e.file_updated_at);
  return (
    <article class="card ebook locked">
      <div class="dim"><Cover e={e} /></div>
      <h3>{e.title}</h3>
      <LockBadge />
      <p class="tiny muted" style="margin-top:6px">Tersedia dalam Pakej Complete</p>
      {updated ? <p class="tiny muted" style="margin-top:2px">Dikemas kini {updated}</p> : null}
      <UpgradeButton sm style="margin-top:8px" />
    </article>
  );
}

export function Library() {
  const s = useSession();
  const ebooks = [...(s.catalog?.ebooks ?? [])].sort((a, b) => a.sort - b.sort);
  const open = ebooks.filter((e) => isEbookOpen(e, s.entitlements)).length;
  const locked = ebooks.length - open;

  return (
    <Layout route="ebook">
      <h1 style="font-size:24px">Ebook saya</h1>
      <p class="small muted" style="margin-top:2px">{open} daripada {ebooks.length} dibuka</p>
      {ebooks.length === 0 ? (
        <div style="margin-top:14px">
          <Empty icon="ph-bold ph-books" title="Tiada ebook lagi" text="Ebook akan dipaparkan di sini apabila tersedia." />
        </div>
      ) : (
        <div class="grid2" style="margin-top:14px">
          {ebooks.map((e) => (isEbookOpen(e, s.entitlements) ? <OpenCard key={e.id} e={e} rows={s.reading} /> : <LockedCard key={e.id} e={e} />))}
        </div>
      )}
      <HealthNote />
      {locked > 0 ? (
        <>
          <div style="height:64px" aria-hidden="true" />
          <a class="btn yellow block sticky-cta" href={upgradeHref(s)} target="_blank" rel="noopener noreferrer">
            <i class="ph-fill ph-lock-key" aria-hidden="true" /> {locked} ebook lagi dalam Pakej Complete — Naik taraf
          </a>
        </>
      ) : null}
    </Layout>
  );
}
