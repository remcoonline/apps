'use client';
import type { ScanErrorCode, ScanResult, ScanStreamEvent, StepId } from './types';

export class ClientScanError extends Error {
  constructor(public code: ScanErrorCode) {
    super(code);
  }
}

const KNOWN: ScanErrorCode[] = [
  'invalid_url', 'blocked_address', 'dns_failed', 'timeout', 'unreachable',
  'site_blocked', 'not_html', 'rate_limited', 'server_error',
];
const asCode = (c: unknown): ScanErrorCode => (KNOWN.includes(c as ScanErrorCode) ? (c as ScanErrorCode) : 'server_error');

/** Calls /api/scan and reads the NDJSON progress stream. */
export async function streamScan(
  url: string,
  onStep: (step: StepId, done: number, total: number) => void,
  signal?: AbortSignal,
): Promise<{ result: ScanResult; signature: string | null }> {
  let res: Response;
  try {
    res = await fetch('/api/scan', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ url }),
      signal,
    });
  } catch {
    throw new ClientScanError(signal?.aborted ? 'timeout' : 'server_error');
  }
  if (!res.ok || !res.body) {
    const data = await res.json().catch(() => ({}));
    throw new ClientScanError(asCode((data as { error?: string }).error));
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  const handle = (line: string) => {
    if (!line.trim()) return null;
    const e = JSON.parse(line) as ScanStreamEvent;
    if (e.type === 'step') onStep(e.step, e.done, e.total);
    if (e.type === 'error') throw new ClientScanError(asCode(e.code));
    if (e.type === 'result') return { result: e.result, signature: e.signature };
    return null;
  };
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (value) buffer += decoder.decode(value, { stream: true });
      let nl: number;
      while ((nl = buffer.indexOf('\n')) >= 0) {
        const out = handle(buffer.slice(0, nl));
        buffer = buffer.slice(nl + 1);
        if (out) return out;
      }
      if (done) break;
    }
    const out = handle(buffer);
    if (out) return out;
  } catch (err) {
    if (err instanceof ClientScanError) throw err;
    throw new ClientScanError(signal?.aborted ? 'timeout' : 'server_error');
  }
  throw new ClientScanError('server_error');
}
