// #/admin/pengumuman — announcements shown as cards on the members' Utama page (newest first, up to 10).
// Audience: everyone, or only members of one package (Basic / Complete).
import { useSession } from '../../state/session';
import { AdminShell } from './ui';
import { CrudTable } from './Crud';

export function Announcements() {
  const s = useSession();
  const pkgs = (s.catalog?.packages ?? []).filter((k) => k.sellable);
  const audience = [
    { value: 'semua', label: 'Semua ahli' },
    ...pkgs.map((k) => ({ value: k.id, label: `${k.name} sahaja` })),
  ];
  return (
    <AdminShell section="pengumuman" title="Pengumuman">
      <CrudTable title="Pengumuman" base="/api/admin/content/announcements" deleteAction="content.delete"
        idOf={(r) => String(r.id)} labelOf={(r) => String(r.title)}
        newRow={() => ({ audience: 'semua', active: true })}
        note={<p class="small muted">Pengumuman aktif keluar sebagai kad di Utama ahli (terbaru di atas). Ahli boleh tekan
          “Tutup” untuk sembunyikan kad itu di telefon mereka. Matikan “Aktif” untuk tarik balik.</p>}
        cols={[
          { key: 'title', label: 'Tajuk', type: 'text', required: true, hint: 'Maksimum 120 aksara.' },
          { key: 'body', label: 'Mesej', type: 'textarea', required: true, hint: 'Maksimum 3000 aksara. Pautan (https://…) boleh ditekan.' },
          { key: 'audience', label: 'Untuk', type: 'select', required: true, options: audience },
          { key: 'show_until', label: 'Papar hingga', type: 'date', hint: 'Pilihan. Kosong = papar sampai dimatikan.' },
          { key: 'active', label: 'Aktif', type: 'bool' },
        ]} />
    </AdminShell>
  );
}
