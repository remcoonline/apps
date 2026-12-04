/**
 * Safe server-side fetcher used by the scanner.
 *  - 8s deadline per request (covers redirects + body)
 *  - follows at most 3 redirects, re-validating every hop
 *  - caps the body at 2 MB (after decompression)
 *  - connects only to public IPs (see makeSafeLookup in lib/ssrf.ts)
 */
import { Agent, fetch as undiciFetch } from 'undici';
import { ScanError } from './errors';
import { makeSafeLookup } from './ssrf';
import { assertFetchableUrl } from './url';

export const FETCH_LIMITS = {
  timeoutMs: 8_000,
  maxRedirects: 3,
  maxBytes: 2 * 1024 * 1024,
};

export const USER_AGENT =
  'Mozilla/5.0 (compatible; AIVisibilityScore/1.0; +https://aileadfinders.com/ai-visibility-score)';

export interface SafeResponse {
  url: string;
  status: number;
  contentType: string;
  body: string;
  truncated: boolean;
  redirects: number;
}

/** HTTP agent whose DNS lookup refuses private addresses on every connection. */
export function createAgent(lookup = makeSafeLookup()): Agent {
  return new Agent({
    connect: { lookup: lookup as never, timeout: FETCH_LIMITS.timeoutMs },
    headersTimeout: FETCH_LIMITS.timeoutMs,
    bodyTimeout: FETCH_LIMITS.timeoutMs,
    keepAliveTimeout: 4_000,
  });
}

const g = globalThis as unknown as { __aivsAgent?: Agent };
function agent(): Agent {
  g.__aivsAgent ??= createAgent();
  return g.__aivsAgent;
}

/** Map low-level network errors to friendly scan error codes. */
export function toScanError(err: unknown): ScanError {
  if (err instanceof ScanError) return err;
  const e = err as { name?: string; code?: string; cause?: { code?: string; name?: string; message?: string } };
  const code = e?.cause?.code || e?.code || '';
  const name = e?.cause?.name || e?.name || '';
  if (code === 'EBLOCKED') return new ScanError('blocked_address');
  if (code === 'ENOTFOUND' || code === 'EAI_AGAIN' || code === 'ENODATA') return new ScanError('dns_failed');
  if (
    name === 'AbortError' ||
    name === 'TimeoutError' ||
    /TIMEOUT/i.test(code) ||
    code === 'ETIMEDOUT'
  )
    return new ScanError('timeout');
  return new ScanError('unreachable', String(code || name || 'network error'));
}

async function readCapped(res: Response | import('undici').Response, maxBytes: number) {
  const body = res.body as ReadableStream<Uint8Array> | null;
  if (!body) return { text: '', truncated: false };
  const reader = body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  let truncated = false;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (total + value.byteLength > maxBytes) {
      chunks.push(value.subarray(0, maxBytes - total));
      total = maxBytes;
      truncated = true;
      await reader.cancel().catch(() => {});
      break;
    }
    chunks.push(value);
    total += value.byteLength;
  }
  const buf = new Uint8Array(total);
  let off = 0;
  for (const c of chunks) {
    buf.set(c, off);
    off += c.byteLength;
  }
  return { text: new TextDecoder('utf-8', { fatal: false }).decode(buf), truncated };
}

export type FetchImpl = typeof undiciFetch;

export async function safeFetch(
  input: string | URL,
  opts: { accept?: string; fetchImpl?: FetchImpl; dispatcher?: Agent; limits?: Partial<typeof FETCH_LIMITS> } = {},
): Promise<SafeResponse> {
  const limits = { ...FETCH_LIMITS, ...opts.limits };
  const doFetch = opts.fetchImpl ?? undiciFetch;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(new DOMException('timeout', 'TimeoutError')), limits.timeoutMs);
  let url = new URL(input);
  try {
    for (let redirects = 0; ; redirects++) {
      assertFetchableUrl(url);
      let res;
      try {
        res = await doFetch(url, {
          method: 'GET',
          redirect: 'manual',
          signal: controller.signal,
          dispatcher: opts.fetchImpl ? undefined : (opts.dispatcher ?? agent()),
          headers: {
            'user-agent': USER_AGENT,
            accept: opts.accept ?? 'text/html,application/xhtml+xml,text/plain;q=0.9,*/*;q=0.5',
            'accept-language': 'en-US,en;q=0.8,es;q=0.6',
          },
        });
      } catch (err) {
        if (controller.signal.aborted) throw new ScanError('timeout');
        throw toScanError(err);
      }

      if (res.status >= 300 && res.status < 400 && res.headers.get('location')) {
        await res.body?.cancel().catch(() => {});
        if (redirects >= limits.maxRedirects) throw new ScanError('unreachable', 'too many redirects');
        let next: URL;
        try {
          next = new URL(res.headers.get('location')!, url);
        } catch {
          throw new ScanError('unreachable', 'bad redirect');
        }
        url = next;
        continue;
      }

      const declared = Number(res.headers.get('content-length') || 0);
      let text = '';
      let truncated = false;
      if (declared > limits.maxBytes * 4) {
        // Way too big: don't bother downloading it.
        await res.body?.cancel().catch(() => {});
        truncated = true;
      } else {
        try {
          ({ text, truncated } = await readCapped(res, limits.maxBytes));
        } catch (err) {
          if (controller.signal.aborted) throw new ScanError('timeout');
          throw toScanError(err);
        }
      }
      return {
        url: url.toString(),
        status: res.status,
        contentType: res.headers.get('content-type') || '',
        body: text,
        truncated,
        redirects,
      };
    }
  } finally {
    clearTimeout(timer);
  }
}
