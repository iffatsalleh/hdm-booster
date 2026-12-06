// Announcement helpers (unit-tested): split a message into text and https links (rendered as nodes, never HTML),
// and the per-account list of cards the member closed on this phone.

export type Part = { text: string; href?: string };

/** Text with http(s) links marked; trailing punctuation stays outside the link. */
export function linkParts(s: string): Part[] {
  const out: Part[] = [];
  const re = /https?:\/\/[^\s<>"']+/g;
  let last = 0;
  for (let m = re.exec(s); m; m = re.exec(s)) {
    let url = m[0];
    const trail = /[.,;:!?)\]]+$/.exec(url)?.[0] ?? '';
    url = url.slice(0, url.length - trail.length);
    if (m.index > last) out.push({ text: s.slice(last, m.index) });
    out.push({ text: url, href: url });
    last = m.index + url.length;
  }
  if (last < s.length) out.push({ text: s.slice(last) });
  return out;
}

const key = (uid: string) => `hdm_ann_closed_${uid}`;

export function closedIds(uid: string): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(key(uid)) ?? '[]');
    return Array.isArray(v) ? v.filter((x) => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

export function closeId(uid: string, id: string): void {
  try {
    localStorage.setItem(key(uid), JSON.stringify([...closedIds(uid).filter((x) => x !== id), id].slice(-50)));
  } catch {
    /* private mode: the card just comes back next visit */
  }
}
