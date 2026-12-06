import { describe, it, expect } from 'vitest';
import { linkParts } from '../../src/lib/announce';

describe('announcement links', () => {
  it('marks https links and keeps the rest as text', () => {
    expect(linkParts('Join https://chat.whatsapp.com/abc. Terima kasih')).toEqual([
      { text: 'Join ' }, { text: 'https://chat.whatsapp.com/abc', href: 'https://chat.whatsapp.com/abc' }, { text: '. Terima kasih' },
    ]);
  });
  it('plain text and javascript: are never links', () => {
    expect(linkParts('Hai semua')).toEqual([{ text: 'Hai semua' }]);
    expect(linkParts('javascript:alert(1)').every((p) => !p.href)).toBe(true);
  });
});
