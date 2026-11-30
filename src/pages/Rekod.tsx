// #/rekod: daily tracker, open to every registered participant (no package or challenge gate).
// Pick a day (today + 7 back), fill what you have, save. A save that fails on the network is kept on the device
// ("Belum dihantar") and sent again automatically; the history below shows the last entries and the streak.
import { useEffect, useMemo, useState } from 'preact/hooks';
import { api } from '../lib/api';
import { ApiError, bm } from '../lib/errors';
import { todayMYT, formatDMY } from '../lib/dates';
import {
  dayLabel, editableDates, emptyForm, fastingHours, flushPending, formFromLog, readPending, streak, toPayload,
  writePending, type DailyLog, type Payload, type RekodForm,
} from '../lib/rekod';
import { useSession } from '../state/session';
import { Layout } from '../ui/Layout';
import { Card, HealthNote } from '../ui/Card';
import { Button } from '../ui/Button';
import { NumField, Seg } from '../ui/Form';
import { Field } from '../ui/Field';
import { toast } from '../ui/Toast';

const retryable = (e: unknown) =>
  !(e instanceof ApiError) || e.status === 0 || e.status >= 500 || e.reason === 'rangkaian' || e.reason === 'masa_tamat';

const sendLog = (date: string, p: Payload) => api<{ log: DailyLog }>('PUT', `/api/rekod/${date}`, p);

const fmt = (n: number | null, unit: string) => (n === null || n === undefined ? null : `${n} ${unit}`);

function summary(l: DailyLog): string {
  const parts = [
    fmt(l.weight_kg, 'kg'), fmt(l.protein_g, 'g protein'), fmt(l.water_l, 'L air'),
    l.eat_start && l.eat_end ? `puasa ${fastingHours(l.eat_start, l.eat_end)} j` : null,
    l.exercise ? `senaman${l.exercise_min ? ` ${l.exercise_min} min` : ''}` : null,
    fmt(l.sleep_h, 'j tidur'),
  ].filter(Boolean);
  return parts.join(' · ') || (l.note ? 'Nota sahaja' : '—');
}

export function Rekod() {
  const s = useSession();
  const uid = s.user?.uid ?? '';
  const today = todayMYT();
  const dates = useMemo(() => editableDates(today), [today]);
  const [logs, setLogs] = useState<DailyLog[] | null>(null);
  const [loadErr, setLoadErr] = useState<string | null>(null);
  const [date, setDate] = useState(today);
  const [form, setForm] = useState<RekodForm>(emptyForm());
  const [err, setErr] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [pending, setPending] = useState<Record<string, Payload>>(() => (uid ? readPending(uid) : {}));
  const proteinTarget = Number(s.profile?.protein_target_g) || null;

  const byDate = useMemo(() => new Map((logs ?? []).map((l) => [l.log_date, l])), [logs]);

  const load = async () => {
    setLoadErr(null);
    try {
      const r = await api<{ logs: DailyLog[] }>('GET', '/api/rekod');
      setLogs(r.logs ?? []);
    } catch (e) {
      setLoadErr(bm(e));
      setLogs((cur) => cur ?? []);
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

  // the form follows the chosen day: a queued (unsent) entry wins over the saved one
  useEffect(() => {
    const q = pending[date];
    setForm(q ? formFromLog({ log_date: date, ...q }) : formFromLog(byDate.get(date)));
    setErr(null);
  }, [date, logs]);

  const set = <K extends keyof RekodForm>(k: K, v: RekodForm[K]) => setForm((f) => ({ ...f, [k]: v }));

  const save = async () => {
    const r = toPayload(form);
    if (!r.ok) {
      setErr(r.error);
      return;
    }
    setErr(null);
    setSaving(true);
    try {
      const res = await sendLog(date, r.payload);
      setLogs((cur) => [res.log, ...(cur ?? []).filter((l) => l.log_date !== date)]
        .sort((a, b) => (a.log_date < b.log_date ? 1 : -1)));
      const q = readPending(uid);
      if (q[date]) {
        delete q[date];
        writePending(uid, q);
        setPending(q);
      }
      const hit = proteinTarget && r.payload.protein_g !== null && r.payload.protein_g >= proteinTarget;
      toast(`${date === today ? 'Rekod hari ini' : `Rekod ${formatDMY(date)}`} disimpan.${hit ? ' ✓ Sasaran protein dicapai!' : ''}`);
    } catch (e) {
      if (retryable(e)) {
        const q = { ...readPending(uid), [date]: r.payload };
        writePending(uid, q);
        setPending(q);
        toast('Tiada sambungan. Rekod disimpan dalam telefon dan akan dihantar automatik.', 'yellow', 6000);
      } else {
        setErr(bm(e));
      }
    } finally {
      setSaving(false);
    }
  };

  const saved = byDate.get(date);
  const isPending = !!pending[date];
  const fast = form.eat_start && form.eat_end ? fastingHours(form.eat_start, form.eat_end) : null;
  const days = streak((logs ?? []).map((l) => l.log_date), today);

  return (
    <Layout route="rekod">
      <h1 style="font-size:24px">Rekod harian</h1>
      <p class="small muted" style="margin-top:2px">
        {days > 0 ? <><b>{days} hari</b> berturut-turut. Teruskan!</> : 'Isi rekod setiap hari untuk bina streak anda.'}
      </p>

      <div class="row" style="gap:6px;overflow-x:auto;margin-top:12px;padding-bottom:4px" role="tablist" aria-label="Pilih hari">
        {dates.map((d) => {
          const on = d === date;
          const mark = pending[d] ? 'ph-cloud-slash' : byDate.has(d) ? 'ph-check-circle' : null;
          return (
            <button key={d} type="button" role="tab" aria-selected={on} class={'chip' + (on ? ' on' : '')}
              style={`flex:none;cursor:pointer;${on ? 'background:var(--navy);color:#fff;border-color:var(--navy)' : ''}`}
              onClick={() => setDate(d)}>
              {mark ? <i class={`ph-fill ${mark}`} aria-hidden="true" /> : null} {dayLabel(d, today)}
            </button>
          );
        })}
      </div>

      <Card style="margin-top:12px">
        <div class="row" style="justify-content:space-between">
          <h2 style="font-size:16px">{date === today ? 'Hari ini' : dayLabel(date, today)} · {formatDMY(date)}</h2>
          {isPending ? <span class="badge yellow">Belum dihantar</span> : saved ? <span class="badge green">Disimpan</span> : null}
        </div>
        <p class="tiny muted" style="margin-top:4px">Isi apa yang ada sahaja. Semua ruangan pilihan.</p>

        <div style="margin-top:12px">
          <NumField id="rk-w" label="Berat" unit="kg" decimal placeholder="cth. 75.5" value={form.weight_kg} onInput={(v) => set('weight_kg', v)} />
          <NumField id="rk-p" label="Protein" unit="g" placeholder={proteinTarget ? `sasaran ${proteinTarget}` : 'cth. 120'}
            value={form.protein_g} onInput={(v) => set('protein_g', v)} />
          <NumField id="rk-k" label={<>Kalori <span class="subtle">(opsyen)</span></>} unit="kcal" placeholder="cth. 1800"
            value={form.kcal} onInput={(v) => set('kcal', v)} />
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

        {err ? <p class="error" role="alert"><i class="ph-fill ph-warning-circle" aria-hidden="true" /><span>{err}</span></p> : null}
        <Button block loading={saving} icon="ph-bold ph-floppy-disk" onClick={() => void save()} style="margin-top:8px">
          {saved || isPending ? 'Kemas kini rekod' : 'Simpan rekod'}
        </Button>
      </Card>

      <Card style="margin-top:12px">
        <h3 style="font-size:16px">Sejarah</h3>
        {loadErr ? (
          <p class="small" style="margin-top:8px;color:var(--red-d)">{loadErr} <a href="#/rekod" onClick={(e) => { e.preventDefault(); void load(); }}>Cuba lagi</a></p>
        ) : null}
        {logs === null ? <p class="small muted" style="margin-top:8px">Memuatkan…</p> : null}
        {logs && logs.length === 0 && !loadErr ? (
          <p class="small muted" style="margin-top:8px">Belum ada rekod. Mulakan rekod pertama anda hari ini.</p>
        ) : null}
        {(logs ?? []).slice(0, 30).map((l) => {
          const editable = dates.includes(l.log_date);
          return (
            <div key={l.log_date} class="li" style={editable ? 'cursor:pointer' : undefined}
              onClick={editable ? () => { setDate(l.log_date); window.scrollTo({ top: 0, behavior: 'smooth' }); } : undefined}>
              <div style="min-width:0">
                <b class="small">{formatDMY(l.log_date)}</b>
                <p class="tiny muted" style="overflow-wrap:anywhere">{summary(l)}</p>
              </div>
              {editable ? <i class="ph-bold ph-pencil-simple subtle" aria-hidden="true" /> : null}
            </div>
          );
        })}
      </Card>
      <HealthNote />
    </Layout>
  );
}
