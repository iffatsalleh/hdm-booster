// Hash router: pure parse + guard (unit-tested) and a tiny hook for the current route.
import { useEffect, useState } from 'preact/hooks';

export type RouteName =
  | 'home' | 'masuk' | 'daftar' | 'lupa' | 'onboarding' | 'ebook' | 'ebook_read' | 'tdee' | 'group'
  | 'akaun' | 'akaun_kod' | 'aktif' | 'bantuan' | 'rekod' | 'ranking' | 'cabaran' | 'video' | 'video_play' | 'sijil' | 'admin' | 'tiada';

export type Route = { name: RouteName; params: Record<string, string>; path: string; query?: Record<string, string> };

const TABLE: [RouteName, RegExp, string[]][] = [
  ['home', /^\/$/, []],
  ['masuk', /^\/masuk$/, []],
  ['daftar', /^\/daftar$/, []],
  ['lupa', /^\/lupa$/, []],
  ['onboarding', /^\/onboarding$/, []],
  ['ebook', /^\/ebook$/, []],
  ['ebook_read', /^\/ebook\/([^/]+)$/, ['id']],
  ['tdee', /^\/tdee$/, []],
  ['group', /^\/group$/, []],
  ['akaun', /^\/akaun$/, []],
  ['akaun_kod', /^\/akaun\/kod$/, []],
  ['aktif', /^\/aktif$/, []],
  ['bantuan', /^\/bantuan$/, []],
  ['rekod', /^\/rekod$/, []],
  ['ranking', /^\/ranking$/, []],
  ['sijil', /^\/sijil$/, []],
  ['video', /^\/video$/, []],
  ['video_play', /^\/video\/([^/]+)$/, ['id']],
  ['cabaran', /^\/cabaran$/, []],
  ['admin', /^\/admin(?:\/(.*))?$/, ['rest']],
];

/** Auth pages: for signed-out users; a signed-in, onboarded user is sent home. */
export const PUBLIC_ROUTES: ReadonlySet<RouteName> = new Set(['masuk', 'daftar', 'lupa']);
/** Reachable by anyone, signed in or not, onboarded or not (no onboarding redirect). */
export const OPEN_ROUTES: ReadonlySet<RouteName> = new Set(['masuk', 'daftar', 'lupa', 'bantuan']);
export const STAFF_ROLES = ['superadmin', 'coach'];

const safeDecode = (s: string) => {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
};

function parseQuery(q: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!q) return out;
  for (const part of q.split('&')) {
    if (!part) continue;
    const [k, v = ''] = part.split('=');
    out[safeDecode(k)] = safeDecode(v.replace(/\+/g, ' '));
  }
  return out;
}

export function parseHash(hash: string): Route {
  const [rawPath, rawQuery] = hash.replace(/^#/, '').split('?');
  const query = parseQuery(rawQuery);
  let p = rawPath;
  if (!p.startsWith('/')) p = '/' + p;
  if (p.length > 1) p = p.replace(/\/+$/, '');
  for (const [name, re, keys] of TABLE) {
    const m = re.exec(p);
    if (!m) continue;
    const params: Record<string, string> = {};
    keys.forEach((k, i) => {
      if (m[i + 1] !== undefined) params[k] = safeDecode(m[i + 1]);
    });
    return { name, params, path: p, query };
  }
  return { name: 'tiada', params: {}, path: p, query };
}

export type GuardState = {
  status: 'loading' | 'anon' | 'ready' | 'error';
  onboarded: boolean;
  roles: string[];
};

/** Where to redirect for this route, or null to render it. */
export function guard(route: Route, s: GuardState): string | null {
  if (s.status === 'loading' || s.status === 'error') return null;
  const open = OPEN_ROUTES.has(route.name);
  if (s.status === 'anon') {
    if (route.name === 'aktif') return '#/masuk?next=aktif';
    return open ? null : '#/masuk';
  }
  if (route.name === 'bantuan') return null;
  const staff = s.roles.some((r) => STAFF_ROLES.includes(r));
  // staff may use #/admin/* before (or without) onboarding; participant routes still require it
  if (!s.onboarded && !(staff && route.name === 'admin')) return open || route.name === 'onboarding' ? null : '#/onboarding';
  if (PUBLIC_ROUTES.has(route.name)) return route.query?.next === 'aktif' ? '#/aktif' : '#/';
  if (route.name === 'admin' && !staff) return '#/';
  return null;
}

export function navigate(to: string, replace = false) {
  if (location.hash === to) return;
  if (replace) location.replace(to);
  else location.hash = to;
}

export function useRoute(): Route {
  const [route, setRoute] = useState(() => parseHash(location.hash));
  useEffect(() => {
    const on = () => {
      setRoute(parseHash(location.hash));
      window.scrollTo(0, 0);
    };
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  return route;
}
