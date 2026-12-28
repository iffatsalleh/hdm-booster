import { InstallCard } from '../ui/InstallCard';
import { useEffect, useState } from 'preact/hooks';
import { Layout } from '../ui/Layout';
import { Card, HealthNote } from '../ui/Card';
import { Button } from '../ui/Button';
import { LockBadge } from '../ui/LockBadge';
import { setting, useSession, type Batch } from '../state/session';
import { countdownParts, ebookStats, firstName, heroMode, packageLabel, phaseFill, phaseIndex } from '../lib/home';
import { formatDMY, todayMYT } from '../lib/dates';
import { fillTemplate, waLink } from '../lib/wa';
import { DEFAULT_SUPPORT_WA } from '../lib/config';
import { api } from '../lib/api';
import { weightSeries, type DailyLog } from '../lib/rekod';
import { WeightChart } from '../ui/WeightChart';
import { CERT_OPEN_DEFAULT, certOpenDate } from './Sijil';
import { AnnouncementCards } from '../ui/AnnouncementCards';
import { myPhoto } from '../lib/photo';
import { autoTdeeInput, calcTdee, latestMeasures } from '../lib/tdee';
import { mytYear } from '../lib/onboarding';
import type { ComponentChildren } from 'preact';

const PHASE_LABEL: Record<string, string> = { rejab: 'Rejab', syaaban: 'Syaaban', ramadan: 'Ramadan' };
const pad = (n: number) => String(n).padStart(2, '0');

function useNow(ms = 1000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(t);
  }, [ms]);
  return now;
}

function Countdown({ c }: { c: ReturnType<typeof countdownParts> }) {
  const cells: [string, string, boolean][] = [
    [String(c.days), 'Hari', false],
    [pad(c.hours), 'Jam', false],
    [pad(c.minutes), 'Minit', false],
    [pad(c.seconds), 'Saat', true],
  ];
  return (
    <>
      <p class="small" aria-hidden="true">Program bermula dalam</p>
      <span class="sr-only">{`Program bermula dalam ${c.days} hari`}</span>
      <div style="display:grid;grid-template-columns:repeat(4,1fr);gap:8px;margin-top:10px" aria-hidden="true">
        {cells.map(([v, l, y]) => (
          <div key={l} class="glass" style="text-align:center;padding:10px 4px">
            <div class="num" style={`font-size:28px${y ? ';color:var(--yellow)' : ''}`}>{v}</div>
            <div class="tiny" style="color:var(--on-navy-m)">{l}</div>
          </div>
        ))}
      </div>
    </>
  );
}

/** Before vs now: the member's first and latest progress photos, side by side. */
function PhotoCompare({ dates }: { dates: string[] }) {
  const first = dates[0] ?? null;
  const last = dates.length > 1 ? dates[dates.length - 1] : null;
  const [urls, setUrls] = useState<Record<string, string>>({});
  useEffect(() => {
    let live = true;
    for (const dt of [first, last]) {
      if (dt) myPhoto(dt).then((u) => live && setUrls((o) => ({ ...o, [dt]: u }))).catch(() => undefined);
    }
    return () => { live = false; };
  }, [first, last]);
  const slot = (label: string, dt: string | null, empty: string) => (
    <figure style="margin:0;min-width:0">
      <div style="aspect-ratio:3/4;border-radius:12px;overflow:hidden;background:var(--page);display:grid;place-items:center">
        {dt && urls[dt] ? <img src={urls[dt]} alt={`${label} ${formatDMY(dt)}`} style="width:100%;height:100%;object-fit:cover" />
          : <p class="tiny muted" style="text-align:center;padding:8px">{dt ? 'Memuatkan…' : empty}</p>}
      </div>
      <figcaption class="tiny" style="margin-top:6px;text-align:center"><b>{label}</b>{dt ? <span class="muted"> · {formatDMY(dt)}</span> : null}</figcaption>
    </figure>
  );
  return (
    <section class="card" style="margin-top:12px" aria-labelledby="pc-title">
      <div class="row" style="justify-content:space-between;align-items:flex-start;gap:10px">
        <div>
          <h2 id="pc-title" style="font-size:16px">Sebelum &amp; terkini</h2>
          <p class="tiny muted">Lihat perubahan badan anda</p>
        </div>
        <a class="btn sm outline" href="#/rekod"><i class="ph-bold ph-camera" aria-hidden="true" /> Gambar</a>
      </div>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-top:10px">
        {slot('Sebelum', first, 'Upload gambar pertama anda di Rekod')}
        {slot('Terkini', last, first ? 'Upload gambar baharu di Rekod untuk bandingkan' : 'Gambar terkini akan muncul di sini')}
      </div>
    </section>
  );
}

const kcal = (n: number) => Math.round(n).toLocaleString('en-MY');

/** "Keperluan TDEE anda hari ini" line in the hero, from the latest Rekod weight (or the onboarding weight). */
function TdeeToday({ logs }: { logs: DailyLog[] | null }) {
  const s = useSession();
  if (!s.entitlements.has('tdee') || !logs) return null;
  const latest = latestMeasures(logs);
  const { input, weightFrom } = autoTdeeInput(s.profile, latest, mytYear());
  if (!input) {
    return (
      <p class="small" style="margin:6px 0 4px">
        Lengkapkan <a href="#/onboarding" style="color:var(--yellow)">data permulaan</a> untuk kira keperluan kalori harian anda.
      </p>
    );
  }
  const r = calcTdee(input);
  return (
    <a href="#/tdee" class="glass" style="display:block;padding:12px;margin:10px 0 4px;color:#fff;font-weight:400">
      <p class="small">Sasaran kalori anda hari ini</p>
      <p style="margin-top:2px"><span class="num" style="font-size:28px;color:var(--yellow)">{kcal(r.deficits[1].kcal)}</span> <b>kcal</b></p>
      <div style="display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:6px;margin-top:8px" role="list" aria-label="Sasaran harian">
        {([['Karbo', r.macros.carbG, 'g'], ['Protein', r.macros.proteinG, 'g'], ['Lemak', r.macros.fatG, 'g'],
          ['Air', r.waterL, 'L'], ['Fiber', r.fiberG, 'g']] as [string, number, string][]).map(([k, v, u]) => (
          <div key={k} role="listitem" style="background:rgba(255,255,255,.08);border-radius:10px;padding:6px 4px;text-align:center;min-width:0">
            <span class="tiny" style="display:block;color:var(--on-navy-m)">{k}</span>
            <b class="num" style="font-size:15px;color:#fff">{v}</b><span class="tiny" style="color:var(--on-navy-m)"> {u}</span>
          </div>
        ))}
      </div>
      <p class="tiny" style="margin-top:2px;color:var(--on-navy-m)">
        Dikira ikut berat {input.weightKg} kg{weightFrom === 'rekod' && latest.weightDate ? ` (${formatDMY(latest.weightDate)})` : ' (berat permulaan)'} ·
        Butiran <i class="ph-bold ph-caret-right" aria-hidden="true" />
      </p>
    </a>
  );
}

/** Weight chart data from GET /api/rekod (logs + program start weight). Quiet on failure: the card says why. */
function useWeights() {
  const [d, setD] = useState<{ logs: DailyLog[]; start: number | null; startDate: string | null; photos: string[] } | null>(null);
  useEffect(() => {
    let live = true;
    api<{ logs: DailyLog[]; start_weight_kg: number | null; start_date?: string | null; photo_dates?: string[] }>('GET', '/api/rekod')
      .then((r) => live && setD({ logs: r.logs ?? [], start: r.start_weight_kg != null ? Number(r.start_weight_kg) : null,
        startDate: r.start_date ?? null,
        photos: r.photo_dates ?? [] }))
      .catch(() => live && setD({ logs: [], start: null, startDate: null, photos: [] }));
    return () => { live = false; };
  }, []);
  return d;
}

function Hero({ batch, name, children }: { batch: Batch | null; name: string; children?: ComponentChildren }) {
  // one 1 s clock drives the countdown, the switch to "Minggu X / Y" and the phase bars
  const now = useNow(1000);
  const today = todayMYT(new Date(now));
  const m = heroMode(batch, now);
  const pi = batch ? phaseIndex(batch.phases ?? [], today) : -1;
  return (
    <section class="hero">
      <i class="ph-fill ph-moon-stars moon" aria-hidden="true" />
      {batch ? <span class="pill-t"><i class="ph-fill ph-moon-stars" aria-hidden="true" /> {batch.name}</span> : null}
      <h1 style="font-size:24px;margin:14px 0 4px">Hai{name ? `, ${name}` : ''}</h1>
      {children}
      {m.mode === 'none' ? (
        <p class="small">Maklumat batch akan dipaparkan di sini apabila tersedia.</p>
      ) : m.mode === 'countdown' ? (
        <Countdown c={m.c} />
      ) : (
        <div class="glass" style="padding:12px;text-align:center;margin-top:10px">
          <span class="num" style="font-size:28px;color:var(--yellow)">Minggu {m.week} / {m.total}</span>
        </div>
      )}
      {batch?.phases?.length ? (
        <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:6px;margin-top:16px">
          {batch.phases.map((p, i) => {
            const f = phaseFill(p, today);
            return (
              <div key={p.key}>
                <div style="height:6px;border-radius:999px;background:rgba(255,255,255,.14);overflow:hidden"
                  role="progressbar" aria-label={PHASE_LABEL[p.key] ?? p.key} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(f * 100)}>
                  <div style={`height:100%;width:${(f * 100).toFixed(1)}%;border-radius:999px;background:var(--blue);transition:width .6s`} />
                </div>
                <div class="months" style={`margin-top:6px${i <= pi ? '' : ';color:var(--on-navy-m)'}`}>{PHASE_LABEL[p.key] ?? p.key}</div>
              </div>
            );
          })}
        </div>
      ) : null}
      {batch ? <p class="tiny" style="margin-top:8px">{formatDMY(batch.program_start)} – {formatDMY(batch.program_end)}</p> : null}
    </section>
  );
}

export function Home() {
  const s = useSession();
  const ent = s.entitlements;
  const pkg = packageLabel(ent, s.catalog?.packages ?? []);
  const eb = ebookStats(s.catalog?.ebooks ?? [], ent);
  const wa = setting(s, 'support_wa', DEFAULT_SUPPORT_WA);
  const upgradeText = fillTemplate(
    setting(s, 'wa_upgrade_text', 'Salam, saya ingin naik taraf ke Pakej Complete HDM BOOSTER. Emel pendaftaran: {emel}'),
    { emel: s.profile?.email ?? '' },
  );
  const hasTdee = ent.has('tdee');
  const w = useWeights();
  const start = w?.start ?? (Number(s.profile?.start_weight_kg) || null);

  return (
    <Layout route="home">
      {s.user?.uid ? <AnnouncementCards uid={s.user.uid} /> : null}
      <Hero batch={s.batch} name={firstName(s.profile?.full_name)}>
        <TdeeToday logs={w ? w.logs : null} />
      </Hero>
      <div style="height:12px" />
      {w ? <WeightChart points={weightSeries(w.logs, start, w.startDate)} startKg={start} /> : <section class="card"><p class="small muted">Memuatkan graf berat…</p></section>}
      {w ? <PhotoCompare dates={w.photos} /> : null}
      <InstallCard dismissible />

      <div class="section-title">
        <h2>Pakej anda</h2>
        <span class={`badge ${pkg.id === 'tiada' ? 'grey' : 'blue'}`}><i class="ph-bold ph-seal-check" aria-hidden="true" /> {pkg.label}</span>
      </div>

      <div class="grid2">
        <Card href="#/ebook">
          <span class="ic blue"><i class="ph-bold ph-book-open-text" aria-hidden="true" /></span>
          <h3 style="font-size:16px;margin-top:10px">Baca Ebook</h3>
          <p class="small muted">{eb.open} daripada {eb.total} dibuka</p>
        </Card>
        <Card href="#/tdee">
          <span class="ic orange"><i class="ph-bold ph-calculator" aria-hidden="true" /></span>
          <h3 style="font-size:16px;margin-top:10px">Kalkulator TDEE</h3>
          {hasTdee ? <p class="small muted">Kira kalori harian</p> : <div style="margin-top:4px"><LockBadge text="Terkunci" /></div>}
        </Card>
        <Card href="#/group">
          <span class="ic green"><i class="ph-bold ph-whatsapp-logo" aria-hidden="true" /></span>
          <h3 style="font-size:16px;margin-top:10px">Group Support</h3>
          <p class="small muted">Group WhatsApp bersama coach</p>
        </Card>
        <Card href="#/bantuan">
          <span class="ic slate"><i class="ph-bold ph-lifebuoy" aria-hidden="true" /></span>
          <h3 style="font-size:16px;margin-top:10px">Bantuan</h3>
          <p class="small muted">Soalan lazim &amp; WhatsApp</p>
        </Card>
        <Card href="#/sijil">
          <span class="ic orange"><i class="ph-bold ph-certificate" aria-hidden="true" /></span>
          <h3 style="font-size:16px;margin-top:10px">Sijil</h3>
          <p class="small muted">{todayMYT() >= certOpenDate(setting(s, 'sijil_buka', CERT_OPEN_DEFAULT))
            ? 'Lihat & muat turun sijil anda'
            : `Dibuka ${formatDMY(certOpenDate(setting(s, 'sijil_buka', CERT_OPEN_DEFAULT)))}`}</p>
        </Card>
      </div>

      {eb.locked > 0 ? (
        <Card style="margin-top:12px;border-left:5px solid var(--yellow)">
          <div class="row">
            <span class="ic navy"><i class="ph-fill ph-lock-key" aria-hidden="true" /></span>
            <div style="flex:1">
              <h3 style="font-size:16px"><span class="stabilo">{eb.locked} ebook lagi</span> menanti anda</h3>
              <p class="small muted">Tersedia dalam Pakej Complete</p>
            </div>
          </div>
          <Button href={waLink(wa, upgradeText)} external variant="green-o" block sm icon="ph-bold ph-whatsapp-logo" style="margin-top:12px">
            Naik taraf
          </Button>
        </Card>
      ) : null}

      <Card href="#/rekod" style="margin-top:12px;display:block">
        <div class="row">
          <span class="ic slate"><i class="ph-bold ph-calendar-check" aria-hidden="true" /></span>
          <div>
            <h3 style="font-size:15px">Rekod harian</h3>
            <p class="small muted">Isi berat, protein, air dan lain-lain hari ini. Lihat kedudukan anda di Ranking.</p>
          </div>
        </div>
      </Card>

      <HealthNote />
    </Layout>
  );
}
