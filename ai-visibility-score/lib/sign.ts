/**
 * Stateless proof that a scan result came from our server, so the lead form
 * can't post a made-up score. Uses HMAC-SHA256 with SCAN_SIGNING_SECRET.
 * If the secret is not set, results are unsigned and leads are marked
 * scan_verified: false (still delivered).
 */
import { createHmac, timingSafeEqual } from 'node:crypto';
import type { ScanResult } from './types';

function digestInput(r: ScanResult): string {
  return JSON.stringify([r.domain, r.url, r.score, r.band, r.scannedAt, r.checks.map((c) => [c.id, c.status, c.earned])]);
}

export function signResult(r: ScanResult, secret = process.env.SCAN_SIGNING_SECRET): string | null {
  if (!secret) return null;
  return createHmac('sha256', secret).update(digestInput(r)).digest('hex');
}

export function verifyResult(r: ScanResult, signature: unknown, secret = process.env.SCAN_SIGNING_SECRET): boolean {
  if (!secret || typeof signature !== 'string' || !/^[a-f0-9]{64}$/.test(signature)) return false;
  const expected = Buffer.from(signResult(r, secret)!, 'hex');
  const given = Buffer.from(signature, 'hex');
  return expected.length === given.length && timingSafeEqual(expected, given);
}
