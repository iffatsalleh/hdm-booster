import { describe, it, expect } from 'vitest';
import { jpegBase64 } from '../../src/lib/coverGen';

describe('jpegBase64', () => {
  it('takes the base64 body of a JPEG data URL only', () => {
    expect(jpegBase64('data:image/jpeg;base64,/9j/4AAQ==')).toBe('/9j/4AAQ==');
    expect(jpegBase64('data:image/png;base64,iVBOR')).toBeNull();
    expect(jpegBase64('data:,')).toBeNull();
  });
});

import { coverStale } from '../../src/pages/admin/Content';

describe('coverStale', () => {
  it('needs a cover when a file has none, or the file changed after the cover', () => {
    expect(coverStale({ file_drive_id: null })).toBe(false);
    expect(coverStale({ file_drive_id: 'x', cover_updated_at: null })).toBe(true);
    expect(coverStale({ file_drive_id: 'x', cover_updated_at: '2026-12-04T10:00:00Z', file_updated_at: '2026-12-04T09:00:00Z' })).toBe(false);
    expect(coverStale({ file_drive_id: 'x', cover_updated_at: '2026-12-04T10:00:00Z', file_updated_at: '2026-12-04T11:00:00Z' })).toBe(true);
  });
});
