/**
 * Lead capture: validate the form, rebuild a clean copy of the scan result
 * (the browser sent it, so it is untrusted), build the webhook payload, and
 * POST it to GoHighLevel and (optionally) Zapier.
 */
import { CATEGORY_ORDER, POINTS, bandFor } from './scoring';
import { isLang, messages, type Lang } from './i18n';
import { sanitizeText } from './sanitize';
import type { BandId, CategoryId, CheckId, CheckResult, CheckStatus, ScanResult } from './types';

export const SMS_CONSENT_VERSION = '2026-12-v1';

export interface LeadInput {
  name: string;
  email: string;
  phone: string | null;
  sms_consent: boolean;
  language: Lang;
}

export type LeadField = 'name' | 'email' | 'phone' | 'phoneForSms';

const EMAIL_RE = /^[^\s@<>()[\]\\,;:"]{1,64}@[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)*\.[a-z]{2,24}$/i;

/** US-friendly phone normalizer → E.164 (+15551234567) or null if invalid. */
export function normalizePhone(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (!/^[+\d\s().-]{7,25}$/.test(trimmed)) return null;
  const digits = trimmed.replace(/\D/g, '');
  if (trimmed.startsWith('+')) return digits.length >= 8 && digits.length <= 15 ? `+${digits}` : null;
  if (digits.length === 10 && /^[2-9]/.test(digits)) return `+1${digits}`;
  if (digits.length === 11 && digits.startsWith('1')) return `+${digits}`;
  return null;
}

export function validateLead(
  body: Record<string, unknown>,
): { ok: true; lead: LeadInput } | { ok: false; errors: LeadField[] } {
  const errors: LeadField[] = [];
  const name = sanitizeText(body.name, 100);
  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
  const phoneRaw = typeof body.phone === 'string' ? body.phone : '';
  const sms = body.sms_consent === true;

  if (name.length < 1) errors.push('name');
  if (!EMAIL_RE.test(email) || email.length > 254) errors.push('email');
  let phone: string | null = null;
  if (phoneRaw.trim()) {
    phone = normalizePhone(phoneRaw);
    if (!phone) errors.push('phone');
  } else if (sms) {
    errors.push('phoneForSms');
  }
  if (errors.length) return { ok: false, errors };
  return { ok: true, lead: { name, email, phone, sms_consent: sms, language: isLang(body.language) ? body.language : 'en' } };
}

const STATUSES: CheckStatus[] = ['pass', 'fail', 'unknown'];

/** Rebuild a ScanResult from untrusted JSON, keeping only known fields, sanitized. */
export function cleanScanResult(input: unknown): ScanResult | null {
  if (!input || typeof input !== 'object') return null;
  const r = input as Record<string, unknown>;
  const en = messages.en;
  if (!Array.isArray(r.checks)) return null;

  const checks: CheckResult[] = [];
  for (const raw of r.checks.slice(0, 50)) {
    if (!raw || typeof raw !== 'object') continue;
    const c = raw as Record<string, unknown>;
    const id = c.id as CheckId;
    if (typeof id !== 'string' || !(id in POINTS)) continue;
    if (checks.some((x) => x.id === id)) continue;
    const status = STATUSES.includes(c.status as CheckStatus) ? (c.status as CheckStatus) : 'unknown';
    const points = POINTS[id];
    const category = (CATEGORY_ORDER as string[]).includes(c.category as string) ? (c.category as CategoryId) : 'trust';
    checks.push({
      id,
      category,
      label: en.checks[id].label,
      fix: en.checks[id].fix,
      points,
      earned: status === 'pass' ? points : 0,
      status,
      evidence: sanitizeText(c.evidence, 220),
    });
  }
  if (!checks.length) return null;

  // Never trust the browser's score: recompute it from the checks.
  const total = Object.values(POINTS).reduce((x, y) => x + y, 0);
  const score = Math.round((checks.reduce((x, c) => x + c.earned, 0) / total) * 100);
  const band: BandId = bandFor(score);
  const domain = sanitizeText(r.domain, 253).toLowerCase();
  if (!/^[a-z0-9.-]+$/.test(domain)) return null;
  const urlStr = typeof r.url === 'string' && /^https?:\/\/[a-z0-9.-]+(:\d+)?\/?$/i.test(r.url) ? r.url : `https://${domain}`;
  const scannedAt = typeof r.scannedAt === 'string' && !Number.isNaN(Date.parse(r.scannedAt)) ? new Date(r.scannedAt).toISOString() : new Date().toISOString();

  const failed = checks
    .map((c, i) => ({ c, i }))
    .filter(({ c }) => c.status === 'fail')
    .sort((a, b) => b.c.points - a.c.points || a.i - b.i)
    .slice(0, 3)
    .map(({ c }) => ({ id: c.id, label: c.label, fix: c.fix, points: c.points }));

  return {
    domain,
    url: urlStr,
    score,
    band,
    bandLabel: en.results.bands[band].label,
    categories: CATEGORY_ORDER.map((id) => {
      const inCat = checks.filter((c) => c.category === id);
      return {
        id,
        label: en.results.categories[id],
        points: inCat.reduce((a, c) => a + c.points, 0),
        earned: inCat.reduce((a, c) => a + c.earned, 0),
      };
    }),
    checks,
    topFixes: failed,
    scannedAt,
  };
}

export interface LeadPayload {
  name: string;
  first_name: string;
  last_name: string;
  email: string;
  phone: string;
  sms_consent: boolean;
  sms_consent_text: string;
  sms_consent_version: string;
  sms_consent_at: string | null;
  domain: string;
  website: string;
  score: number;
  band: BandId;
  band_label: string;
  top_fixes: string[];
  top_fixes_text: string;
  tags: string[];
  language: Lang;
  source: string;
  scan_verified: boolean;
  submitted_at: string;
  scan: ScanResult;
}

export function buildPayload(lead: LeadInput, scan: ScanResult, verified: boolean, now = new Date()): LeadPayload {
  const [first, ...rest] = lead.name.split(' ');
  const fixes = scan.topFixes.map((f) => `${f.label} (+${f.points} pts): ${f.fix}`);
  return {
    name: lead.name,
    first_name: first,
    last_name: rest.join(' '),
    email: lead.email,
    phone: lead.phone ?? '',
    sms_consent: lead.sms_consent,
    sms_consent_text: lead.sms_consent ? messages[lead.language].lead.smsConsent : '',
    sms_consent_version: SMS_CONSENT_VERSION,
    sms_consent_at: lead.sms_consent ? now.toISOString() : null,
    domain: scan.domain,
    website: scan.url,
    score: scan.score,
    band: scan.band,
    band_label: scan.bandLabel,
    top_fixes: fixes,
    top_fixes_text: fixes.map((f, i) => `${i + 1}. ${f}`).join('\n'),
    tags: ['ai-score', `band-${scan.band}`],
    language: lead.language,
    source: 'AI Visibility Score',
    scan_verified: verified,
    submitted_at: now.toISOString(),
    scan,
  };
}

export interface DeliveryResult {
  target: 'ghl' | 'zapier';
  ok: boolean;
  status?: number;
}

/** POST the payload to every configured webhook. Succeeds if at least one accepted it. */
export async function deliverLead(
  payload: LeadPayload,
  env: { GHL_WEBHOOK_URL?: string; ZAPIER_WEBHOOK_URL?: string } = {
    GHL_WEBHOOK_URL: process.env.GHL_WEBHOOK_URL,
    ZAPIER_WEBHOOK_URL: process.env.ZAPIER_WEBHOOK_URL,
  },
  fetchImpl: typeof fetch = fetch,
): Promise<DeliveryResult[]> {
  const targets: { target: DeliveryResult['target']; url: string }[] = [];
  if (env.GHL_WEBHOOK_URL) targets.push({ target: 'ghl', url: env.GHL_WEBHOOK_URL });
  if (env.ZAPIER_WEBHOOK_URL) targets.push({ target: 'zapier', url: env.ZAPIER_WEBHOOK_URL });

  return Promise.all(
    targets.map(async ({ target, url }) => {
      try {
        const res = await fetchImpl(url, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(payload),
          signal: AbortSignal.timeout(8_000),
        });
        return { target, ok: res.ok, status: res.status };
      } catch {
        return { target, ok: false };
      }
    }),
  );
}
