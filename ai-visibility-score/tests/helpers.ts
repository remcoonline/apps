import { readFileSync } from 'node:fs';
import path from 'node:path';
import type { CheckId, CheckResult, FetchedResource, ScanInputs } from '../lib/types';
import { runChecks } from '../lib/scoring';

export const fixture = (name: string) => readFileSync(path.join(__dirname, 'fixtures', name), 'utf8');

export const ORIGIN = 'https://example-realtor.com';

export const ok = (file: string, body: string): FetchedResource => ({ url: `${ORIGIN}/${file}`, status: 200, body });
export const status = (file: string, code: number, body = ''): FetchedResource => ({ url: `${ORIGIN}/${file}`, status: code, body });
export const netError = (file: string): FetchedResource => ({ url: `${ORIGIN}/${file}`, status: null, body: null, error: 'timeout' });

/** Defaults to the "good" fixture set; override any piece. */
export function inputs(over: Partial<ScanInputs> = {}): ScanInputs {
  return {
    finalUrl: `${ORIGIN}/`,
    html: fixture('good.html'),
    robots: ok('robots.txt', fixture('robots-allow-all.txt')),
    llms: ok('llms.txt', fixture('llms.txt')),
    sitemap: ok('sitemap.xml', fixture('sitemap.xml')),
    ...over,
  };
}

/** Wrap a body snippet in a minimal page. */
export const page = (body: string, head = '<title>Test</title>') =>
  `<!DOCTYPE html><html><head>${head}</head><body>${body}</body></html>`;

export function check(id: CheckId, over: Partial<ScanInputs> = {}): CheckResult {
  const c = runChecks(inputs(over)).find((r) => r.id === id);
  if (!c) throw new Error(`check ${id} missing`);
  return c;
}

export const words = (n: number) => Array.from({ length: n }, (_, i) => `word${i}`).join(' ');
