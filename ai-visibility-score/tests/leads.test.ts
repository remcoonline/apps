import { describe, expect, it, vi } from 'vitest';
import { buildPayload, cleanScanResult, deliverLead, normalizePhone, validateLead } from '../lib/leads';
import { scoreSite } from '../lib/scoring';
import { signResult, verifyResult } from '../lib/sign';
import { fixture, inputs } from './helpers';

const result = () => scoreSite(inputs({ html: fixture('bad.html') }), new Date('2026-12-04T12:00:00Z'));

describe('validateLead', () => {
  it('accepts name + email, phone optional', () => {
    const v = validateLead({ name: 'Ana Ruiz', email: 'Ana@Example.com ' });
    expect(v).toEqual({ ok: true, lead: { name: 'Ana Ruiz', email: 'ana@example.com', phone: null, sms_consent: false, language: 'en' } });
  });
  it('rejects bad input', () => {
    const v = validateLead({ name: '', email: 'nope', phone: '12' });
    expect(v).toEqual({ ok: false, errors: ['name', 'email', 'phone'] });
  });
  it('requires a phone when SMS consent is checked', () => {
    expect(validateLead({ name: 'A', email: 'a@b.co', sms_consent: true })).toEqual({ ok: false, errors: ['phoneForSms'] });
  });
  it('only accepts boolean true as consent', () => {
    const v = validateLead({ name: 'A', email: 'a@b.co', phone: '201-555-0100', sms_consent: 'true' });
    expect(v.ok && v.lead.sms_consent).toBe(false);
  });
  it('strips HTML from the name', () => {
    const v = validateLead({ name: '<b>Bob</b>', email: 'a@b.co' });
    expect(v.ok && v.lead.name).toBe('Bob');
  });
});

describe('normalizePhone', () => {
  it.each([
    ['(201) 555-0100', '+12015550100'],
    ['201.555.0100', '+12015550100'],
    ['1 201 555 0100', '+12015550100'],
    ['+52 55 1234 5678', '+525512345678'],
    ['555-0100', null],
    ['call me', null],
    ['', null],
  ])('%s → %s', (input, out) => expect(normalizePhone(input)).toBe(out));
});

describe('cleanScanResult', () => {
  it('round-trips a real result unchanged', () => {
    const r = result();
    expect(cleanScanResult(JSON.parse(JSON.stringify(r)))).toEqual(r);
  });
  it('recomputes the score instead of trusting the browser', () => {
    const r = { ...result(), score: 99, band: 'green' };
    const clean = cleanScanResult(r)!;
    expect(clean.score).toBe(result().score);
    expect(clean.band).toBe('red');
  });
  it('drops unknown checks and sanitizes evidence', () => {
    const r = result() as unknown as { checks: Record<string, unknown>[] };
    r.checks.push({ id: 'evil', status: 'pass' });
    r.checks[0].evidence = '<img src=x onerror=alert(1)>hi';
    const clean = cleanScanResult(r)!;
    expect(clean.checks.find((c) => (c.id as string) === 'evil')).toBeUndefined();
    expect(clean.checks[0].evidence).toBe('hi');
  });
  it('rejects garbage', () => {
    expect(cleanScanResult(null)).toBeNull();
    expect(cleanScanResult({ checks: [] })).toBeNull();
    expect(cleanScanResult({ ...result(), domain: 'bad domain<>' })).toBeNull();
  });
});

describe('signing', () => {
  it('verifies an untouched result and rejects a tampered one', () => {
    const r = result();
    const sig = signResult(r, 'secret')!;
    expect(verifyResult(cleanScanResult(JSON.parse(JSON.stringify(r)))!, sig, 'secret')).toBe(true);
    expect(verifyResult({ ...r, score: 100 }, sig, 'secret')).toBe(false);
    expect(verifyResult(r, sig, 'other-secret')).toBe(false);
    expect(verifyResult(r, 'abc', 'secret')).toBe(false);
  });
  it('returns null without a secret', () => {
    expect(signResult(result(), '')).toBeNull();
  });
});

describe('buildPayload', () => {
  it('has every field GoHighLevel needs', () => {
    const v = validateLead({ name: 'Ana María Ruiz', email: 'ana@x.com', phone: '2015550100', sms_consent: true, language: 'es' });
    if (!v.ok) throw new Error('invalid');
    const p = buildPayload(v.lead, result(), true, new Date('2026-12-04T12:00:00Z'));
    expect(p).toMatchObject({
      name: 'Ana María Ruiz',
      first_name: 'Ana',
      last_name: 'María Ruiz',
      email: 'ana@x.com',
      phone: '+12015550100',
      sms_consent: true,
      sms_consent_at: '2026-12-04T12:00:00.000Z',
      domain: 'example-realtor.com',
      band: 'red',
      tags: ['ai-score', 'band-red'],
      language: 'es',
      scan_verified: true,
    });
    expect(p.sms_consent_text).toContain('STOP');
    expect(p.top_fixes).toHaveLength(3);
    expect(p.top_fixes_text.startsWith('1. ')).toBe(true);
    expect(p.scan.checks).toHaveLength(22);
  });
  it('leaves consent fields empty when not checked', () => {
    const v = validateLead({ name: 'A', email: 'a@b.co' });
    if (!v.ok) throw new Error('invalid');
    const p = buildPayload(v.lead, result(), false);
    expect(p.sms_consent).toBe(false);
    expect(p.sms_consent_text).toBe('');
    expect(p.sms_consent_at).toBeNull();
  });
});

describe('deliverLead', () => {
  const v = validateLead({ name: 'A', email: 'a@b.co' });
  if (!v.ok) throw new Error('invalid');
  const payload = buildPayload(v.lead, result(), false);

  it('posts JSON to GHL and Zapier when both are set', async () => {
    const f = vi.fn(async () => new Response('ok', { status: 200 }));
    const out = await deliverLead(payload, { GHL_WEBHOOK_URL: 'https://ghl.test/hook', ZAPIER_WEBHOOK_URL: 'https://zap.test/hook' }, f);
    expect(out).toEqual([
      { target: 'ghl', ok: true, status: 200 },
      { target: 'zapier', ok: true, status: 200 },
    ]);
    const [url, init] = f.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://ghl.test/hook');
    expect(init.method).toBe('POST');
    expect(JSON.parse(init.body as string).tags).toEqual(['ai-score', 'band-red']);
  });
  it('skips Zapier when not set', async () => {
    const f = vi.fn(async () => new Response('ok'));
    const out = await deliverLead(payload, { GHL_WEBHOOK_URL: 'https://ghl.test/hook' }, f);
    expect(out.map((o) => o.target)).toEqual(['ghl']);
  });
  it('reports failures without throwing', async () => {
    const f = vi.fn(async () => {
      throw new Error('down');
    });
    expect(await deliverLead(payload, { GHL_WEBHOOK_URL: 'https://ghl.test/hook' }, f)).toEqual([{ target: 'ghl', ok: false }]);
  });
});
