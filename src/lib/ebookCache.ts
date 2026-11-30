// Ebook file loader: IndexedDB cache (key `${id}:${updatedAt}`) in front of the Apps Script chunk API.
// Network path: ticket (from the Worker) -> ebook.meta -> ebook.chunk 0..n-1, each chunk decoded on its own
// (padded base64 per chunk, never concatenate b64 strings). An expired ticket is replaced once per call.
// Each downloaded chunk is saved as it arrives (`${key}#c${i}`), so leaving mid-download and coming back resumes;
// once the whole file is cached, the chunk entries are dropped.
import { ApiError } from './errors';
import { gas as realGas } from './gas';

export const EXPIRED_TICKET_MSG = 'Sesi ebook tamat. Sila buka semula ebook.';
const DB_NAME = 'hdm_ebooks';
const STORE = 'files';

export type GasFn = <T>(action: string, payload: Record<string, unknown>) => Promise<T>;
export type LoadProgress = { done: number; total: number; cached: boolean };
export type LoadDeps = {
  gas?: GasFn;
  /** IndexedDB factory; null disables the cache. Defaults to globalThis.indexedDB. */
  idb?: IDBFactory | null;
};

export const cacheKey = (id: string, updatedAt: string | null | undefined): string => `${id}:${updatedAt || '0'}`;

/** Cached keys of OTHER versions of this ebook (to delete). */
export function staleKeys(keys: readonly string[], id: string, updatedAt: string | null | undefined): string[] {
  const keep = cacheKey(id, updatedAt);
  return keys.filter((k) => k.startsWith(id + ':') && k !== keep);
}

export function isExpiredTicket(e: unknown): boolean {
  return e instanceof ApiError && e.message === EXPIRED_TICKET_MSG;
}

export function b64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

const INCOMPLETE = 'Ebook tidak lengkap. Sila cuba lagi.';

export function assembleChunks(parts: readonly Uint8Array[], bytes: number): ArrayBuffer {
  const total = parts.reduce((n, p) => n + p.length, 0);
  if (total !== bytes) throw new ApiError('ralat_pelayan', INCOMPLETE);
  const out = new Uint8Array(total);
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out.buffer;
}

// ---------- IndexedDB (promisified, every failure -> caller falls back to the network) ----------

type Store = {
  get(key: string): Promise<ArrayBuffer | null>;
  put(key: string, buf: ArrayBuffer): Promise<void>;
  keys(): Promise<string[]>;
  del(key: string): Promise<void>;
};

const req = <T>(r: IDBRequest<T>) =>
  new Promise<T>((resolve, reject) => {
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });

function openStore(idb: IDBFactory): Promise<Store> {
  return new Promise<Store>((resolve, reject) => {
    const open = idb.open(DB_NAME, 1);
    open.onupgradeneeded = () => {
      if (!open.result.objectStoreNames.contains(STORE)) open.result.createObjectStore(STORE);
    };
    open.onblocked = () => reject(new Error('idb blocked'));
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result;
      const tx = (mode: IDBTransactionMode) => db.transaction(STORE, mode).objectStore(STORE);
      resolve({
        get: async (k) => {
          const v = await req(tx('readonly').get(k));
          return v instanceof ArrayBuffer ? v : null;
        },
        put: async (k, buf) => {
          await req(tx('readwrite').put(buf, k));
        },
        keys: async () => (await req(tx('readonly').getAllKeys())).map(String),
        del: async (k) => {
          await req(tx('readwrite').delete(k));
        },
      });
    };
  });
}

async function dropStale(store: Store, id: string, updatedAt: string | null) {
  try {
    for (const k of staleKeys(await store.keys(), id, updatedAt)) await store.del(k);
  } catch {
    /* best effort */
  }
}

// ---------- network ----------

/**
 * Chunks fetched at once. Each Apps Script call takes several seconds, so a few in flight cut the wait about that
 * many times. Kept small: the Web App runs as the owner, and all readers share the owner's concurrent-execution quota.
 */
export const CHUNK_CONCURRENCY = 3;

/** Chunks already downloaded for one ebook version, so a reader who leaves mid-download resumes instead of restarting. */
type ChunkCache = {
  get(index: number): Promise<Uint8Array | null>;
  put(index: number, bytes: Uint8Array): Promise<void>;
};

export const chunkKey = (key: string, index: number): string => `${key}#c${index}`;

function chunkCacheFor(store: Store | null, key: string): ChunkCache | null {
  if (!store) return null;
  return {
    get: async (i) => {
      try {
        const v = await store.get(chunkKey(key, i));
        return v ? new Uint8Array(v) : null;
      } catch {
        return null;
      }
    },
    put: async (i, bytes) => {
      try {
        const own = bytes.byteOffset === 0 && bytes.byteLength === bytes.buffer.byteLength ? bytes : bytes.slice();
        await store.put(chunkKey(key, i), own.buffer as ArrayBuffer);
      } catch {
        /* quota: the download still finishes this session */
      }
    },
  };
}

async function download(
  gas: GasFn,
  getTicket: () => Promise<string>,
  onProgress?: (p: LoadProgress) => void,
  saved: ChunkCache | null = null,
) {
  let ticket = await getTicket();
  let refreshing: Promise<string> | null = null;
  const call = async <T>(action: string, extra: Record<string, unknown>): Promise<T> => {
    const used = ticket;
    try {
      return await gas<T>(action, { ticket: used, ...extra });
    } catch (e) {
      if (!isExpiredTicket(e)) throw e;
      // one fresh ticket shared by the calls in flight, one retry of this call
      if (ticket === used) {
        refreshing ??= getTicket().finally(() => { refreshing = null; });
        ticket = await refreshing;
      }
      return gas<T>(action, { ticket, ...extra });
    }
  };
  const meta = await call<{ chunks: number; bytes: number }>('ebook.meta', {});
  const total = Number(meta?.chunks);
  if (!Number.isInteger(total) || total <= 0) throw new ApiError('tiada_fail');
  onProgress?.({ done: 0, total, cached: false });
  const parts: Uint8Array[] = new Array<Uint8Array>(total);
  let next = 0;
  let done = 0;
  const worker = async () => {
    while (next < total) {
      const index = next++;
      let bytes = saved ? await saved.get(index) : null;
      if (!bytes) {
        const { b64 } = await call<{ b64: string }>('ebook.chunk', { index });
        bytes = b64ToBytes(b64);
        if (saved) await saved.put(index, bytes);
      }
      parts[index] = bytes;
      onProgress?.({ done: ++done, total, cached: false });
    }
  };
  await Promise.all(Array.from({ length: Math.min(CHUNK_CONCURRENCY, total) }, worker));
  return assembleChunks(parts, Number(meta.bytes));
}

const defaultIdb = (idb: IDBFactory | null | undefined) =>
  idb === undefined ? (typeof indexedDB === 'undefined' ? null : indexedDB) : idb;

/** Delete every cached version of this ebook (e.g. a cached file pdf.js cannot open). */
export async function forgetEbook(id: string, idb?: IDBFactory | null): Promise<void> {
  const f = defaultIdb(idb);
  if (!f) return;
  try {
    const store = await openStore(f);
    for (const k of await store.keys()) if (k.startsWith(id + ':')) await store.del(k);
  } catch {
    /* nothing cached / unavailable */
  }
}

/**
 * The ebook's PDF bytes: from IndexedDB when this version is cached, else downloaded (then cached, and older
 * versions of the same ebook deleted). `getTicket` is only called on a cache miss / expired ticket.
 */
export async function loadEbook(
  id: string,
  updatedAt: string | null,
  getTicket: () => Promise<string>,
  onProgress?: (p: LoadProgress) => void,
  deps: LoadDeps = {},
): Promise<ArrayBuffer> {
  const key = cacheKey(id, updatedAt);
  const idb = defaultIdb(deps.idb);
  let store: Store | null = null;
  if (idb) {
    try {
      store = await openStore(idb);
      const hit = await store.get(key);
      if (hit) {
        onProgress?.({ done: 1, total: 1, cached: true });
        void dropStale(store, id, updatedAt);
        return hit;
      }
    } catch {
      store = null; // private mode / blocked / corrupt: network only
    }
  }
  const buf = await download(deps.gas ?? (realGas as GasFn), getTicket, onProgress, chunkCacheFor(store, key));
  if (store) {
    try {
      await store.put(key, buf);
    } catch {
      /* quota: still readable this session */
    }
    await dropStale(store, id, updatedAt); // also removes this version's saved chunks (`${key}#c…`)
  }
  return buf;
}

// ---------- shared downloads (library "Muat turun" button and the reader join one download per version) ----------

type Flight = { promise: Promise<ArrayBuffer>; listeners: Set<(p: LoadProgress) => void>; last: LoadProgress | null };
const flights = new Map<string, Flight>();
let queue: Promise<unknown> = Promise.resolve();

/**
 * loadEbook, but a second caller for the same ebook version joins the download already running instead of starting
 * another. `queued` (library button) runs after other queued downloads, one ebook at a time, so a reader tapping
 * several books does not multiply the Apps Script load; the reader itself never waits in that queue.
 */
export function loadEbookShared(
  id: string,
  updatedAt: string | null,
  getTicket: () => Promise<string>,
  onProgress?: (p: LoadProgress) => void,
  opts: LoadDeps & { queued?: boolean } = {},
): Promise<ArrayBuffer> {
  const key = cacheKey(id, updatedAt);
  let f = flights.get(key);
  if (!f) {
    const fl: Flight = { promise: Promise.resolve(new ArrayBuffer(0)), listeners: new Set(), last: null };
    const emit = (p: LoadProgress) => {
      fl.last = p;
      for (const l of fl.listeners) l(p);
    };
    const run = () => loadEbook(id, updatedAt, getTicket, emit, opts);
    const started = opts.queued ? (queue = queue.catch(() => undefined).then(run)) as Promise<ArrayBuffer> : run();
    fl.promise = started.finally(() => {
      if (flights.get(key) === fl) flights.delete(key);
    });
    flights.set(key, fl);
    f = fl;
  }
  const flight = f;
  if (onProgress) {
    flight.listeners.add(onProgress);
    if (flight.last) onProgress(flight.last);
  }
  return flight.promise.finally(() => {
    if (onProgress) flight.listeners.delete(onProgress);
  });
}

/** Follow a download that is already running (e.g. after leaving and reopening the library). Returns the promise or null. */
export function watchEbook(
  id: string,
  updatedAt: string | null,
  onProgress: (p: LoadProgress) => void,
): { promise: Promise<ArrayBuffer>; stop: () => void } | null {
  const flight = flights.get(cacheKey(id, updatedAt));
  if (!flight) return null;
  flight.listeners.add(onProgress);
  if (flight.last) onProgress(flight.last);
  return { promise: flight.promise, stop: () => flight.listeners.delete(onProgress) };
}

export type SavedState = 'full' | 'partial' | 'none';

/** Whether this version is fully cached on the device, partly downloaded (resumable), or not at all. */
export async function savedState(id: string, updatedAt: string | null, idb?: IDBFactory | null): Promise<SavedState> {
  const f = defaultIdb(idb);
  if (!f) return 'none';
  try {
    const store = await openStore(f);
    const key = cacheKey(id, updatedAt);
    const keys = await store.keys();
    if (keys.includes(key)) return 'full';
    return keys.some((k) => k.startsWith(key + '#c')) ? 'partial' : 'none';
  } catch {
    return 'none';
  }
}
