import { isCrossOrigin, json, readJson } from '@/lib/http';
import { buildPayload, cleanScanResult, deliverLead, validateLead } from '@/lib/leads';
import { clientIp, limiter } from '@/lib/rateLimit';
import { verifyResult } from '@/lib/sign';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * POST /api/lead
 * { name, email, phone?, sms_consent, language, website (honeypot), result, signature }
 */
export async function POST(req: Request) {
  if (isCrossOrigin(req)) return json({ error: 'forbidden' }, 403);

  const rl = limiter('lead', 5, 60 * 60 * 1000).check(clientIp(req.headers));
  if (!rl.allowed) return json({ error: 'rate_limited' }, 429, { 'retry-after': String(rl.retryAfterSec) });

  const body = await readJson(req, 128 * 1024);
  if (!body) return json({ error: 'bad_request' }, 400);

  // Honeypot: real people never see or fill this field.
  if (typeof body.website === 'string' && body.website.trim()) return json({ ok: true });

  const v = validateLead(body);
  if (!v.ok) return json({ error: 'invalid', fields: v.errors }, 422);

  const scan = cleanScanResult(body.result);
  if (!scan) return json({ error: 'bad_request' }, 400);

  const secret = process.env.SCAN_SIGNING_SECRET;
  const verified = secret ? verifyResult(scan, body.signature, secret) : false;
  if (secret && !verified) return json({ error: 'invalid_scan' }, 400);

  const payload = buildPayload(v.lead, scan, verified);
  const results = await deliverLead(payload);

  if (!results.length) {
    console.warn('[lead] No GHL_WEBHOOK_URL or ZAPIER_WEBHOOK_URL set — lead not delivered.');
    if (process.env.NODE_ENV === 'production') return json({ error: 'not_configured' }, 503);
    return json({ ok: true, delivered: false });
  }
  if (!results.some((r) => r.ok)) {
    console.error('[lead] delivery failed', results);
    return json({ error: 'delivery_failed' }, 502);
  }
  const failed = results.filter((r) => !r.ok);
  if (failed.length) console.warn('[lead] partial delivery failure', failed);
  return json({ ok: true, delivered: true });
}
