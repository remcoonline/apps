/**
 * In-memory sliding-window rate limiter (v1).
 * NOTE: on Vercel each serverless instance keeps its own memory, so the limit
 * is per instance. For a strict global limit, swap this for Upstash Redis /
 * Vercel KV (same interface).
 */
export interface RateResult {
  allowed: boolean;
  remaining: number;
  retryAfterSec: number;
}

export class RateLimiter {
  private hits = new Map<string, number[]>();
  private lastSweep = 0;

  constructor(
    public readonly limit: number,
    public readonly windowMs: number,
  ) {}

  check(key: string, now = Date.now()): RateResult {
    this.sweep(now);
    const since = now - this.windowMs;
    const list = (this.hits.get(key) || []).filter((t) => t > since);
    if (list.length >= this.limit) {
      this.hits.set(key, list);
      return { allowed: false, remaining: 0, retryAfterSec: Math.max(1, Math.ceil((list[0] + this.windowMs - now) / 1000)) };
    }
    list.push(now);
    this.hits.set(key, list);
    return { allowed: true, remaining: this.limit - list.length, retryAfterSec: 0 };
  }

  private sweep(now: number) {
    if (now - this.lastSweep < 60_000) return;
    this.lastSweep = now;
    const since = now - this.windowMs;
    for (const [k, v] of this.hits) {
      if (!v.some((t) => t > since)) this.hits.delete(k);
    }
  }
}

const g = globalThis as unknown as { __aivsLimiters?: Record<string, RateLimiter> };
g.__aivsLimiters ??= {};

/** Shared limiter instances survive dev hot-reloads. */
export function limiter(name: string, limit: number, windowMs: number): RateLimiter {
  const store = g.__aivsLimiters!;
  return (store[name] ??= new RateLimiter(limit, windowMs));
}

export const SCAN_LIMIT = { perHour: 10, windowMs: 60 * 60 * 1000 };

/** Best-effort client IP. Vercel sets x-vercel-forwarded-for / x-real-ip itself. */
export function clientIp(headers: Headers): string {
  const pick = (h: string) => headers.get(h)?.split(',')[0]?.trim();
  return pick('x-vercel-forwarded-for') || pick('x-real-ip') || pick('x-forwarded-for') || 'unknown';
}
