import { describe, it, expect } from 'vitest';
import { jpegBase64 } from '../../src/lib/coverGen';

describe('jpegBase64', () => {
  it('takes the base64 body of a JPEG data URL only', () => {
    expect(jpegBase64('data:image/jpeg;base64,/9j/4AAQ==')).toBe('/9j/4AAQ==');
    expect(jpegBase64('data:image/png;base64,iVBOR')).toBeNull();
    expect(jpegBase64('data:,')).toBeNull();
  });
});
