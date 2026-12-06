/**
 * Normalise a phone number to international digits (no "+"), or null if invalid.
 * Malaysia first (601x mobile; "01…" and "1…" get 60), then Singapore / Brunei local numbers without a country
 * code (8 digits starting 3/6/8/9 -> 65, 7 digits -> 673), then any number already carrying a country code
 * (E.164: 8-15 digits). A leading "00" international prefix is dropped. Same rule in apps-script/BclLogic.gs.js
 * normalizePhone and SQL normalize_phone (db/migrations/0017).
 */
export function normalizePhone(raw: string): string | null {
  if (raw == null) return null;
  let d = String(raw).replace(/\D/g, '');
  if (!d) return null;
  if (d.startsWith('00')) d = d.slice(2);
  const my = (x: string) => (/^601\d{8,9}$/.test(x) ? x : null);
  if (d.startsWith('60')) return my(d);
  if (d.startsWith('0')) return my('60' + d.slice(1));
  if (d.startsWith('1') && my('60' + d)) return '60' + d;
  if (/^[3689]\d{7}$/.test(d)) return '65' + d;
  if (/^[2-8]\d{6}$/.test(d)) return '673' + d;
  return /^[1-9]\d{7,14}$/.test(d) ? d : null;
}

export function normalizeEmail(raw: string): string {
  return String(raw ?? '').trim().toLowerCase();
}
