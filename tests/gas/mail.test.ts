import { describe, it, expect } from 'vitest';
import { loadGas } from './load';

const g = loadGas(['Mail.gs.js'], { console: { error: () => {}, log: () => {} } });
const msg = { to: 'ali@gmail.com', subject: 'S', body: 'B' };

function env(o: { key?: string; sender?: string; code?: number; text?: string; quota?: number } = {}) {
  const calls = { fetch: [] as any[], mail: [] as any[] };
  return {
    calls,
    e: {
      brevoKey: o.key ?? null,
      brevoSender: o.sender ?? null,
      fetch: (url: string, opts: any) => { calls.fetch.push({ url, opts }); return { code: o.code ?? 201, text: o.text ?? '{}' }; },
      mailQuota: () => o.quota ?? 100,
      mailSend: (m: any) => calls.mail.push(m),
    },
  };
}

describe('deliverEmail_', () => {
  it('uses Brevo when the key and sender are set', () => {
    const { e, calls } = env({ key: 'k', sender: 'admin@hdm.my' });
    expect(g.deliverEmail_(msg, e)).toBe('sent');
    expect(calls.mail).toHaveLength(0);
    const body = JSON.parse(calls.fetch[0].opts.payload);
    expect(calls.fetch[0].url).toBe('https://api.brevo.com/v3/smtp/email');
    expect(calls.fetch[0].opts.headers['api-key']).toBe('k');
    expect(body).toMatchObject({ sender: { email: 'admin@hdm.my' }, to: [{ email: 'ali@gmail.com' }], subject: 'S', textContent: 'B' });
  });
  it('without Brevo settings, sends with Gmail', () => {
    const { e, calls } = env();
    expect(g.deliverEmail_(msg, e)).toBe('sent');
    expect(calls.fetch).toHaveLength(0);
    expect(calls.mail[0]).toMatchObject({ to: 'ali@gmail.com', subject: 'S' });
  });
  it('Brevo out of quota -> Gmail fallback', () => {
    const { e, calls } = env({ key: 'k', sender: 's@x.my', code: 402 });
    expect(g.deliverEmail_(msg, e)).toBe('sent');
    expect(calls.mail).toHaveLength(1);
  });
  it('every channel out of quota -> later (stays pending)', () => {
    expect(g.deliverEmail_(msg, env({ key: 'k', sender: 's@x.my', code: 429, quota: 3 }).e)).toBe('later');
    expect(g.deliverEmail_(msg, env({ quota: 5 }).e)).toBe('later');
  });
  it('a bad recipient is a permanent failure', () => {
    const { e } = env({ key: 'k', sender: 's@x.my', code: 400, text: '{"message":"email is not valid in to"}' });
    expect(() => g.deliverEmail_(msg, e)).toThrow(/Brevo HTTP 400/);
  });
});
