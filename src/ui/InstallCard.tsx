// "Pasang app di telefon": one-tap install where Chrome allows it, otherwise step-by-step for Android / iPhone.
// Also warns when the page is open inside WhatsApp/Facebook/etc., whose browsers often forget the login.
import { useEffect, useState } from 'preact/hooks';
import { Button } from './Button';
import {
  canPromptInstall, IN_APP_NAME, inAppBrowser, INSTALL_STEPS, isStandalone, onInstallChange, platformOf, promptInstall,
} from '../lib/install';

const HIDE_KEY = 'hdm_install_hide';

function readHidden(): boolean {
  try { return localStorage.getItem(HIDE_KEY) === '1'; } catch { return false; }
}

/** In-app browser warning only (for the login page). Renders nothing in a normal browser. */
export function InAppWarning() {
  const app = inAppBrowser(navigator.userAgent);
  if (!app) return null;
  const ios = platformOf(navigator.userAgent) === 'iphone';
  return (
    <div class="callout yellow" role="status" style="margin-bottom:12px">
      <i class="ph-fill ph-warning" aria-hidden="true" />
      <span>
        Anda membuka laman ini dalam {IN_APP_NAME[app]}. Di sini anda mungkin terlog keluar sendiri.
        Tekan menu ({ios ? 'ikon Safari atau ⋯' : '⋮'}) dan pilih <b>Buka dalam {ios ? 'Safari' : 'Chrome'}</b>.
      </span>
    </div>
  );
}

/**
 * dismissible: Home shows it until the user hides it; Bantuan always shows it.
 * Hidden entirely when already running as the installed app.
 */
export function InstallCard({ dismissible = false }: { dismissible?: boolean }) {
  const ua = navigator.userAgent;
  const [os, setOs] = useState<'android' | 'iphone'>(() => (platformOf(ua) === 'iphone' ? 'iphone' : 'android'));
  const [canPrompt, setCanPrompt] = useState(canPromptInstall());
  const [hidden, setHidden] = useState(() => dismissible && readHidden());
  const [done, setDone] = useState(false);
  useEffect(() => onInstallChange(() => setCanPrompt(canPromptInstall())), []);

  if (isStandalone() || hidden) return null;
  const app = inAppBrowser(ua);

  const hide = () => {
    try { localStorage.setItem(HIDE_KEY, '1'); } catch { /* private mode */ }
    setHidden(true);
  };

  return (
    <section class="card" style="margin-top:12px;border-left:5px solid var(--blue)">
      <div class="row" style="align-items:flex-start">
        <span class="ic blue"><i class="ph-bold ph-device-mobile" aria-hidden="true" /></span>
        <div style="flex:1">
          <h3 style="font-size:16px">Pasang app di telefon</h3>
          <p class="small muted">Buka HDM BOOSTER terus dari ikon di skrin telefon, dan kekal log masuk.</p>
        </div>
        {dismissible ? (
          <button type="button" class="btn ghost sm" aria-label="Tutup panduan pasang app" onClick={hide} style="padding:4px 8px">
            <i class="ph-bold ph-x" aria-hidden="true" />
          </button>
        ) : null}
      </div>
      {app ? <div style="margin-top:12px"><InAppWarning /></div> : null}
      {done ? (
        <p class="small" style="margin-top:12px;font-weight:700;color:var(--green, #16a34a)">Siap! Cari ikon HDM BOOSTER di skrin telefon anda.</p>
      ) : canPrompt && !app ? (
        <Button block sm icon="ph-bold ph-download-simple" style="margin-top:12px"
          onClick={async () => { if (await promptInstall()) setDone(true); }}>
          Pasang sekarang
        </Button>
      ) : (
        <>
          <div class="seg" role="tablist" aria-label="Jenis telefon" style="margin-top:12px">
            {(['android', 'iphone'] as const).map((k) => (
              <button key={k} type="button" role="tab" aria-selected={os === k} class={os === k ? 'on' : undefined} onClick={() => setOs(k)}>
                {k === 'android' ? 'Android' : 'iPhone'}
              </button>
            ))}
          </div>
          <ol class="small" style="margin:12px 0 0 20px;line-height:1.7;font-weight:600;list-style:decimal">
            {INSTALL_STEPS[os].map((t) => <li key={t}>{t}</li>)}
          </ol>
        </>
      )}
    </section>
  );
}
