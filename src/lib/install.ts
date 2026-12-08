// Install-to-phone helpers. Pure detection (unit-tested) plus Chrome's beforeinstallprompt capture, which must be
// registered at startup because the event fires once, early.

export type Platform = 'android' | 'iphone' | 'other';
/** Known in-app browsers (WhatsApp, Facebook, Instagram, TikTok, Telegram, Line…): their storage is often wiped, so logins do not last. */
export type InApp = 'whatsapp' | 'facebook' | 'instagram' | 'tiktok' | 'telegram' | 'line' | 'lain' | null;

export function platformOf(ua: string): Platform {
  if (/iPhone|iPad|iPod/i.test(ua)) return 'iphone';
  if (/Android/i.test(ua)) return 'android';
  return 'other';
}

export function inAppBrowser(ua: string): InApp {
  if (/WhatsApp/i.test(ua)) return 'whatsapp';
  if (/Instagram/i.test(ua)) return 'instagram';
  if (/FBAN|FBAV|FB_IAB|FBIOS|FB4A|MessengerForiOS/i.test(ua)) return 'facebook';
  if (/musical_ly|BytedanceWebview|TikTok/i.test(ua)) return 'tiktok';
  if (/Telegram/i.test(ua)) return 'telegram';
  if (/\bLine\//i.test(ua)) return 'line';
  // Android WebView marks itself with "; wv)"
  if (/Android/i.test(ua) && /; wv\)/.test(ua)) return 'lain';
  return null;
}

export const IN_APP_NAME: Record<Exclude<InApp, null>, string> = {
  whatsapp: 'WhatsApp', facebook: 'Facebook', instagram: 'Instagram', tiktok: 'TikTok', telegram: 'Telegram', line: 'Line', lain: 'aplikasi lain',
};

/** True when running as an installed app (home-screen icon). */
export function isStandalone(): boolean {
  try {
    if (window.matchMedia?.('(display-mode: standalone)').matches) return true;
    if (window.matchMedia?.('(display-mode: fullscreen)').matches) return true;
  } catch { /* old browsers */ }
  return (navigator as Navigator & { standalone?: boolean }).standalone === true;
}

type PromptEvent = Event & { prompt(): Promise<void>; userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }> };
let deferred: PromptEvent | null = null;
const subs = new Set<() => void>();

/** Call once at startup: keeps Chrome's install prompt for the "Pasang" button. */
export function captureInstallPrompt() {
  if (typeof window === 'undefined') return;
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferred = e as PromptEvent;
    subs.forEach((f) => f());
  });
  window.addEventListener('appinstalled', () => {
    deferred = null;
    subs.forEach((f) => f());
  });
}

export function canPromptInstall(): boolean {
  return !!deferred;
}

export function onInstallChange(f: () => void): () => void {
  subs.add(f);
  return () => subs.delete(f);
}

/** Shows Chrome's own install dialog. Resolves true when the user accepted. */
export async function promptInstall(): Promise<boolean> {
  const e = deferred;
  if (!e) return false;
  deferred = null;
  subs.forEach((f) => f());
  await e.prompt();
  return (await e.userChoice).outcome === 'accepted';
}

export const INSTALL_STEPS: Record<'android' | 'iphone', string[]> = {
  android: [
    'Buka laman ini dalam Google Chrome (bukan dalam WhatsApp atau Facebook).',
    'Tekan menu tiga titik ⋮ di penjuru kanan atas.',
    'Pilih Pasang aplikasi atau Tambah ke skrin utama, kemudian Pasang / Tambah.',
    'Buka HDM BOOSTER dari ikon di skrin telefon. Log masuk sekali, dan anda akan kekal log masuk.',
  ],
  iphone: [
    'Buka laman ini dalam Safari (bukan dalam WhatsApp atau Facebook).',
    'Tekan butang Kongsi (petak dengan anak panah ke atas) di bawah skrin.',
    'Skrol ke bawah, pilih Tambah ke Skrin Utama, kemudian Tambah.',
    'Buka HDM BOOSTER dari ikon di skrin telefon dan log masuk sekali lagi di situ. Selepas itu anda akan kekal log masuk.',
  ],
};
