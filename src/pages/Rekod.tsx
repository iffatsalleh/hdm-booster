// #/rekod: daily tracker, open to every registered participant (no package or challenge gate).
// A month calendar on top shows each day's weight; tap a day (today + 7 back) to fill it, save returns to the
// calendar. Height + body measurements are required on the first record only. A save that fails on the network is
// kept on the device ("Belum dihantar") and sent again automatically.
import { useEffect, useMemo, useState } from 'preact/hooks';
import { api } from '../lib/api';
import { ApiError, bm } from '../lib/errors';
import { todayMYT, formatDMY } from '../lib/dates';
import {
  canEdit, cellText, dayLabel, emptyForm, fastingHours, flushPending, formFromLog, MEASURES, monthGrid, monthName,
  readPending, shiftMonth, streak, toPayload, writePending, type DailyLog, type Payload, type RekodForm,
} from '../lib/rekod';
import { useSession } from '../state/session';
import { Layout } from '../ui/Layout';
import { Card, HealthNote } from '../ui/Card';
import { Button } from '../ui/Button';
import { NumField, Seg } from '../ui/Form';
import { Field } from '../ui/Field';
import { toast } from '../ui/Toast';
import { compressPhoto, deletePhoto, myPhoto, toDataUrl, uploadPhoto } from '../lib/photo';
import { autoTdeeInput, calcTdee } from '../lib/tdee';
import { mytYear } from '../lib/onboarding';

const retryable = (e: unknown) =>
  !(e instanceof ApiError) || e.status === 0 || e.status >= 500 || e.reason === 'rangkaian' || e.reason === 'masa_tamat';

const sendLog = (date: string, p: Payload) => api<{ log: DailyLog }>('PUT', `/api/rekod/${date}`, p);

const fmt = (n: number | null | undefined, unit: string) => (n === null || n === undefined ? null : `${n} ${unit}`);

type RekodData = {
  logs: DailyLog[]; needs_measurements: boolean; photo_dates?: string[]; start_weight_kg: number | null; height_cm: number | null;
};

/** Photo change in the form: keep what is saved, a new compressed JPEG, or remove it. */
type PhotoEdit = { kind: 'keep' } | { kind: 'new'; b64: string } | { kind: 'remove' };

/** Shows the day's saved photo (loaded on demand) or the new one picked; pick / change / remove. */
function PhotoField({ date, saved, edit, onChange }: { date: string; saved: boolean; edit?: PhotoEdit; onChange?: (e: PhotoEdit) => void }) {
  const [url, setUrl] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const shown = edit?.kind === 'new' ? toDataUrl(edit.b64) : edit?.kind === 'remove' ? null : url;
  useEffect(() => {
    let live = true;
    setUrl(null);
    if (saved) myPhoto(date).then((u) => live && setUrl(u)).catch(() => live && setMsg('Gambar tidak dapat dimuatkan.'));
    return () => { live = false; };
  }, [date, saved]);
  const pick = async (f: File | undefined) => {
    if (!f || !onChange) return;
    setBusy(true);
    setMsg(null);
    try {
      onChange({ kind: 'new', b64: await compressPhoto(f) });
    } catch (e) {
      setMsg(e instanceof Error && e.message ? e.message : 'Gambar tidak dapat dibaca.');
    } finally {
      setBusy(false);
    }
  };
  return (
    <div>
      {shown ? (
        <img src={shown} alt={`Gambar progress ${formatDMY(date)}`} style="display:block;width:100%;max-width:360px;border-radius:12px;margin:8px auto 0" />
      ) : saved && edit?.kind !== 'remove' && !msg ? <p class="tiny muted" style="margin-top:8px">Memuatkan gambar…</p> : null}
      {msg ? <p class="tiny" style="margin-top:8px;color:var(--red-d)">{msg}</p> : null}
      {onChange ? (
        <div class="row" style="gap:8px;margin-top:10px;flex-wrap:wrap">
          <label class="btn sm outline" style="cursor:pointer">
            <i class={busy ? 'ph-bold ph-spinner spin' : 'ph-bold ph-camera'} aria-hidden="true" />
            {busy ? 'Memampatkan…' : shown ? 'Tukar gambar' : 'Upload gambar'}
            <input type="file" accept="image/*" class="sr-only" disabled={busy}
              onChange={(e) => { const f = (e.currentTarget as HTMLInputElement).files?.[0]; (e.currentTarget as HTMLInputElement).value = ''; void pick(f); }} />
          </label>
          {shown ? <button type="button" class="btn sm ghost" onClick={() => onChange(saved ? { kind: 'remove' } : { kind: 'keep' })}>Buang</button> : null}
        </div>
      ) : null}
    </div>
  );
}

const WEEKDAYS = ['I', 'S', 'R', 'K', 'J', 'S', 'A'];

/** Calendar at #/rekod; a day at #/rekod?d=YYYY-MM-DD (read-only if filled), its form with &edit=1. Each step is a
 *  real hash, so the titlebar back button and the phone's back button return to the calendar. */
export function Rekod({ day, edit = false }: { day?: string; edit?: boolean }) {
  const s = useSession();
  const uid = s.user?.uid ?? '';
  const today = todayMYT();
  const [data, setData] = useState<RekodData | null>(null);
  const [loadErr, setLoadErr] = useState<string | null>(null);
  const [month, setMonth] = useState(today.slice(0, 7));

  const [form, setForm] = useState<RekodForm>(emptyForm());
  const [err, setErr] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [photo, setPhoto] = useState<PhotoEdit>({ kind: 'keep' });
  const [pending, setPending] = useState<Record<string, Payload>>(() => (uid ? readPending(uid) : {}));

  const logs = data?.logs ?? null;
  const byDate = useMemo(() => new Map((logs ?? []).map((l) => [l.log_date, l])), [logs]);
  const photoDays = useMemo(() => new Set(data?.photo_dates ?? []), [data]);
  // the day in the URL, when it is one the participant may open (fillable, or already filled)
  const date = day && /^\d{4}-\d{2}-\d{2}$/.test(day) && (canEdit(day, today) || byDate.has(day)) ? day : null;
  const filled = !!date && (!!pending[date] || byDate.has(date) || photoDays.has(date));
  const editing = !!date && canEdit(date, today) && (edit || !filled);
  const needMeasures = !!data?.needs_measurements;

  const load = async () => {
    setLoadErr(null);
    try {
      setData(await api<RekodData>('GET', '/api/rekod'));
    } catch (e) {
      setLoadErr(bm(e));
      setData((cur) => cur ?? { logs: [], needs_measurements: false, photo_dates: [], start_weight_kg: null, height_cm: null });
    }
  };

  const flush = async () => {
    if (!uid || !Object.keys(readPending(uid)).length) return;
    const r = await flushPending(uid, sendLog, retryable);
    setPending(readPending(uid));
    if (r.sent.length) {
      toast(r.sent.length === 1 ? 'Rekod yang belum dihantar kini disimpan.' : `${r.sent.length} rekod yang belum dihantar kini disimpan.`);
      void load();
    }
    if (r.dropped.length) toast(`Rekod ${r.dropped.map(formatDMY).join(', ')} tidak dapat disimpan dan dibuang. Sila isi semula.`, 'red', 7000);
  };

  useEffect(() => {
    void load().then(flush);
    const online = () => void flush();
    window.addEventListener('online', online);
    return () => window.removeEventListener('online', online);
  }, [uid]);

  const open = (d: string, toEdit = false) => {
    location.hash = `#/rekod?d=${d}${toEdit ? '&edit=1' : ''}`;
  };
  const close = () => {
    location.hash = '#/rekod';
  };

  // fill the form whenever a day's form is shown (and once more when the data first arrives)
  useEffect(() => {
    if (!date || !editing) return;
    const q = pending[date];
    const f = q ? formFromLog({ log_date: date, ...q }) : formFromLog(byDate.get(date));
    // first record: start from the height already given at onboarding
    if (!f.height_cm && data?.height_cm) f.height_cm = String(Number(data.height_cm));
    setForm(f);
    setErr(null);
    setPhoto({ kind: 'keep' });
  }, [date, editing, !!data]);
  useEffect(() => window.scrollTo({ top: 0 }), [date, editing]);

  const set = <K extends keyof RekodForm>(k: K, v: RekodForm[K]) => setForm((f) => ({ ...f, [k]: v }));

  // Calories and protein are not typed: they follow the TDEE calculator for the weight entered (target −20%).
  const auto = (() => {
    const w = Number(form.weight_kg.trim().replace(',', '.'));
    if (!(w >= 20 && w <= 400)) return null;
    const h = Number(form.height_cm) || Number(data?.height_cm) || null;
    const { input } = autoTdeeInput(s.profile, { weightKg: w, heightCm: h }, mytYear());
    if (!input) return null;
    const r = calcTdee(input);
    return { weight: w, kcal: r.deficits[1].kcal, protein: r.macros.proteinG };
  })();

  /** Upload / remove the photo after the day's log; a failure here never undoes the saved log. */
  const savePhoto = async (d: string): Promise<boolean> => {
    if (photo.kind === 'keep') return true;
    try {
      if (photo.kind === 'new') await uploadPhoto(d, photo.b64);
      else await deletePhoto(d);
      setData((cur) => {
        if (!cur) return cur;
        const set = new Set(cur.photo_dates ?? []);
        if (photo.kind === 'new') set.add(d);
        else set.delete(d);
        return { ...cur, photo_dates: [...set].sort() };
      });
      return true;
    } catch (e) {
      toast(`Gambar tidak dapat disimpan: ${bm(e)}`, 'red', 7000);
      return false;
    }
  };

  const save = async () => {
    if (!date) return;
    const f2: RekodForm = auto ? { ...form, kcal: String(auto.kcal), protein_g: String(auto.protein) } : form;
    const r = toPayload(f2, { requireMeasures: needMeasures });
    const photoOnly = !r.ok && photo.kind === 'new' && toPayload(form).ok === false
      && Object.values(form).every((v) => v === '');
    if (!r.ok && !photoOnly) {
      setErr(r.error);
      return;
    }
    setErr(null);
    setSaving(true);
    try {
      if (photoOnly) {
        if (await savePhoto(date)) {
          toast(`Gambar ${formatDMY(date)} disimpan.`);
          close();
        }
        return;
      }
      if (!r.ok) return;
      const res = await sendLog(date, r.payload);
      setData((cur) => {
        const base = cur ?? { logs: [], needs_measurements: false, photo_dates: [], start_weight_kg: null, height_cm: null };
        const next = [res.log, ...base.logs.filter((l) => l.log_date !== date)].sort((a, b) => (a.log_date < b.log_date ? 1 : -1));
        return { ...base, logs: next, needs_measurements: base.needs_measurements && MEASURES.some(([k]) => res.log[k] == null) };
      });
      const q = readPending(uid);
      if (q[date]) {
        delete q[date];
        writePending(uid, q);
        setPending(q);
      }
      await savePhoto(date);
      toast(`${date === today ? 'Rekod hari ini' : `Rekod ${formatDMY(date)}`} disimpan.`);
      close();
    } catch (e) {
      if (r.ok && retryable(e)) {
        const q = { ...readPending(uid), [date]: r.payload };
        writePending(uid, q);
        setPending(q);
        toast(`Tiada sambungan. Rekod disimpan dalam telefon dan akan dihantar automatik.${photo.kind === 'new' ? ' Gambar perlu diupload semula bila ada sambungan.' : ''}`, 'yellow', 7000);
        close();
      } else {
        setErr(bm(e));
      }
    } finally {
      setSaving(false);
    }
  };

  const days = streak((logs ?? []).map((l) => l.log_date), today);

  // ---------- read-only view of a filled day ----------
  if (date && !editing) {
    const q = pending[date];
    const l: DailyLog | undefined = q ? { log_date: date, ...q } : byDate.get(date);
    const rows: [string, string | null][] = l ? [
      ['Berat', fmt(l.weight_kg, 'kg')], ['Protein', fmt(l.protein_g, 'g')], ['Kalori', fmt(l.kcal, 'kcal')],
      ['Air', fmt(l.water_l, 'liter')],
      ['Tetingkap makan', l.eat_start && l.eat_end ? `${l.eat_start}–${l.eat_end} (puasa ${fastingHours(l.eat_start, l.eat_end)} jam)` : null],
      ['Senaman', l.exercise === true ? ['Ya', l.exercise_type, l.exercise_min ? `${l.exercise_min} minit` : null].filter(Boolean).join(' · ') : l.exercise === false ? 'Tidak' : null],
      ['Tidur', fmt(l.sleep_h, 'jam')], ['Mood / tenaga', l.mood ? `${l.mood} / 5` : null],
      ...MEASURES.map(([k, label]) => [label, fmt(l[k] ?? null, 'cm')] as [string, string | null]),
      ['Nota', l.note],
    ] : [];
    const editable = canEdit(date, today);
    return (
      <Layout route="rekod" title={`Rekod ${formatDMY(date)}`} subtitle={dayLabel(date, today)} back="#/rekod">
        <Card>
          <div class="row" style="justify-content:space-between">
            <h2 style="font-size:16px"><i class="ph-fill ph-check-circle" style="color:var(--green, #16a34a)" aria-hidden="true" /> Rekod diisi</h2>
            {q ? <span class="badge yellow">Belum dihantar</span> : <span class="badge green">Disimpan</span>}
          </div>
          {photoDays.has(date) ? <PhotoField date={date} saved /> : null}
          <dl style="margin-top:10px">
            {rows.filter(([, v]) => v).map(([k, v]) => (
              <div key={k} class="li" style="padding:8px 0"><dt class="small muted">{k}</dt><dd class="small" style="font-weight:700;text-align:right;overflow-wrap:anywhere">{v}</dd></div>
            ))}
          </dl>
        </Card>
        {editable ? (
          <Button block variant="outline" icon="ph-bold ph-pencil-simple" style="margin-top:12px" onClick={() => open(date, true)}>Edit rekod</Button>
        ) : (
          <p class="tiny muted" style="margin-top:10px;text-align:center">Rekod lebih 7 hari tidak boleh diubah.</p>
        )}
        <Button block variant="ghost" icon="ph-bold ph-calendar-blank" style="margin-top:6px" onClick={close}>Kembali ke kalendar</Button>
      </Layout>
    );
  }

  // ---------- form view ----------
  if (date) {
    const saved = byDate.get(date);
    const isPending = !!pending[date];
    const fast = form.eat_start && form.eat_end ? fastingHours(form.eat_start, form.eat_end) : null;
    return (
      <Layout route="rekod" title={`Rekod ${formatDMY(date)}`} subtitle={dayLabel(date, today)} back="#/rekod">
        <div class="row" style="justify-content:space-between">
          <Button variant="ghost" sm icon="ph-bold ph-calendar-blank" onClick={close}>Kembali ke kalendar</Button>
          {isPending ? <span class="badge yellow">Belum dihantar</span> : saved ? <span class="badge green">Disimpan</span> : null}
        </div>

        <Card style="margin-top:10px">
          <h2 style="font-size:16px">Ukuran badan</h2>
          <p class="tiny muted" style="margin-top:4px">
            {needMeasures
              ? <b>Wajib untuk rekod pertama: isi tinggi dan semua ukuran lilit (cm).</b>
              : 'Pilihan. Isi bila anda mengukur semula (cth. setiap minggu).'}
          </p>
          <div style="margin-top:10px">
            {MEASURES.map(([k, label]) => (
              <NumField key={k} id={`rk-${k}`} label={needMeasures ? label : <>{label} <span class="subtle">(opsyen)</span></>}
                unit="cm" decimal value={form[k]} onInput={(v) => set(k, v)} />
            ))}
          </div>
        </Card>

        <Card style="margin-top:12px">
          <h2 style="font-size:16px">Gambar progress <span class="subtle" style="font-weight:600;font-size:13px">(pilihan)</span></h2>
          <p class="tiny muted" style="margin-top:4px">Ambil gambar badan di tempat & gaya yang sama setiap kali. Gambar dimampatkan automatik dan hanya anda serta coach boleh lihat.</p>
          <PhotoField date={date} saved={photoDays.has(date)} edit={photo} onChange={setPhoto} />
        </Card>

        <Card style="margin-top:12px">
          <h2 style="font-size:16px">Harian</h2>
          <p class="tiny muted" style="margin-top:4px">Isi apa yang ada sahaja.</p>
          <div style="margin-top:12px">
            <NumField id="rk-w" label="Berat" unit="kg" decimal placeholder="cth. 75.5" value={form.weight_kg} onInput={(v) => set('weight_kg', v)} />
            <p class="hint" style="margin:4px 0 12px">Berat untuk tarikh ini sahaja. Tersalah isi berat permulaan? Betulkan di <a href="#/akaun">Akaun</a>.</p>
            {auto ? (
              <div class="field">
                <label>Sasaran harian (automatik)</label>
                <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px">
                  <div class="card" style="padding:10px;background:var(--page)">
                    <span class="tiny muted">Kalori</span>
                    <p><b class="num" style="font-size:20px">{auto.kcal.toLocaleString('en-MY')}</b> <span class="tiny muted">kcal</span></p>
                  </div>
                  <div class="card" style="padding:10px;background:var(--page)">
                    <span class="tiny muted">Protein</span>
                    <p><b class="num" style="font-size:20px">{auto.protein}</b> <span class="tiny muted">g</span></p>
                  </div>
                </div>
                <p class="hint">Dikira automatik ikut berat {auto.weight} kg (kalkulator TDEE, −20%).</p>
              </div>
            ) : form.weight_kg.trim() ? (
              <p class="hint" style="margin-top:-4px">Lengkapkan <a href="#/onboarding">data permulaan</a> (jantina, umur, tahap aktiviti) untuk kiraan kalori &amp; protein automatik.</p>
            ) : null}
            <NumField id="rk-a" label="Air" unit="liter" decimal placeholder="cth. 2.5" value={form.water_l} onInput={(v) => set('water_l', v)} />

            <div class="field">
              <label>Tetingkap makan (IF)</label>
              <div class="row" style="gap:8px">
                <input class="input" type="time" aria-label="Mula makan" value={form.eat_start}
                  onInput={(e) => set('eat_start', (e.currentTarget as HTMLInputElement).value)} />
                <span class="small muted">hingga</span>
                <input class="input" type="time" aria-label="Tamat makan" value={form.eat_end}
                  onInput={(e) => set('eat_end', (e.currentTarget as HTMLInputElement).value)} />
              </div>
              {fast !== null ? <p class="hint">Puasa <b>{fast} jam</b></p> : null}
            </div>

            <Seg id="rk-ex" label="Senaman" value={form.exercise} options={[['ya', 'Ya'], ['tidak', 'Tidak']]}
              onChange={(v) => set('exercise', v)} />
            {form.exercise === 'ya' ? (
              <>
                <Field id="rk-ext" label="Jenis senaman" placeholder="cth. Gym, jalan kaki" value={form.exercise_type}
                  onInput={(v) => set('exercise_type', v)} />
                <NumField id="rk-exm" label="Tempoh" unit="minit" placeholder="cth. 45" value={form.exercise_min}
                  onInput={(v) => set('exercise_min', v)} />
              </>
            ) : null}

            <NumField id="rk-s" label="Tidur" unit="jam" decimal placeholder="cth. 7" value={form.sleep_h} onInput={(v) => set('sleep_h', v)} />
            <Seg id="rk-m" label="Mood / tenaga (1 rendah – 5 tinggi)" value={form.mood}
              options={[['1', '1'], ['2', '2'], ['3', '3'], ['4', '4'], ['5', '5']]} onChange={(v) => set('mood', v)} />
            <div class="field">
              <label for="rk-n">Nota <span class="subtle">(opsyen)</span></label>
              <textarea id="rk-n" class="input" rows={3} maxLength={500} style="height:auto;padding-top:10px"
                value={form.note} onInput={(e) => set('note', (e.currentTarget as HTMLTextAreaElement).value)} />
            </div>
          </div>
        </Card>

        {err ? <p class="error" role="alert" style="margin-top:10px"><i class="ph-fill ph-warning-circle" aria-hidden="true" /><span>{err}</span></p> : null}
        <Button block loading={saving} icon="ph-bold ph-floppy-disk" onClick={() => void save()} style="margin-top:12px">
          {saved || isPending ? 'Kemas kini rekod' : 'Simpan rekod'}
        </Button>
        <Button block variant="ghost" onClick={close} style="margin-top:6px">Batal</Button>
      </Layout>
    );
  }

  // ---------- calendar view ----------
  const weeks = monthGrid(month);
  const thisMonth = today.slice(0, 7);
  const chosen = byDate.get(today);
  return (
    <Layout route="rekod">
      <h1 style="font-size:24px">Rekod harian</h1>
      <p class="small muted" style="margin-top:2px">
        {days > 0 ? <><b>{days} hari</b> berturut-turut. Teruskan!</> : 'Tekan tarikh pada kalendar untuk isi rekod.'}
      </p>

      <Card style="margin-top:12px">
        <div class="row" style="justify-content:space-between">
          <button type="button" class="btn ghost sm" aria-label="Bulan sebelum" onClick={() => setMonth(shiftMonth(month, -1))}>
            <i class="ph-bold ph-caret-left" aria-hidden="true" />
          </button>
          <h2 style="font-size:16px">{monthName(month)}</h2>
          <button type="button" class="btn ghost sm" aria-label="Bulan seterusnya" disabled={month >= thisMonth}
            onClick={() => setMonth(shiftMonth(month, 1))}>
            <i class="ph-bold ph-caret-right" aria-hidden="true" />
          </button>
        </div>
        <table style="width:100%;border-collapse:separate;border-spacing:3px;table-layout:fixed;margin-top:8px" role="grid" aria-label={`Kalendar ${monthName(month)}`}>
          <thead>
            <tr>{WEEKDAYS.map((w, i) => <th key={i} class="tiny muted" style="font-weight:700;text-align:center">{w}</th>)}</tr>
          </thead>
          <tbody>
            {weeks.map((wk, i) => (
              <tr key={i}>
                {wk.map((d, j) => {
                  if (!d) return <td key={j} />;
                  const l = byDate.get(d);
                  const q = pending[d];
                  const text = q ? (q.weight_kg !== null ? `${q.weight_kg}` : '✓') : cellText(l);
                  const editable = canEdit(d, today);
                  const isToday = d === today;
                  const bg = q ? 'var(--yellow-50, #fff8e1)' : l ? 'var(--green-50, #e8f7ee)' : editable ? '#fff' : 'transparent';
                  const border = isToday ? '2px solid var(--blue, #2563eb)' : editable ? '1px solid #e2e8f0' : '1px solid transparent';
                  return (
                    <td key={j} style="padding:0">
                      <button type="button" disabled={!editable && !l}
                        aria-label={`${formatDMY(d)}${text ? `, ${text === '✓' ? 'ada rekod' : `${text} kg`}` : ''}${q ? ', belum dihantar' : ''}`}
                        onClick={() => (editable || l ? open(d) : undefined)}
                        style={`width:100%;min-height:48px;border-radius:10px;border:${border};background:${bg};display:flex;flex-direction:column;align-items:center;justify-content:center;gap:1px;padding:2px;cursor:${editable || l ? 'pointer' : 'default'};color:${editable || l ? 'inherit' : '#cbd5e1'}`}>
                        <span class="tiny" style="font-weight:700">{Number(d.slice(8))}{photoDays.has(d) ? <i class="ph-fill ph-camera" aria-hidden="true" style="font-size:9px;margin-left:2px;color:var(--blue)" /> : null}</span>
                        {text ? <span class="num" style="font-size:10px;font-weight:700;line-height:1">{text}</span> : null}
                      </button>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
        <div class="row tiny muted" style="gap:12px;flex-wrap:wrap;margin-top:8px">
          <span><span style="display:inline-block;width:10px;height:10px;border-radius:3px;background:var(--green-50, #e8f7ee);border:1px solid #cbd5e1" /> Ada rekod (berat kg)</span>
          <span><span style="display:inline-block;width:10px;height:10px;border-radius:3px;background:var(--yellow-50, #fff8e1);border:1px solid #cbd5e1" /> Belum dihantar</span>
          <span>Boleh isi: hari ini &amp; 7 hari lepas</span>
        </div>
        {loadErr ? (
          <p class="small" style="margin-top:8px;color:var(--red-d)">{loadErr} <a href="#/rekod" onClick={(e) => { e.preventDefault(); void load(); }}>Cuba lagi</a></p>
        ) : null}
        {!data ? <p class="small muted" style="margin-top:8px">Memuatkan…</p> : null}
      </Card>

      {chosen || pending[today] ? (
        <Card style="margin-top:12px">
          <div class="row" style="justify-content:space-between;gap:10px">
            <p class="small"><i class="ph-fill ph-check-circle" style="color:var(--green, #16a34a)" aria-hidden="true" /> <b>Rekod hari ini sudah diisi.</b></p>
            <Button sm variant="outline" icon="ph-bold ph-pencil-simple" onClick={() => open(today, true)}>Edit</Button>
          </div>
        </Card>
      ) : (
        <Button block icon="ph-bold ph-plus" style="margin-top:12px" onClick={() => open(today)}>Isi rekod hari ini</Button>
      )}
      {needMeasures && data ? (
        <p class="tiny muted" style="margin-top:6px;text-align:center">Rekod pertama perlukan tinggi dan ukuran lilit badan.</p>
      ) : null}
      <HealthNote />
    </Layout>
  );
}
