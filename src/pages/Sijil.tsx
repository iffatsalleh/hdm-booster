// #/sijil: the graduation certificate (A4 portrait), opened from the date in app setting `sijil_buka`
// (default 15/03/2027) for members holding the `graduation` item. A superadmin can preview it any time.
// Name + weight lost = program start weight (first weigh-in of the program, else onboarding) minus the latest weight in Rekod.
import { useEffect, useRef, useState } from 'preact/hooks';
import { api } from '../lib/api';
import { bm } from '../lib/errors';
import { formatDMY, todayMYT } from '../lib/dates';
import { latestMeasures } from '../lib/tdee';
import type { DailyLog } from '../lib/rekod';
import {
  CERT_H, CERT_W, certNumber, drawCertificate, loadCertFonts, weightLost, type CertData,
} from '../lib/certificate';
import { setting, useSession } from '../state/session';
import { Layout } from '../ui/Layout';
import { Card } from '../ui/Card';
import { Button } from '../ui/Button';
import { LockBadge } from '../ui/LockBadge';
import { UpgradeButton } from '../ui/Upgrade';

export const CERT_OPEN_DEFAULT = '2027-03-15';

/** The date certificates open (YYYY-MM-DD), from the admin setting when valid. */
export function certOpenDate(v: string): string {
  return /^\d{4}-\d{2}-\d{2}$/.test(v.trim()) ? v.trim() : CERT_OPEN_DEFAULT;
}

export function Sijil() {
  const s = useSession();
  const today = todayMYT();
  const opens = certOpenDate(setting(s, 'sijil_buka', CERT_OPEN_DEFAULT));
  const admin = s.roles.includes('superadmin');
  const entitled = s.entitlements.has('graduation');
  const open = today >= opens;
  const canSee = admin || (entitled && open);

  const [data, setData] = useState<CertData | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [img, setImg] = useState<string | null>(null);

  useEffect(() => {
    if (!canSee) return;
    let live = true;
    api<{ logs: DailyLog[]; start_weight_kg: number | null }>('GET', '/api/rekod').then((r) => {
      if (!live) return;
      const b = s.batch;
      setData({
        name: String(s.profile?.full_name ?? '').trim() || 'Peserta HDM BOOSTER',
        startKg: r.start_weight_kg != null ? Number(r.start_weight_kg) : null,
        endKg: latestMeasures(r.logs ?? []).weightKg,
        batchName: b?.name ?? 'HDM BOOSTER',
        programStart: b?.program_start?.slice(0, 10) ?? '2026-12-10',
        programEnd: b?.program_end?.slice(0, 10) ?? '2027-03-10',
        issued: opens,
        certNo: certNumber(s.user?.uid ?? 'x'),
      });
    }).catch((e) => live && setErr(bm(e)));
    return () => { live = false; };
  }, [canSee, s.user?.uid]);

  useEffect(() => {
    if (!data || !canvas.current) return;
    let live = true;
    void loadCertFonts().then(() => {
      const c = canvas.current;
      const ctx = c?.getContext('2d');
      if (!live || !c || !ctx) return;
      drawCertificate(ctx, data);
      setImg(c.toDataURL('image/png'));
    });
    return () => { live = false; };
  }, [data]);

  const fileName = `Sijil-HDM-BOOSTER-${(data?.name ?? 'peserta').replace(/[^A-Za-z0-9]+/g, '-')}.png`;

  const print = () => {
    if (!img) return;
    const f = document.createElement('iframe');
    f.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;opacity:0';
    document.body.appendChild(f);
    const d = f.contentDocument!;
    d.open();
    d.write(`<!DOCTYPE html><html><head><title>Sijil HDM BOOSTER</title><style>@page{size:A4 portrait;margin:0}html,body{margin:0}img{display:block;width:210mm;height:297mm}</style></head><body><img src="${img}"></body></html>`);
    d.close();
    const im = d.images[0];
    const go = () => {
      f.contentWindow?.focus();
      f.contentWindow?.print();
      setTimeout(() => f.remove(), 60_000);
    };
    if (im.complete) go();
    else im.onload = go;
  };

  return (
    <Layout route="sijil" title="Sijil" back="#/">
      {!canSee ? (
        <Card style="text-align:center;padding:24px 18px">
          <i class="ph-fill ph-certificate" aria-hidden="true" style="font-size:56px;color:var(--yellow)" />
          <h2 style="font-size:18px;margin-top:8px">Sijil Pencapaian HDM BOOSTER</h2>
          {!entitled ? (
            <><div style="margin-top:8px"><LockBadge /></div><UpgradeButton style="margin-top:12px" /></>
          ) : (
            <p class="small muted" style="margin-top:8px">
              Sijil anda akan dibuka pada <b>{formatDMY(opens)}</b>, selepas batch tamat. Teruskan rekod berat anda:
              sijil akan memaparkan jumlah berat yang berjaya diturunkan.
            </p>
          )}
        </Card>
      ) : (
        <>
          {admin && !open ? (
            <p class="small" style="background:var(--blue-t);border-radius:10px;padding:8px 12px;margin-bottom:10px">
              <i class="ph-bold ph-eye" aria-hidden="true" /> Pratonton admin. Peserta boleh lihat sijil mulai {formatDMY(opens)}.
            </p>
          ) : null}
          {err ? <p class="small" style="color:var(--red-d)">{err}</p> : null}
          <canvas ref={canvas} width={CERT_W} height={CERT_H} style="display:none" />
          {img ? (
            <>
              <img src={img} alt={`Sijil pencapaian ${data?.name ?? ''}`}
                style="display:block;width:100%;max-width:560px;margin:0 auto;border-radius:6px;box-shadow:0 10px 30px rgba(15,23,42,.2)" />
              {data && !weightLost(data.startKg, data.endKg) ? (
                <p class="tiny muted" style="text-align:center;margin-top:8px">Jumlah berat turun dipaparkan bila berat terkini di Rekod lebih rendah daripada berat permulaan.</p>
              ) : null}
              <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;max-width:560px;margin:14px auto 0">
                <Button href={img} icon="ph-bold ph-download-simple" onClick={(e) => {
                  e.preventDefault();
                  const a = document.createElement('a');
                  a.href = img;
                  a.download = fileName;
                  document.body.appendChild(a);
                  a.click();
                  a.remove();
                }}>Muat turun</Button>
                <Button variant="outline" icon="ph-bold ph-printer" onClick={print}>Cetak / PDF</Button>
              </div>
            </>
          ) : !err ? <p class="small muted" style="text-align:center">Menyediakan sijil…</p> : null}
        </>
      )}
    </Layout>
  );
}
