// Akaun (mockup akaun.html): name, read-only email/phone, packages & codes, redeem, password, PDPA, logout.
import { useRef, useState } from 'preact/hooks';
import { api } from '../../lib/api';
import { bm } from '../../lib/errors';
import { DEFAULT_SUPPORT_WA } from '../../lib/config';
import { packageLabel } from '../../lib/home';
import { compressAvatar, toDataUrl, type Crop } from '../../lib/photo';
import { AvatarCropper } from '../../ui/AvatarCropper';
import { Avatar } from '../../ui/Avatar';
import { passwordChangeError, pdpaDeleteText, validatePasswordChange, type PwErrors } from '../../lib/account';
import { waLink } from '../../lib/wa';
import { changePassword, refresh, setting, signOut, useSession } from '../../state/session';
import { Layout } from '../../ui/Layout';
import { Button } from '../../ui/Button';
import { Callout, Card, HealthNote } from '../../ui/Card';
import { Field } from '../../ui/Field';
import { CodeRedeem } from '../../ui/CodeRedeem';
import { toast } from '../../ui/Toast';
import { dmy, useAccess } from './Codes';

const RO = 'background:#f8fafc;color:var(--muted)';

function NameEditor({ name, onDone }: { name: string; onDone: () => void }) {
  const [v, setV] = useState(name);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const save = async (e: Event) => {
    e.preventDefault();
    const n = v.trim().replace(/\s+/g, ' ');
    if (!n || n.length > 100) {
      setErr('Sila masukkan nama penuh (maksimum 100 aksara).');
      return;
    }
    setBusy(true);
    try {
      await api('PUT', '/api/me/name', { full_name: n });
      await refresh();
      toast('Nama dikemas kini.', 'green');
      onDone();
    } catch (x) {
      setErr(bm(x));
      setBusy(false);
    }
  };
  return (
    <form onSubmit={save} noValidate>
      <Field id="nama" label="Nama penuh" autocomplete="name" value={v} onInput={(x) => { setV(x); setErr(null); }} error={err} />
      <div class="grid2" style="margin-top:10px">
        <Button variant="outline" sm onClick={onDone}>Batal</Button>
        <Button type="submit" sm loading={busy}>Simpan</Button>
      </div>
    </form>
  );
}

/** Profile photo: pick (camera or gallery), auto crop + compress, upload; change or remove later. */
function ProfilePhoto({ name, avatarKey }: { name: string | null | undefined; avatarKey: string | null }) {
  const [busy, setBusy] = useState<'up' | 'del' | null>(null);
  const [local, setLocal] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const has = !!(local || avatarKey);

  const [picked, setPicked] = useState<File | null>(null);

  const pick = (e: Event) => {
    const el = e.currentTarget as HTMLInputElement;
    const f = el.files?.[0];
    el.value = '';
    if (!f) return;
    if (!/^image\//.test(f.type || 'image/')) {
      setErr('Fail ini bukan gambar.');
      return;
    }
    setErr(null);
    setPicked(f); // the crop screen opens; upload happens after "Guna gambar"
  };

  const upload = async (f: File, crop: Crop) => {
    setPicked(null);
    setErr(null);
    setBusy('up');
    try {
      const b64 = await compressAvatar(f, crop);
      setLocal(toDataUrl(b64));
      await api('PUT', '/api/me/avatar', { jpeg_b64: b64 });
      await refresh();
      toast('Gambar profil disimpan.', 'green');
    } catch (x) {
      setLocal(null);
      setErr(x instanceof Error && /gambar/i.test(x.message) ? x.message : bm(x));
    } finally {
      setBusy(null);
    }
  };

  const remove = async () => {
    if (!window.confirm('Buang gambar profil?')) return;
    setErr(null);
    setBusy('del');
    try {
      await api('DELETE', '/api/me/avatar');
      setLocal(null);
      await refresh();
      toast('Gambar profil dibuang.', 'green');
    } catch (x) {
      setErr(bm(x));
    } finally {
      setBusy(null);
    }
  };

  return (
    <div style="display:flex;flex-direction:column;align-items:center;gap:8px;margin-bottom:12px">
      <button type="button" onClick={() => input.current?.click()} disabled={!!busy}
        aria-label={has ? 'Tukar gambar profil' : 'Muat naik gambar profil'}
        style="position:relative;background:none;border:0;padding:0;cursor:pointer;border-radius:50%">
        <Avatar name={name} avatarKey={avatarKey} src={local} size={88} />
        <span aria-hidden="true" style="position:absolute;right:0;bottom:0;width:30px;height:30px;border-radius:50%;background:var(--blue);color:#fff;display:grid;place-items:center;border:2px solid #fff">
          <i class={busy === 'up' ? 'ph-bold ph-spinner spin' : 'ph-fill ph-camera'} style="font-size:15px" />
        </span>
      </button>
      <input ref={input} type="file" accept="image/*" onChange={pick} style="display:none" />
      {picked ? <AvatarCropper file={picked} onCancel={() => setPicked(null)} onDone={(c) => void upload(picked, c)} /> : null}
      <div class="row" style="gap:8px;justify-content:center">
        <Button sm variant="outline" icon="ph-bold ph-image" onClick={() => input.current?.click()} disabled={!!busy}>
          {has ? 'Tukar gambar' : 'Muat naik gambar'}
        </Button>
        {has ? (
          <Button sm variant="outline" icon="ph-bold ph-trash" onClick={remove} loading={busy === 'del'} disabled={!!busy}>Buang</Button>
        ) : null}
      </div>
      {err ? <p class="tiny" style="color:var(--red-d);text-align:center">{err}</p> : null}
      <p class="tiny muted" style="text-align:center">Gambar ini dipaparkan di Ranking jika anda masuk Top 10.</p>
    </div>
  );
}

function PasswordForm({ onDone }: { onDone: () => void }) {
  const [cur, setCur] = useState('');
  const [next, setNext] = useState('');
  const [conf, setConf] = useState('');
  const [errs, setErrs] = useState<PwErrors>({});
  const [formErr, setFormErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const submit = async (e: Event) => {
    e.preventDefault();
    if (busy) return;
    const v = validatePasswordChange(cur, next, conf);
    setErrs(v);
    setFormErr(null);
    if (Object.keys(v).length) return;
    setBusy(true);
    try {
      await changePassword(cur, next);
      toast('Kata laluan telah ditukar.', 'green');
      onDone();
    } catch (x) {
      const m = passwordChangeError(x);
      if (m?.field) setErrs({ [m.field]: m.message });
      else setFormErr(m?.message ?? bm(x));
      setBusy(false);
    }
  };
  return (
    <form onSubmit={submit} noValidate style="padding:8px 0 14px">
      <Field id="pw-cur" label="Kata laluan semasa" type="password" autocomplete="current-password" value={cur} onInput={setCur} error={errs.current} />
      <Field id="pw-new" label="Kata laluan baharu" type="password" autocomplete="new-password" value={next} onInput={setNext}
        error={errs.next} hint="Sekurang-kurangnya 8 aksara" />
      <Field id="pw-conf" label="Taip semula kata laluan baharu" type="password" autocomplete="new-password" value={conf} onInput={setConf} error={errs.confirm} />
      {formErr ? <Callout tone="red" icon="ph-fill ph-warning-circle" style="margin-top:12px">{formErr}</Callout> : null}
      <p class="small" style="margin-top:10px"><a href="#/lupa">Lupa kata laluan semasa?</a></p>
      <div class="grid2" style="margin-top:12px">
        <Button variant="outline" sm onClick={onDone}>Batal</Button>
        <Button type="submit" sm loading={busy}>Tukar</Button>
      </div>
    </form>
  );
}

export function Account() {
  const s = useSession();
  const { data, err, reload } = useAccess();
  const [editName, setEditName] = useState(false);
  const [pw, setPw] = useState(false);
  const [out, setOut] = useState(false);
  const p = s.profile;
  const pkg = packageLabel(s.entitlements, s.catalog?.packages ?? []);
  const items = (s.catalog?.items ?? []).filter((i) => s.entitlements.has(i.key)).sort((a, b) => a.sort - b.sort);
  const wa = setting(s, 'support_wa', DEFAULT_SUPPORT_WA);

  return (
    <Layout route="akaun">
      <Card>
        {editName ? (
          <NameEditor name={p?.full_name ?? ''} onDone={() => setEditName(false)} />
        ) : (
          <>
          <ProfilePhoto name={p?.full_name} avatarKey={(p?.avatar_key as string | null | undefined) ?? null} />
          <div class="row" style="justify-content:center;text-align:center">
            <div style="min-width:0">
              <h2 style="font-size:20px;overflow-wrap:anywhere">
                {p?.full_name ?? '-'}{' '}
                <button type="button" onClick={() => setEditName(true)} aria-label="Ubah nama"
                  style="background:none;border:0;padding:4px;cursor:pointer;vertical-align:middle">
                  <i class="ph ph-pencil-simple" style="color:var(--blue);font-size:18px" aria-hidden="true" />
                </button>
              </h2>
            </div>
          </div>
          </>
        )}
        <div class="field"><label for="ak-e">Emel</label><input id="ak-e" class="input" value={p?.email ?? ''} readOnly style={RO} /></div>
        <div class="field"><label for="ak-p">No. telefon</label><input id="ak-p" class="input" value={p?.phone ?? ''} readOnly style={RO} /></div>
        <p class="tiny subtle" style="margin-top:8px">Hubungi admin untuk tukar emel/telefon</p>
      </Card>

      <Card style="margin-top:12px">
        <div class="row" style="justify-content:space-between">
          <div>
            <p class="small muted">Berat semasa mendaftar</p>
            <p><b class="num" style="font-size:20px">{p?.start_weight_kg ? Number(p.start_weight_kg) : '-'}</b> <span class="small muted">kg</span></p>
          </div>
          <Button href="#/onboarding?from=akaun" variant="outline" sm icon="ph-bold ph-pencil-simple">Edit</Button>
        </div>
        <p class="tiny subtle" style="margin-top:8px">Graf, Ranking dan Sijil dikira dari berat pertama anda di Rekod sejak program bermula. Berat ini hanya digunakan jika belum ada rekod.</p>
      </Card>

      <div class="section-title"><h2>Pakej &amp; akses</h2></div>
      <Card>
        <span class={`badge ${pkg.id === 'tiada' ? 'grey' : 'blue'}`}><i class="ph-bold ph-seal-check" aria-hidden="true" /> {pkg.label}</span>
        {err ? (
          <p class="small muted" style="margin-top:8px">{err} <a href="#/akaun" onClick={(e) => { e.preventDefault(); reload(); }}>Cuba lagi</a></p>
        ) : !data ? (
          <p class="small muted" style="margin-top:8px"><i class="ph-bold ph-spinner spin" aria-hidden="true" /> Memuatkan…</p>
        ) : (
          <>
            {data.purchases.map((x) => (
              <p key={x.id} class="small muted" style="margin-top:8px">
                {[x.package_name, x.order_ref, dmy(x.paid_at), x.amount_rm != null ? `RM${Number(x.amount_rm)}` : ''].filter(Boolean).join(' · ')}
              </p>
            ))}
            {data.codes.map((c) => (
              <p key={c.id} class="small muted" style="margin-top:8px">
                Kod {c.code}{c.package_name ? ` · ${c.package_name}` : ''}{c.redeemed_at ? ` · ${dmy(c.redeemed_at)}` : ''}
              </p>
            ))}
            {!data.purchases.length && !data.codes.length ? (
              <p class="small muted" style="margin-top:8px">Tiada rekod pembelian atau kod pada akaun ini.</p>
            ) : null}
          </>
        )}
        {items.length ? (
          <div style="display:flex;flex-wrap:wrap;gap:8px;margin-top:12px" aria-label="Akses anda">
            {items.map((i) => <span key={i.key} class="chip">{i.name}</span>)}
          </div>
        ) : null}
      </Card>

      <Card>
        <CodeRedeem id="ak-kod" onRedeemed={reload} />
        <p class="tiny subtle" style="margin-top:8px"><a href="#/akaun/kod">Lihat kod yang telah ditebus</a></p>
      </Card>

      <Card style="padding-top:4px;padding-bottom:4px;margin-top:12px">
        <a class="listrow" href="#/akaun" aria-expanded={pw} onClick={(e) => { e.preventDefault(); setPw(!pw); }}>
          <i class="ph-bold ph-lock-key" aria-hidden="true" /> Tukar kata laluan <i class={`ph ${pw ? 'ph-caret-down' : 'ph-caret-right'}`} aria-hidden="true" />
        </a>
        {pw ? <PasswordForm onDone={() => setPw(false)} /> : null}
        <a class="listrow" href="#/bantuan"><i class="ph-bold ph-lifebuoy" aria-hidden="true" /> Bantuan <i class="ph ph-caret-right" aria-hidden="true" /></a>
        <a class="listrow" href={waLink(wa, pdpaDeleteText(p?.full_name, p?.email))} target="_blank" rel="noopener noreferrer">
          <i class="ph-bold ph-whatsapp-logo" aria-hidden="true" /> Minta padam data (PDPA) <i class="ph ph-caret-right" aria-hidden="true" />
        </a>
      </Card>

      <Button variant="danger-t" block icon="ph-bold ph-sign-out" loading={out} style="margin-top:12px"
        onClick={async () => { setOut(true); try { await signOut(); } finally { setOut(false); } }}>
        Log keluar
      </Button>
      <HealthNote />
    </Layout>
  );
}
