import { afterEach, describe, expect, it, vi } from 'vitest';
import { POST as scanPOST } from '../app/api/scan/route';
import { POST as leadPOST } from '../app/api/lead/route';
import { scoreSite } from '../lib/scoring';
import { signResult } from '../lib/sign';
import { fixture, inputs } from './helpers';

let ipCounter = 0;
const req = (path: string, body: unknown, headers: Record<string, string> = {}) =>
  new Request(`http://localhost:3000${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', host: 'localhost:3000', 'x-forwarded-for': headers.ip ?? `10.9.0.${++ipCounter}`, ...headers },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe('POST /api/scan', () => {
  it('400 for invalid or private URLs, without streaming', async () => {
    let r = await scanPOST(req('/api/scan', { url: 'file:///etc/passwd' }));
    expect(r.status).toBe(400);
    expect(await r.json()).toEqual({ error: 'invalid_url' });
    r = await scanPOST(req('/api/scan', { url: '10.0.0.1' }));
    expect(await r.json()).toEqual({ error: 'blocked_address' });
    r = await scanPOST(req('/api/scan', 'not json'));
    expect(r.status).toBe(400);
  });

  it('403 for cross-site browser requests', async () => {
    const r = await scanPOST(req('/api/scan', { url: 'example.com' }, { origin: 'https://evil.example.net' }));
    expect(r.status).toBe(403);
  });

  it('rate limits to 10 scans per IP per hour', async () => {
    const ip = '203.0.113.77';
    const statuses: number[] = [];
    for (let i = 0; i < 11; i++) {
      // a DNS-failing host keeps the test offline; it still counts against the limit
      const r = await scanPOST(req('/api/scan', { url: 'does-not-exist.zzqtest' }, { ip }));
      statuses.push(r.status);
      await r.text();
    }
    expect(statuses.slice(0, 10).every((s) => s === 200)).toBe(true);
    expect(statuses[10]).toBe(429);
  });

  it('streams a friendly error event when the site cannot be reached', async () => {
    const r = await scanPOST(req('/api/scan', { url: 'no-such-host.zzqtest' }));
    expect(r.headers.get('content-type')).toContain('ndjson');
    const lines = (await r.text()).trim().split('\n').map((l) => JSON.parse(l));
    expect(lines.at(-1)).toEqual({ type: 'error', code: 'dns_failed' });
  });
});

describe('POST /api/lead', () => {
  const result = scoreSite(inputs({ html: fixture('bad.html') }));
  const lead = { name: 'Ana Ruiz', email: 'ana@example.org', phone: '(201) 555-0100', sms_consent: true, language: 'es' };

  it('delivers the payload to GHL and Zapier', async () => {
    vi.stubEnv('GHL_WEBHOOK_URL', 'https://hooks.ghl.test/abc');
    vi.stubEnv('ZAPIER_WEBHOOK_URL', 'https://hooks.zapier.test/xyz');
    vi.stubEnv('SCAN_SIGNING_SECRET', 's3cret');
    const calls: { url: string; body: Record<string, unknown> }[] = [];
    vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
      calls.push({ url, body: JSON.parse(init.body as string) });
      return new Response('{}', { status: 200 });
    });
    const r = await leadPOST(req('/api/lead', { ...lead, result, signature: signResult(result, 's3cret') }));
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({ ok: true, delivered: true });
    expect(calls.map((c) => c.url)).toEqual(['https://hooks.ghl.test/abc', 'https://hooks.zapier.test/xyz']);
    expect(calls[0].body).toMatchObject({
      name: 'Ana Ruiz',
      email: 'ana@example.org',
      phone: '+12015550100',
      sms_consent: true,
      domain: 'example-realtor.com',
      score: result.score,
      band: result.band,
      tags: ['ai-score', `band-${result.band}`],
      scan_verified: true,
    });
    expect((calls[0].body.top_fixes as string[]).length).toBe(3);
  });

  it('rejects a forged score when signing is on', async () => {
    vi.stubEnv('GHL_WEBHOOK_URL', 'https://hooks.ghl.test/abc');
    vi.stubEnv('SCAN_SIGNING_SECRET', 's3cret');
    const forged = { ...result, checks: result.checks.map((c) => ({ ...c, status: 'pass' })) };
    const r = await leadPOST(req('/api/lead', { ...lead, result: forged, signature: signResult(result, 's3cret') }));
    expect(r.status).toBe(400);
  });

  it('422 with field errors for bad input', async () => {
    const r = await leadPOST(req('/api/lead', { name: '', email: 'x', result }));
    expect(r.status).toBe(422);
    expect(await r.json()).toEqual({ error: 'invalid', fields: ['name', 'email'] });
  });

  it('silently accepts honeypot submissions without delivering', async () => {
    const f = vi.fn();
    vi.stubGlobal('fetch', f);
    vi.stubEnv('GHL_WEBHOOK_URL', 'https://hooks.ghl.test/abc');
    const r = await leadPOST(req('/api/lead', { ...lead, website: 'http://spam.biz', result }));
    expect(r.status).toBe(200);
    expect(f).not.toHaveBeenCalled();
  });

  it('502 when the webhook fails', async () => {
    vi.stubEnv('GHL_WEBHOOK_URL', 'https://hooks.ghl.test/abc');
    vi.stubEnv('SCAN_SIGNING_SECRET', '');
    vi.stubGlobal('fetch', async () => new Response('nope', { status: 500 }));
    const r = await leadPOST(req('/api/lead', { ...lead, result }));
    expect(r.status).toBe(502);
  });
});
