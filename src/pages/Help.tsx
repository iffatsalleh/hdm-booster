import { Layout } from '../ui/Layout';
import { HealthNote } from '../ui/Card';
import { InstallCard } from '../ui/InstallCard';
import { Button } from '../ui/Button';
import { setting, useSession } from '../state/session';
import { waLink } from '../lib/wa';
import { formatDMY } from '../lib/dates';
import { DEFAULT_SUPPORT_WA } from '../lib/config';

export function Help() {
  const s = useSession();
  const wa = setting(s, 'support_wa', DEFAULT_SUPPORT_WA);
  // Bantuan is open to everyone: tab bar only for onboarded members; back goes where the user can actually go.
  const member = s.status === 'ready' && !!s.profile?.onboarded_at;
  const back = member ? '#/' : s.user ? '#/onboarding' : '#/masuk';
  const opens = s.batch ? formatDMY(s.batch.program_start) : '10/12/2026';

  const faq: [string, string][] = [
    ['Saya tak boleh log masuk', `Semak emel dan kata laluan anda. Jika masih gagal, tekan Lupa kata laluan atau WhatsApp kami di ${wa}.`],
    ['Kenapa saya terlog keluar sendiri?', 'Biasanya kerana laman dibuka dalam WhatsApp atau Facebook, yang memadam log masuk apabila ditutup. Buka dalam Chrome (Android) atau Safari (iPhone), atau pasang app di telefon seperti panduan di bawah. Anda hanya log keluar apabila menekan Log keluar.'],
    ['Lupa kata laluan', 'Di skrin Log Masuk, tekan Lupa kata laluan. Masukkan emel anda dan kami hantar pautan. Semak juga folder Spam.'],
    ['Kenapa emel/telefon mesti sama dengan BCL?', 'Sistem menyemak rekod pembelian anda di BCL untuk buka akses yang betul. Jika berbeza, akses tidak dapat dipadankan.'],
    ['Bagaimana tebus kod akses?', 'Pergi ke Akaun, masukkan kod format HDMB-XXXX-XXXX pada ruangan Ada kod akses?, kemudian tekan Tebus.'],
    ['Bila Rekod harian dibuka?', `Rekod harian dan Cabaran #1 dibuka pada ${opens}. Sebelum itu, lengkapkan data permulaan anda.`],
  ];

  return (
    <Layout route="bantuan" title="Bantuan" back={back} tabs={member}>
      {faq.map(([q, a], i) => (
        <details key={q} class="faq" open={i === 0}>
          <summary>{q}</summary>
          <p>{a}</p>
        </details>
      ))}
      <InstallCard />
      <Button href={waLink(wa, 'Salam, saya perlukan bantuan HDM BOOSTER.')} external variant="green" block
        icon="ph-bold ph-whatsapp-logo" style="margin-top:16px">
        WhatsApp {wa}
      </Button>
      <HealthNote />
      <p class="health">
        <i class="ph ph-info" aria-hidden="true" />
        Hasil individu berbeza mengikut keadaan kesihatan, pemakanan, aktiviti fizikal dan konsistensi. Tiada jaminan
        penurunan berat tertentu.
      </p>
    </Layout>
  );
}
