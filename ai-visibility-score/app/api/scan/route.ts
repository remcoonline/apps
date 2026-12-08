import { ScanError } from '@/lib/errors';
import { isCrossOrigin, json, readJson } from '@/lib/http';
import { SCAN_LIMIT, clientIp, limiter } from '@/lib/rateLimit';
import { STEPS, runScan } from '@/lib/scanner';
import { signResult } from '@/lib/sign';
import type { ScanStreamEvent } from '@/lib/types';
import { normalizeInput } from '@/lib/url';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 30;

/**
 * POST /api/scan  { "url": "example.com" }
 * Responds with newline-delimited JSON (one event per line):
 *   {"type":"step","step":"homepage","done":1,"total":5}
 *   {"type":"result","result":{...},"signature":"..."}
 *   {"type":"error","code":"timeout"}
 * Input and rate-limit problems are returned up front as plain JSON 4xx.
 */
export async function POST(req: Request) {
  if (isCrossOrigin(req)) return json({ error: 'forbidden' }, 403);

  const body = await readJson(req, 4096);
  if (!body) return json({ error: 'invalid_url' }, 400);

  try {
    normalizeInput(body.url);
  } catch (err) {
    return json({ error: err instanceof ScanError ? err.code : 'invalid_url' }, 400);
  }

  const rl = limiter('scan', SCAN_LIMIT.perHour, SCAN_LIMIT.windowMs).check(clientIp(req.headers));
  if (!rl.allowed) {
    return json({ error: 'rate_limited' }, 429, { 'retry-after': String(rl.retryAfterSec) });
  }

  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (e: ScanStreamEvent) => controller.enqueue(encoder.encode(JSON.stringify(e) + '\n'));
      let done = 0;
      try {
        const result = await runScan(body.url, (step) => send({ type: 'step', step, done: ++done, total: STEPS.length }));
        send({ type: 'result', result, signature: signResult(result) });
      } catch (err) {
        const code = err instanceof ScanError ? err.code : 'server_error';
        if (!(err instanceof ScanError)) console.error('[scan] unexpected error', err);
        send({ type: 'error', code });
      } finally {
        controller.close();
      }
    },
  });

  return new Response(stream, {
    status: 200,
    headers: {
      'content-type': 'application/x-ndjson; charset=utf-8',
      'cache-control': 'no-store',
      'x-accel-buffering': 'no',
      'x-ratelimit-remaining': String(rl.remaining),
    },
  });
}
