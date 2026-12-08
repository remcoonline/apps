import { describe, expect, it } from 'vitest';
import { ScanError } from '../lib/errors';
import { assertPublicHost, checkHostname, isBlockedIp, makeSafeLookup } from '../lib/ssrf';
import { normalizeInput } from '../lib/url';
import { RateLimiter, clientIp } from '../lib/rateLimit';
import { sanitizeEvidence } from '../lib/sanitize';

const code = (fn: () => unknown) => {
  try {
    fn();
  } catch (e) {
    return (e as ScanError).code;
  }
  return 'no-error';
};

describe('normalizeInput', () => {
  it.each([
    ['example.com', 'https://example.com/'],
    ['  Example.COM  ', 'https://example.com/'],
    ['www.example.com/contact?x=1#top', 'https://www.example.com/'],
    ['http://example.com/path', 'http://example.com/'],
    ['https://example.com:443/a', 'https://example.com/'],
    ['//example.com', 'https://example.com/'],
    ['example.com.', 'https://example.com/'],
    ['münchen.de', 'https://xn--mnchen-3ya.de/'],
  ])('%s → %s', (input, out) => {
    expect(normalizeInput(input).toString()).toBe(out);
  });

  it.each([
    ['', 'invalid_url'],
    ['not a url', 'invalid_url'],
    ['javascript:alert(1)', 'invalid_url'],
    ['file:///etc/passwd', 'invalid_url'],
    ['ftp://example.com', 'invalid_url'],
    ['data:text/html,hi', 'invalid_url'],
    ['https://user:pass@example.com', 'invalid_url'],
    ['intranet', 'blocked_address'],
    ['mysite', 'invalid_url'],
    ['localhost', 'blocked_address'],
    ['http://localhost:3000', 'blocked_address'],
    ['foo.localhost', 'blocked_address'],
    ['printer.local', 'blocked_address'],
    ['db.internal', 'blocked_address'],
    ['127.0.0.1', 'blocked_address'],
    ['http://10.0.0.5', 'blocked_address'],
    ['192.168.1.1', 'blocked_address'],
    ['169.254.169.254', 'blocked_address'],
    ['http://[::1]/', 'blocked_address'],
    ['http://2130706433/', 'blocked_address'],
    ['http://0x7f.1/', 'blocked_address'],
    ['http://0/', 'blocked_address'],
    ['example.com:8080', 'blocked_address'],
    ['example.com:22', 'blocked_address'],
  ])('rejects %s (%s)', (input, expected) => {
    expect(code(() => normalizeInput(input))).toBe(expected);
  });

  it('rejects non-strings', () => {
    expect(code(() => normalizeInput(42))).toBe('invalid_url');
    expect(code(() => normalizeInput(undefined))).toBe('invalid_url');
  });
});

describe('isBlockedIp', () => {
  it.each([
    '127.0.0.1', '10.1.2.3', '172.16.0.1', '172.31.255.255', '192.168.0.1', '169.254.169.254',
    '100.64.0.1', '0.0.0.0', '224.0.0.1', '255.255.255.255', '198.18.0.1', '192.0.2.1',
    '::1', '::', 'fe80::1', 'fc00::1', 'fd12:3456::1', '::ffff:127.0.0.1', '::ffff:7f00:1',
    '::ffff:10.0.0.1', '64:ff9b::a00:1', '2001:db8::1', 'ff02::1', 'not-an-ip',
  ])('blocks %s', (ip) => expect(isBlockedIp(ip)).toBe(true));

  it.each(['8.8.8.8', '1.1.1.1', '172.32.0.1', '151.101.1.69', '2606:4700:4700::1111', '2a00:1450:4001::200e'])(
    'allows %s',
    (ip) => expect(isBlockedIp(ip)).toBe(false),
  );
});

describe('checkHostname', () => {
  it('accepts normal domains', () => {
    expect(() => checkHostname('www.realtor-site.com')).not.toThrow();
    expect(() => checkHostname('sub.domain.co.uk')).not.toThrow();
  });
  it('rejects bad labels', () => {
    expect(code(() => checkHostname('-bad-.com'))).toBe('invalid_url');
    expect(code(() => checkHostname('example.123'))).toBe('invalid_url');
  });
});

describe('DNS checks', () => {
  it('assertPublicHost rejects a name that resolves to a private IP', async () => {
    await expect(assertPublicHost('evil.com', async () => [{ address: '10.0.0.1', family: 4 }])).rejects.toMatchObject({
      code: 'blocked_address',
    });
  });
  it('assertPublicHost rejects when ANY address is private', async () => {
    const res = async () => [
      { address: '93.184.216.34', family: 4 },
      { address: '::1', family: 6 },
    ];
    await expect(assertPublicHost('mixed.com', res)).rejects.toMatchObject({ code: 'blocked_address' });
  });
  it('assertPublicHost reports DNS failures', async () => {
    await expect(
      assertPublicHost('nope.com', async () => {
        throw new Error('ENOTFOUND');
      }),
    ).rejects.toMatchObject({ code: 'dns_failed' });
  });
  it('assertPublicHost passes public addresses', async () => {
    await expect(assertPublicHost('ok.com', async () => [{ address: '93.184.216.34', family: 4 }])).resolves.toEqual(['93.184.216.34']);
  });

  it('safe lookup refuses private addresses at connect time (DNS rebinding)', async () => {
    const lookup = makeSafeLookup((_h, _o, cb) => cb(null, [{ address: '127.0.0.1', family: 4 }]));
    const err = await new Promise((resolve) => lookup('rebind.com', {}, (e) => resolve(e)));
    expect((err as NodeJS.ErrnoException).code).toBe('EBLOCKED');
  });
  it('safe lookup returns public addresses in both callback shapes', async () => {
    const lookup = makeSafeLookup((_h, _o, cb) => cb(null, [{ address: '93.184.216.34', family: 4 }]));
    const single = await new Promise((resolve) => lookup('ok.com', {}, (_e, a, f) => resolve([a, f])));
    expect(single).toEqual(['93.184.216.34', 4]);
    const all = await new Promise((resolve) => lookup('ok.com', { all: true }, (_e, a) => resolve(a)));
    expect(all).toEqual([{ address: '93.184.216.34', family: 4 }]);
  });
});

describe('RateLimiter', () => {
  it('allows 10 per hour per IP, then blocks with retry-after', () => {
    const rl = new RateLimiter(10, 3600_000);
    const t0 = 1_000_000;
    for (let i = 0; i < 10; i++) expect(rl.check('1.2.3.4', t0 + i).allowed).toBe(true);
    const blocked = rl.check('1.2.3.4', t0 + 100);
    expect(blocked.allowed).toBe(false);
    expect(blocked.retryAfterSec).toBeGreaterThan(3500);
    expect(rl.check('5.6.7.8', t0 + 100).allowed).toBe(true);
  });
  it('frees slots after the window passes', () => {
    const rl = new RateLimiter(2, 1000);
    expect(rl.check('a', 0).allowed).toBe(true);
    expect(rl.check('a', 1).allowed).toBe(true);
    expect(rl.check('a', 2).allowed).toBe(false);
    expect(rl.check('a', 1001).allowed).toBe(true);
  });
  it('reads the client IP from proxy headers', () => {
    expect(clientIp(new Headers({ 'x-forwarded-for': '9.9.9.9, 10.0.0.1' }))).toBe('9.9.9.9');
    expect(clientIp(new Headers({ 'x-real-ip': '8.8.8.8', 'x-forwarded-for': '1.1.1.1' }))).toBe('8.8.8.8');
    expect(clientIp(new Headers())).toBe('unknown');
  });
});

describe('sanitizeEvidence', () => {
  it('strips tags, brackets and control characters', () => {
    expect(sanitizeEvidence('<script>alert(1)</script>Hi\u0000 <b>there</b>')).toBe('alert(1) Hi there');
    expect(sanitizeEvidence('a < b > c')).toBe('a c');
    expect(sanitizeEvidence('price < 300')).toBe('price 300');
    expect(sanitizeEvidence('line break')).toBe('line break');
  });
  it('caps length', () => {
    const s = sanitizeEvidence('x'.repeat(1000));
    expect(s.length).toBeLessThanOrEqual(220);
    expect(s.endsWith('…')).toBe(true);
  });
  it('handles null/undefined/numbers', () => {
    expect(sanitizeEvidence(null)).toBe('');
    expect(sanitizeEvidence(undefined)).toBe('');
    expect(sanitizeEvidence(42)).toBe('42');
  });
});
