// #/admin/kandungan — content CRUD: batches & phases, ebooks, groups, packages & items, message templates.
import { useEffect, useState } from 'preact/hooks';
import { Button } from '../../ui/Button';
import { act, adminApi, AdminShell, useLoad, type Row } from './ui';
import { makeCover } from '../../lib/coverGen';
import { bm } from '../../lib/errors';
import { toast } from '../../ui/Toast';
import { CrudTable } from './Crud';

const TABS = [
  ['batch', 'Batch & Fasa'], ['ebook', 'Ebook'], ['video', 'Video'], ['group', 'Group'], ['pakej', 'Pakej & Item'], ['templat', 'Templat & tetapan'],
] as const;
type Tab = (typeof TABS)[number][0];

const C = (t: string) => `/api/admin/content/${t}`;

export function Content() {
  const [tab, setTab] = useState<Tab>('batch');
  const [ver, setVer] = useState(0);
  const bump = () => setVer((v) => v + 1);
  // option lists from the live tables (refreshed when a table changes)
  const items = useLoad(() => adminApi<Row[]>('GET', C('items')), [ver]);
  const batches = useLoad(() => adminApi<Row[]>('GET', C('batches')), [ver]);
  const pkgs = useLoad(() => adminApi<Row[]>('GET', C('packages')), [ver]);
  const itemOpts = (kind?: string) => (items.data ?? []).filter((i) => !kind || i.kind === kind)
    .map((i) => ({ value: String(i.key), label: `${String(i.name)} (${String(i.key)})` }));
  const batchOpts = (batches.data ?? []).map((b) => ({ value: String(b.id), label: String(b.name) }));
  const pkgOpts = (pkgs.data ?? []).map((k) => ({ value: String(k.id), label: String(k.name) }));

  return (
    <AdminShell section="kandungan" title="Kandungan">
      <div class="tabs" role="tablist">
        {TABS.map(([k, l]) => (
          <button key={k} type="button" role="tab" aria-selected={tab === k} class={tab === k ? 'on' : undefined} onClick={() => setTab(k)}>{l}</button>
        ))}
      </div>
      <div class="stack-c">
        {tab === 'batch' ? (
          <CrudTable title="Batch" base={C('batches')} deleteAction="content.delete" onChange={bump}
            idOf={(r) => String(r.id)} labelOf={(r) => String(r.name)}
            newRow={() => ({ status: 'akan_datang', phases: [] })}
            cols={[
              { key: 'name', label: 'Nama', type: 'text', required: true },
              { key: 'sales_open_at', label: 'Jualan dibuka', type: 'datetime' },
              { key: 'sales_close_at', label: 'Jualan ditutup', type: 'datetime' },
              { key: 'program_start', label: 'Program bermula', type: 'date' },
              { key: 'program_end', label: 'Program tamat', type: 'date' },
              { key: 'status', label: 'Status', type: 'select', required: true,
                options: ['akan_datang', 'berjalan', 'tamat'].map((v) => ({ value: v, label: v })) },
              { key: 'phases', label: 'Fasa', type: 'phases' },
            ]} />
        ) : null}
        {tab === 'ebook' ? <CoversAll ver={ver} /> : null}
        {tab === 'ebook' ? (
          <CrudTable title="Ebook" base={C('ebooks')} deleteAction="content.delete" onChange={bump}
            idOf={(r) => String(r.id)} labelOf={(r) => String(r.title)}
            newRow={() => ({ allow_download: false, sort: 0 })}
            extra={(r, reload) => <><MarkUpdated row={r} reload={() => { reload(); bump(); }} /> <CoverOne row={r} /></>}
            cols={[
              { key: 'number', label: 'No.', type: 'number' },
              { key: 'title', label: 'Tajuk', type: 'text', required: true },
              { key: 'item_key', label: 'Item', type: 'select', required: true, options: itemOpts('ebook') },
              { key: 'description', label: 'Penerangan', type: 'textarea', list: false },
              { key: 'cover_url', label: 'URL kulit', type: 'text', list: false },
              { key: 'file_drive_id', label: 'Drive file ID', type: 'text', mono: true },
              { key: 'allow_download', label: 'Benarkan muat turun', type: 'bool' },
              { key: 'file_updated_at', label: 'Dikemas kini', type: 'datetime' },
              { key: 'sort', label: 'Susunan', type: 'number', list: false },
            ]} />
        ) : null}
        {tab === 'video' ? (
          <CrudTable title="Video" base={C('videos')} deleteAction="content.delete"
            idOf={(r) => String(r.id)} labelOf={(r) => String(r.title)}
            newRow={() => ({ item_key: 'sistem', active: true, sort: 0 })}
            cols={[
              { key: 'title', label: 'Tajuk', type: 'text', required: true },
              { key: 'youtube', label: 'Link YouTube', type: 'text', required: true,
                hint: 'Tampal link video YouTube (Unlisted), cth. https://youtu.be/xxxxxxxxxxx' },
              { key: 'duration', label: 'Durasi', type: 'text', hint: 'Pilihan, cth. 6:30' },
              { key: 'description', label: 'Penerangan', type: 'textarea', list: false },
              { key: 'item_key', label: 'Akses (item)', type: 'select', required: true, options: itemOpts(),
                hint: '"Sistem" = semua pembeli (Basic & Lengkap).' },
              { key: 'sort', label: 'Susunan', type: 'number' },
              { key: 'active', label: 'Aktif', type: 'bool' },
            ]} />
        ) : null}
        {tab === 'group' ? (
          <CrudTable title="Group" base={C('groups')} deleteAction="content.delete"
            idOf={(r) => String(r.id)} labelOf={(r) => String(r.name)}
            cols={[
              { key: 'name', label: 'Nama', type: 'text', required: true },
              { key: 'item_key', label: 'Item', type: 'select', required: true, options: itemOpts('group') },
              { key: 'batch_id', label: 'Batch', type: 'select', options: batchOpts, hint: 'Kosong = semua batch.' },
              { key: 'coach', label: 'Coach', type: 'text' },
              { key: 'description', label: 'Penerangan', type: 'textarea', list: false },
              { key: 'invite_url', label: 'Pautan jemputan', type: 'text', mono: true },
            ]} />
        ) : null}
        {tab === 'pakej' ? (
          <>
            <CrudTable title="Pakej" base={C('packages')} deleteAction="content.delete" onChange={bump}
              idOf={(r) => String(r.id)} labelOf={(r) => String(r.name)} newRow={() => ({ sellable: true })}
              cols={[
                { key: 'id', label: 'ID', type: 'text', pk: true, required: true, mono: true },
                { key: 'name', label: 'Nama', type: 'text', required: true },
                { key: 'price_rm', label: 'Harga RM', type: 'number', required: true },
                { key: 'sellable', label: 'Dijual', type: 'bool' },
              ]} />
            <CrudTable title="Item dalam pakej" base={C('package_items')} deleteAction="content.delete"
              idOf={(r) => `${String(r.package_id)}:${String(r.item_key)}`} labelOf={(r) => `${String(r.package_id)} → ${String(r.item_key)}`}
              cols={[
                { key: 'package_id', label: 'Pakej', type: 'select', pk: true, required: true, options: pkgOpts },
                { key: 'item_key', label: 'Item', type: 'select', pk: true, required: true, options: itemOpts() },
              ]} />
            <CrudTable title="Item" base={C('items')} deleteAction="content.delete" onChange={bump}
              idOf={(r) => String(r.key)} labelOf={(r) => String(r.name)} newRow={() => ({ active: true, sort: 0, kind: 'modul' })}
              cols={[
                { key: 'key', label: 'Kunci', type: 'text', pk: true, required: true, mono: true },
                { key: 'name', label: 'Nama', type: 'text', required: true },
                { key: 'kind', label: 'Jenis', type: 'select', required: true,
                  options: ['modul', 'ebook', 'tool', 'group'].map((v) => ({ value: v, label: v })) },
                { key: 'sort', label: 'Susunan', type: 'number' },
                { key: 'active', label: 'Aktif', type: 'bool' },
              ]} />
          </>
        ) : null}
        {tab === 'templat' ? (
          <CrudTable title="Templat mesej & tetapan" base={C('app_settings')} deleteAction="content.delete"
            idOf={(r) => String(r.key)} labelOf={(r) => String(r.key)} newRow={() => ({ public: false })}
            note={<p class="small muted" style="margin-bottom:10px">Pemegang tempat: <code>{'{nama}'}</code>, <code>{'{kod}'}</code>, <code>{'{pautan}'}</code>. Tetapan awam (public) dihantar kepada semua peserta; templat WhatsApp mesti kekal tidak awam.</p>}
            cols={[
              { key: 'key', label: 'Kunci', type: 'text', pk: true, required: true, mono: true },
              { key: 'value', label: 'Nilai', type: 'setting' },
              { key: 'public', label: 'Awam', type: 'bool' },
            ]} />
        ) : null}
      </div>
    </AdminShell>
  );
}

function MarkUpdated({ row, reload }: { row: Row; reload: () => void }) {
  const [busy, setBusy] = useState(false);
  return (
    <Button sm variant="outline" loading={busy} onClick={async () => {
      setBusy(true);
      const r = await act(() => adminApi('PUT', `${C('ebooks')}/${row.id}`, { file_updated_at: new Date().toISOString() }),
        'Ebook ditanda dikemas kini. Peserta akan memuat turun salinan baharu.');
      setBusy(false);
      if (r) reload();
    }}>Tanda dikemas kini</Button>
  );
}

const api = <T,>(method: 'POST', path: string, body?: unknown) => adminApi<T>(method, path, body);

/** "Jana cover" for one ebook: page 1 of its PDF becomes the cover readers see. */
function CoverOne({ row }: { row: Row }) {
  const [msg, setMsg] = useState<string | null>(null);
  if (!row.file_drive_id) return null;
  const run = async () => {
    setMsg('Memuat turun…');
    try {
      await makeCover(String(row.id), api, (p) => setMsg(p.cached ? 'Menjana…' : `Memuat turun ${p.done}/${p.total}`));
      toast(`Cover "${String(row.title)}" dijana daripada halaman 1.`, 'green');
    } catch (e) {
      toast(bm(e) || 'Cover tidak dapat dijana.', 'red', 7000);
    } finally {
      setMsg(null);
    }
  };
  return (
    <Button sm variant="outline" loading={false} disabled={!!msg} onClick={() => void run()}>
      {msg ?? 'Jana cover'}
    </Button>
  );
}

/** An ebook needs a cover when it has a file and no cover yet, or its file changed after the cover was made. */
export function coverStale(r: Row): boolean {
  if (!r.file_drive_id) return false;
  if (!r.cover_updated_at) return true;
  return !!r.file_updated_at && Date.parse(String(r.file_updated_at)) > Date.parse(String(r.cover_updated_at));
}

let autoRunning = false;

/**
 * Covers are made automatically: whenever this tab opens or an ebook is saved, every ebook with a missing or
 * stale cover gets one from page 1 (one at a time, in this admin's browser). "Jana semula semua" redoes them all.
 */
function CoversAll({ ver }: { ver: number }) {
  const [msg, setMsg] = useState<string | null>(null);
  const run = async (all: boolean) => {
    if (autoRunning) return;
    autoRunning = true;
    try {
      const rows = ((await adminApi<Row[]>('GET', C('ebooks')).catch(() => [])) ?? [])
        .filter((r) => r.file_drive_id && (all || coverStale(r)));
      if (!rows.length) return;
      let ok = 0;
      const failed: string[] = [];
      for (let i = 0; i < rows.length; i++) {
        const r = rows[i];
        const tag = `${i + 1}/${rows.length} ${String(r.title)}`;
        setMsg(tag);
        try {
          await makeCover(String(r.id), api, (p) => setMsg(`${tag}: ${p.cached ? 'menjana' : `muat turun ${p.done}/${p.total}`}`));
          ok++;
        } catch {
          failed.push(String(r.title));
        }
      }
      toast(`${ok} cover dijana automatik.${failed.length ? ` Gagal: ${failed.join(', ')}.` : ''}`, failed.length ? 'yellow' : 'green', 9000);
    } finally {
      autoRunning = false;
      setMsg(null);
    }
  };
  useEffect(() => { void run(false); }, [ver]);
  return (
    <div class="card row" style="justify-content:space-between;gap:10px;margin-bottom:12px;flex-wrap:wrap">
      <p class="small muted" style="flex:1;min-width:220px">
        {msg
          ? <><i class="ph-bold ph-spinner spin" aria-hidden="true" /> Menjana cover {msg}. Biarkan halaman ini terbuka.</>
          : <>Cover ebook dijana <b>automatik</b> daripada halaman pertama PDF: untuk ebook baharu, dan bila fail PDF ditukar.</>}
      </p>
      <Button sm variant="outline" icon="ph-bold ph-image" disabled={!!msg} onClick={() => void run(true)}>Jana semula semua</Button>
    </div>
  );
}
