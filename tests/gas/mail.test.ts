import { describe, it, expect } from 'vitest';
import { loadGas } from './load';

const g = loadGas(['Mail.gs.js'], { console: { error: () => {}, log: () => {} } });
const msg = { to: 'ali@gmail.com', subject: 'S', body: 'B' };

function env(o: { key?: string; sender?: string; mj?: boolean; code?: number; text?: string; quota?: number } = {}) {
  const calls = { fetch: [] as any[], mail: [] as any[] };
  return {
    calls,
    e: {
      brevoKey: o.key ?? null,
      brevoSender: o.sender ?? null,
      mjKey: o.mj ? 'mk' : null,
      mjSecret: o.mj ? 'ms' : null,
      mjSender: o.mj ? 'admin@hdm.my' : null,
      b64: (s: string) => Buffer.from(s).toString('base64'),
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
  it('uses Mailjet when its keys and sender are set', () => {
    const { e, calls } = env({ mj: true, code: 200, text: '{"Messages":[{"Status":"success"}]}' });
    expect(g.deliverEmail_(msg, e)).toBe('sent');
    expect(calls.fetch[0].url).toBe('https://api.mailjet.com/v3.1/send');
    expect(calls.fetch[0].opts.headers.Authorization).toBe('Basic ' + Buffer.from('mk:ms').toString('base64'));
    expect(JSON.parse(calls.fetch[0].opts.payload).Messages[0]).toMatchObject({ From: { Email: 'admin@hdm.my' }, To: [{ Email: 'ali@gmail.com' }], TextPart: 'B' });
    expect(calls.mail).toHaveLength(0);
  });
  it('Mailjet error status or quota -> Gmail fallback', () => {
    const a = env({ mj: true, code: 200, text: '{"Messages":[{"Status":"error","Errors":[{"ErrorCode":"mj-0004"}]}]}' });
    expect(g.deliverEmail_(msg, a.e)).toBe('sent');
    expect(a.calls.mail).toHaveLength(1);
    const b = env({ mj: true, code: 429, quota: 2 });
    expect(g.deliverEmail_(msg, b.e)).toBe('later');
  });
});

describe('password reset email', () => {
  const m = loadGas(['Mail.gs.js'], { console: { error: () => {}, log: () => {} }, SUPPORT_WA: '60134417042' });
  it('carries the link from the queue item; refuses an item without one', () => {
    const r = m.renderEmail({ kind: 'password_reset', body: 'https://hdm-prod.firebaseapp.com/__/auth/action?oobCode=X' });
    expect(r.subject).toMatch(/kata laluan/i);
    expect(r.body).toContain('oobCode=X');
    expect(() => m.renderEmail({ kind: 'password_reset' })).toThrow();
  });
});
