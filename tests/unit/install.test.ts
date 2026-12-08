import { describe, expect, it } from 'vitest';
import { inAppBrowser, platformOf } from '../../src/lib/install';

const UA = {
  iosSafari: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1',
  androidChrome: 'Mozilla/5.0 (Linux; Android 14; SM-A546E) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36',
  androidWhatsApp: 'Mozilla/5.0 (Linux; Android 13; RMX3630 Build/TP1A.220905.001; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/131.0.0.0 Mobile Safari/537.36 WhatsApp/2.24.1',
  iosFacebook: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 [FBAN/FBIOS;FBAV/470.0.0.40.104]',
  instagram: 'Mozilla/5.0 (Linux; Android 14; Pixel 8; wv) AppleWebKit/537.36 Chrome/131 Mobile Safari/537.36 Instagram 350.0.0.0',
  androidWebView: 'Mozilla/5.0 (Linux; Android 12; V2120; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/120.0 Mobile Safari/537.36',
  desktop: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
};

describe('install detection', () => {
  it('platform', () => {
    expect(platformOf(UA.iosSafari)).toBe('iphone');
    expect(platformOf(UA.androidChrome)).toBe('android');
    expect(platformOf(UA.desktop)).toBe('other');
  });
  it('normal browsers are not in-app', () => {
    expect(inAppBrowser(UA.iosSafari)).toBeNull();
    expect(inAppBrowser(UA.androidChrome)).toBeNull();
    expect(inAppBrowser(UA.desktop)).toBeNull();
  });
  it('detects in-app browsers', () => {
    expect(inAppBrowser(UA.androidWhatsApp)).toBe('whatsapp');
    expect(inAppBrowser(UA.iosFacebook)).toBe('facebook');
    expect(inAppBrowser(UA.instagram)).toBe('instagram');
    expect(inAppBrowser(UA.androidWebView)).toBe('lain');
  });
});
