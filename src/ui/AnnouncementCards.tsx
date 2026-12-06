// Utama: active announcements from the admin, newest first. "Tutup" hides a card on this phone.
import { useEffect, useState } from 'preact/hooks';
import { api } from '../lib/api';
import { closeId, closedIds, linkParts } from '../lib/announce';
import { formatDMY } from '../lib/dates';

type Ann = { id: string; title: string; body: string; created_at: string };

export function AnnouncementCards({ uid }: { uid: string }) {
  const [list, setList] = useState<Ann[]>([]);
  const [closed, setClosed] = useState<string[]>(() => closedIds(uid));

  useEffect(() => {
    let live = true;
    setClosed(closedIds(uid));
    api<Ann[]>('GET', '/api/announcements').then((r) => live && setList(Array.isArray(r) ? r : [])).catch(() => undefined);
    return () => { live = false; };
  }, [uid]);

  const shown = list.filter((a) => !closed.includes(a.id));
  if (!shown.length) return null;
  return (
    <>
      {shown.map((a) => (
        <section key={a.id} class="card" aria-labelledby={`ann-${a.id}`}
          style="margin-top:12px;border-left:4px solid var(--yellow);position:relative">
          <button type="button" aria-label="Tutup pengumuman" onClick={() => { closeId(uid, a.id); setClosed(closedIds(uid)); }}
            style="position:absolute;top:8px;right:8px;background:none;border:0;padding:6px;cursor:pointer;color:var(--muted)">
            <i class="ph-bold ph-x" aria-hidden="true" />
          </button>
          <p class="tiny muted"><i class="ph-fill ph-megaphone" aria-hidden="true" style="color:var(--yellow)" /> Pengumuman · {formatDMY(a.created_at.slice(0, 10))}</p>
          <h2 id={`ann-${a.id}`} style="font-size:16px;margin:4px 28px 6px 0;overflow-wrap:anywhere">{a.title}</h2>
          <p class="small" style="white-space:pre-line;overflow-wrap:anywhere">
            {linkParts(a.body).map((p, i) => (p.href
              ? <a key={i} href={p.href} target="_blank" rel="noopener noreferrer">{p.text}</a>
              : <span key={i}>{p.text}</span>))}
          </p>
        </section>
      ))}
    </>
  );
}
