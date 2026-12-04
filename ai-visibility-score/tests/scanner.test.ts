import { describe, expect, it } from 'vitest';
import { ScanError } from '../lib/errors';
import { runScan, type ScanDeps } from '../lib/scanner';
import type { SafeResponse } from '../lib/fetcher';
import { fixture } from './helpers';

type Route = Partial<SafeResponse> | ScanError;

function deps(routes: Record<string, Route>, calls: string[] = []): ScanDeps {
  return {
    resolveHost: async () => ['93.184.216.34'],
    fetch: async (u) => {
      const url = u.toString();
      calls.push(url);
      const r = routes[url];
      if (!r) return { url, status: 404, body: 'Not found', contentType: 'text/plain', truncated: false, redirects: 0 };
      if (r instanceof ScanError) throw r;
      return { url, status: 200, body: '', contentType: 'text/html', truncated: false, redirects: 0, ...r };
    },
  };
}

describe('runScan', () => {
  it('scans a full site and reports progress steps', async () => {
    const steps: string[] = [];
    const result = await runScan(
      'Example-Realtor.com/some/page',
      (s) => steps.push(s),
      deps({
        'https://example-realtor.com/': { body: fixture('good.html') },
        'https://example-realtor.com/robots.txt': { body: fixture('robots-allow-all.txt'), contentType: 'text/plain' },
        'https://example-realtor.com/llms.txt': { body: fixture('llms.txt'), contentType: 'text/plain' },
        'https://example-realtor.com/sitemap.xml': { body: fixture('sitemap.xml'), contentType: 'application/xml' },
      }),
    );
    expect(result.score).toBe(100);
    expect(result.domain).toBe('example-realtor.com');
    expect(steps[0]).toBe('homepage');
    expect(steps.at(-1)).toBe('scoring');
    expect(new Set(steps)).toEqual(new Set(['homepage', 'robots', 'llms', 'sitemap', 'scoring']));
  });

  it('uses the final URL after redirects for the other files', async () => {
    const calls: string[] = [];
    await runScan(
      'site.com',
      undefined,
      deps(
        {
          'https://site.com/': { url: 'https://www.site.com/', body: fixture('bad.html') },
        },
        calls,
      ),
    );
    expect(calls).toContain('https://www.site.com/robots.txt');
    expect(calls).toContain('https://www.site.com/llms.txt');
  });

  it('falls back to the robots.txt Sitemap: entry', async () => {
    const r = await runScan(
      'site.com',
      undefined,
      deps({
        'https://site.com/': { body: fixture('good.html') },
        'https://site.com/robots.txt': { body: 'User-agent: *\nDisallow:\nSitemap: https://site.com/sitemap_index.xml' },
        'https://site.com/sitemap_index.xml': { body: '<sitemapindex><sitemap><loc>x</loc></sitemap></sitemapindex>' },
      }),
    );
    const sm = r.checks.find((c) => c.id === 'sitemap')!;
    expect(sm.status).toBe('pass');
    expect(sm.evidence).toContain('sitemap_index.xml');
  });

  it('falls back to http when https cannot connect', async () => {
    const r = await runScan(
      'old-site.com',
      undefined,
      deps({
        'https://old-site.com/': new ScanError('unreachable'),
        'http://old-site.com/': { body: fixture('bad.html') },
      }),
    );
    expect(r.checks.find((c) => c.id === 'https')!.status).toBe('fail');
  });

  it('marks side files as unknown when they time out', async () => {
    const r = await runScan(
      'site.com',
      undefined,
      deps({
        'https://site.com/': { body: fixture('good.html') },
        'https://site.com/robots.txt': new ScanError('timeout'),
        'https://site.com/llms.txt': new ScanError('timeout'),
        'https://site.com/sitemap.xml': new ScanError('timeout'),
      }),
    );
    expect(r.checks.filter((c) => c.status === 'unknown').map((c) => c.id)).toEqual([
      'crawler_gptbot',
      'crawler_oai_searchbot',
      'crawler_claudebot',
      'crawler_perplexitybot',
      'crawler_google_extended',
      'llms_txt',
      'sitemap',
    ]);
  });

  it.each([
    ['homepage timeout', { 'https://site.com/': new ScanError('timeout') }, 'timeout'],
    ['homepage 403', { 'https://site.com/': { status: 403, body: 'denied' } }, 'site_blocked'],
    ['homepage 500', { 'https://site.com/': { status: 500, body: 'oops' } }, 'site_blocked'],
    ['not html', { 'https://site.com/': { contentType: 'image/png', body: '\u0089PNG' } }, 'not_html'],
  ] as const)('friendly error: %s', async (_name, routes, expected) => {
    await expect(runScan('site.com', undefined, deps(routes as Record<string, Route>))).rejects.toMatchObject({ code: expected });
  });

  it('rejects private targets before fetching', async () => {
    const calls: string[] = [];
    await expect(runScan('192.168.0.1', undefined, deps({}, calls))).rejects.toMatchObject({ code: 'blocked_address' });
    expect(calls).toEqual([]);
  });

  it('propagates DNS failures', async () => {
    const d = deps({});
    d.resolveHost = async () => {
      throw new ScanError('dns_failed');
    };
    await expect(runScan('nope-nope.com', undefined, d)).rejects.toMatchObject({ code: 'dns_failed' });
  });
});
