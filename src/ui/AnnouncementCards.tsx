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
        <section key={a.id} aria-labelledby={`ann-${a.id}`}
          style="position:relative;margin-bottom:12px;padding:16px 16px 18px;border-radius:18px;background:var(--yellow);color:var(--navy);box-shadow:0 10px 28px rgba(250,204,21,.35);font-family:'Outfit','Inter',Arial,sans-serif">
          <button type="button" aria-label="Tutup pengumuman" onClick={() => { closeId(uid, a.id); setClosed(closedIds(uid)); }}
            style="position:absolute;top:10px;right:10px;width:34px;height:34px;display:grid;place-items:center;border-radius:50%;background:rgba(15,23,42,.1);border:0;cursor:pointer;color:var(--navy)">
            <i class="ph-bold ph-x" aria-hidden="true" style="font-size:16px" />
          </button>
          <p style="display:flex;align-items:center;gap:8px;font-size:13px;font-weight:700;letter-spacing:.04em;text-transform:uppercase;margin-right:40px">
            <span aria-hidden="true" style="width:28px;height:28px;border-radius:50%;background:var(--navy);color:var(--yellow);display:grid;place-items:center;flex:none">
              <i class="ph-fill ph-megaphone" style="font-size:15px" />
            </span>
            Pengumuman · {formatDMY(a.created_at.slice(0, 10))}
          </p>
          <h2 id={`ann-${a.id}`} style="font-family:inherit;font-size:20px;font-weight:800;line-height:1.25;margin:10px 0 6px;overflow-wrap:anywhere">{a.title}</h2>
          <p style="font-size:16px;font-weight:600;line-height:1.55;white-space:pre-line;overflow-wrap:anywhere">
            {linkParts(a.body).map((p, i) => (p.href
              ? <a key={i} href={p.href} target="_blank" rel="noopener noreferrer" style="color:var(--navy);text-decoration:underline;font-weight:800">{p.text}</a>
              : <span key={i}>{p.text}</span>))}
          </p>
        </section>
      ))}
    </>
  );
}
