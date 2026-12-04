import { describe, expect, it } from 'vitest';
import { safeFetch, toScanError, type FetchImpl } from '../lib/fetcher';

type Handler = (url: URL, init: { signal?: AbortSignal; headers?: Record<string, string> }) => Promise<Response>;
const impl = (h: Handler) => h as unknown as FetchImpl;

const redirect = (to: string) => new Response(null, { status: 301, headers: { location: to } });
const html = (body: string, status = 200) => new Response(body, { status, headers: { 'content-type': 'text/html' } });

describe('safeFetch', () => {
  it('returns status, body and final URL', async () => {
    const r = await safeFetch('https://site.com/', { fetchImpl: impl(async () => html('<h1>Hi</h1>')) });
    expect(r).toMatchObject({ status: 200, body: '<h1>Hi</h1>', url: 'https://site.com/', redirects: 0, truncated: false });
  });

  it('sends our user agent', async () => {
    let ua = '';
    await safeFetch('https://site.com/', {
      fetchImpl: impl(async (_u, init) => {
        ua = init.headers?.['user-agent'] || '';
        return html('ok');
      }),
    });
    expect(ua).toContain('AIVisibilityScore');
  });

  it('follows up to 3 redirects', async () => {
    const hops: Record<string, Response | (() => Response)> = {};
    const r = await safeFetch('http://site.com/', {
      fetchImpl: impl(async (u) => {
        const map: Record<string, () => Response> = {
          'http://site.com/': () => redirect('https://site.com/'),
          'https://site.com/': () => redirect('https://www.site.com/'),
          'https://www.site.com/': () => redirect('/home'),
          'https://www.site.com/home': () => html('done'),
        };
        void hops;
        return map[u.toString()]();
      }),
    });
    expect(r.url).toBe('https://www.site.com/home');
    expect(r.redirects).toBe(3);
  });

  it('stops after 3 redirects', async () => {
    let n = 0;
    await expect(
      safeFetch('https://site.com/', { fetchImpl: impl(async () => redirect(`https://site.com/${++n}`)) }),
    ).rejects.toMatchObject({ code: 'unreachable' });
    expect(n).toBe(4);
  });

  it('blocks redirects to private addresses', async () => {
    await expect(
      safeFetch('https://site.com/', { fetchImpl: impl(async () => redirect('http://169.254.169.254/latest/meta-data')) }),
    ).rejects.toMatchObject({ code: 'blocked_address' });
    await expect(
      safeFetch('https://site.com/', { fetchImpl: impl(async () => redirect('http://localhost/')) }),
    ).rejects.toMatchObject({ code: 'blocked_address' });
  });

  it('blocks redirects to non-http schemes', async () => {
    await expect(
      safeFetch('https://site.com/', { fetchImpl: impl(async () => redirect('file:///etc/passwd')) }),
    ).rejects.toMatchObject({ code: 'invalid_url' });
  });

  it('caps the body size', async () => {
    const r = await safeFetch('https://site.com/', {
      fetchImpl: impl(async () => html('a'.repeat(5000))),
      limits: { maxBytes: 1000 },
    });
    expect(r.body.length).toBe(1000);
    expect(r.truncated).toBe(true);
  });

  it('times out slow sites', async () => {
    const slow = impl(
      (_u, init) =>
        new Promise((_, reject) => init.signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')))),
    );
    await expect(safeFetch('https://site.com/', { fetchImpl: slow, limits: { timeoutMs: 50 } })).rejects.toMatchObject({
      code: 'timeout',
    });
  });

  it('refuses to start on a private URL', async () => {
    await expect(safeFetch('http://127.0.0.1/', { fetchImpl: impl(async () => html('x')) })).rejects.toMatchObject({
      code: 'blocked_address',
    });
  });
});

describe('toScanError', () => {
  it('maps network error codes', () => {
    expect(toScanError({ cause: { code: 'ENOTFOUND' } }).code).toBe('dns_failed');
    expect(toScanError({ cause: { code: 'EBLOCKED' } }).code).toBe('blocked_address');
    expect(toScanError({ cause: { code: 'UND_ERR_CONNECT_TIMEOUT' } }).code).toBe('timeout');
    expect(toScanError({ name: 'AbortError' }).code).toBe('timeout');
    expect(toScanError({ cause: { code: 'ECONNREFUSED' } }).code).toBe('unreachable');
  });
});

describe('real network guard (no mocks)', () => {
  it('the default HTTP client refuses a hostname that resolves to loopback', async () => {
    // localhost is caught by the hostname check before DNS even runs
    await expect(safeFetch('http://localhost/')).rejects.toMatchObject({ code: 'blocked_address' });
  });
});

describe('real undici client + safe lookup (DNS rebinding)', () => {
  it('refuses to connect when a public-looking name resolves to a private IP', async () => {
    const { createAgent } = await import('../lib/fetcher');
    const { makeSafeLookup } = await import('../lib/ssrf');
    let lookedUp = '';
    const dispatcher = createAgent(
      makeSafeLookup((host, _o, cb) => {
        lookedUp = host;
        cb(null, [{ address: '127.0.0.1', family: 4 }]);
      }),
    );
    await expect(safeFetch('http://rebind-attack.com/', { dispatcher })).rejects.toMatchObject({ code: 'blocked_address' });
    expect(lookedUp).toBe('rebind-attack.com');
    await dispatcher.close();
  });
});
