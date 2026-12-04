/**
 * Orchestrates one scan: validate → resolve DNS → fetch homepage →
 * fetch robots/llms/sitemap in parallel → score.
 */
import { ScanError } from './errors';
import { safeFetch, type SafeResponse } from './fetcher';
import { parseRobots } from './robots';
import { classifyResource, scoreSite } from './scoring';
import { assertPublicHost } from './ssrf';
import type { FetchedResource, ScanResult, StepId } from './types';
import { normalizeInput } from './url';

export interface ScanDeps {
  fetch: (url: string | URL, opts?: { accept?: string }) => Promise<SafeResponse>;
  resolveHost: (hostname: string) => Promise<unknown>;
}

const defaultDeps: ScanDeps = {
  fetch: (url, opts) => safeFetch(url, opts),
  resolveHost: (h) => assertPublicHost(h),
};

export const STEPS: StepId[] = ['homepage', 'robots', 'llms', 'sitemap', 'scoring'];

async function fetchResource(deps: ScanDeps, url: string, accept: string): Promise<FetchedResource> {
  try {
    const r = await deps.fetch(url, { accept });
    return { url: r.url, status: r.status, body: r.body };
  } catch (err) {
    const code = err instanceof ScanError ? err.code : 'unreachable';
    return { url, status: null, body: null, error: code === 'timeout' ? 'timed out' : 'could not connect' };
  }
}

const isSitemapXml = (r: FetchedResource) => classifyResource(r) === 'ok' && /<(urlset|sitemapindex)\b/i.test(r.body || '');

export async function runScan(
  rawInput: unknown,
  onStep: (step: StepId) => void = () => {},
  deps: ScanDeps = defaultDeps,
): Promise<ScanResult> {
  const start = normalizeInput(rawInput);
  await deps.resolveHost(start.hostname);

  // Homepage (https first; fall back to http only if https can't connect at all)
  let home: SafeResponse;
  try {
    home = await deps.fetch(start);
  } catch (err) {
    if (start.protocol === 'https:' && err instanceof ScanError && err.code === 'unreachable') {
      home = await deps.fetch(new URL(`http://${start.host}/`));
    } else {
      throw err;
    }
  }
  if (home.status >= 400) throw new ScanError('site_blocked', `homepage HTTP ${home.status}`);
  const looksHtml = /html|xml/i.test(home.contentType) || /<(html|body|head|!doctype)/i.test(home.body.slice(0, 2000));
  if (!looksHtml || !home.body.trim()) throw new ScanError('not_html');
  onStep('homepage');

  const origin = new URL(home.url).origin;
  const robotsP = fetchResource(deps, `${origin}/robots.txt`, 'text/plain,*/*;q=0.5').then((r) => (onStep('robots'), r));
  const llmsP = fetchResource(deps, `${origin}/llms.txt`, 'text/plain,text/markdown,*/*;q=0.5').then((r) => (onStep('llms'), r));
  const sitemapP = fetchResource(deps, `${origin}/sitemap.xml`, 'application/xml,text/xml,*/*;q=0.5');
  const [robots, llms, firstSitemap] = await Promise.all([robotsP, llmsP, sitemapP]);

  // If /sitemap.xml isn't there, try the first Sitemap: listed in robots.txt
  let sitemap = firstSitemap;
  if (!isSitemapXml(sitemap) && classifyResource(robots) === 'ok' && robots.body) {
    const listed = parseRobots(robots.body).sitemaps.find((s) => {
      try {
        const u = new URL(s);
        return (u.protocol === 'https:' || u.protocol === 'http:') && u.toString() !== `${origin}/sitemap.xml`;
      } catch {
        return false;
      }
    });
    if (listed) {
      const alt = await fetchResource(deps, listed, 'application/xml,text/xml,*/*;q=0.5');
      if (isSitemapXml(alt) || classifyResource(sitemap) === 'unknown') sitemap = alt;
    }
  }
  onStep('sitemap');

  const result = scoreSite({ finalUrl: home.url, html: home.body, robots, llms, sitemap });
  onStep('scoring');
  return result;
}
