#!/usr/bin/env node
/**
 * Pre-launch smoke test for a deployed AI Visibility Score (Vercel preview or production).
 *
 *   node scripts/smoke-test.mjs https://your-preview.vercel.app [options] [domain ...]
 *
 * Options:
 *   --lead you@example.com   also submit ONE test lead (it goes to your real GHL/Zapier webhooks)
 *   --rate-limit             also prove the 10-scans/hour limit (uses up this IP's quota for an hour)
 *
 * Default domains are used if none are given. Exits non-zero if any security check fails
 * or every real scan fails.
 */
const args = process.argv.slice(2);
const base = (args.find((a) => /^https?:\/\//.test(a)) || '').replace(/\/$/, '');
if (!base) {
  console.error('Usage: node scripts/smoke-test.mjs https://your-preview.vercel.app [--lead you@x.com] [--rate-limit] [domains...]');
  process.exit(2);
}
const leadIdx = args.indexOf('--lead');
const leadEmail = leadIdx >= 0 ? args[leadIdx + 1] : null;
const doRateLimit = args.includes('--rate-limit');
const skip = new Set([base, leadEmail, '--lead', '--rate-limit'].filter(Boolean));
const domains = args.filter((a) => !skip.has(a) && !a.startsWith('--'));
const DEFAULT_DOMAINS = ['aileadfinders.com', 'kw.com', 'century21.com', 'compass.com'];
const targets = domains.length ? domains : DEFAULT_DOMAINS;

const headers = { 'content-type': 'application/json' };
let failures = 0;
const ok = (msg) => console.log(`  ✓ ${msg}`);
const bad = (msg) => {
  failures++;
  console.log(`  ✗ ${msg}`);
};

async function scan(url) {
  const t0 = Date.now();
  const res = await fetch(`${base}/api/scan`, { method: 'POST', headers, body: JSON.stringify({ url }) });
  const ms = Date.now() - t0;
  const type = res.headers.get('content-type') || '';
  if (!type.includes('ndjson')) {
    const text = await res.text();
    let body;
    try {
      body = JSON.parse(text);
    } catch {
      body = { raw: text.slice(0, 120) };
    }
    return { status: res.status, ms, error: body.error ?? body.raw };
  }
  const lines = (await res.text()).trim().split('\n').map((l) => JSON.parse(l));
  const last = lines.at(-1);
  const steps = lines.filter((l) => l.type === 'step').map((l) => l.step);
  return { status: res.status, ms, steps, ...(last.type === 'result' ? { result: last.result, signature: last.signature } : { error: last.code }) };
}

console.log(`\nAI Visibility Score smoke test → ${base}\n`);

// 1. Page loads
console.log('1. Homepage');
{
  const res = await fetch(base);
  const html = await res.text();
  if (res.status === 401 || /vercel\.com\/sso|Authentication Required/i.test(html)) {
    console.log('  ✗ The preview is behind Vercel Authentication. Turn off Deployment Protection for previews while testing (Settings → Deployment Protection), then re-run.');
    process.exit(1);
  }
  res.ok && html.includes('Can AI find your business?') ? ok(`loads (HTTP ${res.status})`) : bad(`unexpected homepage (HTTP ${res.status})`);
  const cal = html.match(/https?:\/\/[^"\\]*(?:calendar|book|calendly|leadconnector|msgsndr)[^"\\]*/i);
  cal ? ok(`booking link found: ${cal[0]}`) : console.log('  ! could not spot CALENDAR_URL in the page; check the "Book my free AI audit" button by hand');
}

// 2. Security: these must all be refused
console.log('\n2. Security (each must be refused)');
for (const [input, expected] of [
  ['localhost', 'blocked_address'],
  ['127.0.0.1', 'blocked_address'],
  ['169.254.169.254', 'blocked_address'],
  ['http://10.0.0.1', 'blocked_address'],
  ['http://[::1]/', 'blocked_address'],
  ['example.com:22', 'blocked_address'],
  ['file:///etc/passwd', 'invalid_url'],
  ['javascript:alert(1)', 'invalid_url'],
]) {
  const r = await scan(input);
  r.status === 400 && r.error === expected ? ok(`${input} → ${r.error}`) : bad(`${input} → HTTP ${r.status} ${r.error ?? 'scanned!'}`);
}
{
  const res = await fetch(`${base}/api/scan`, {
    method: 'POST',
    headers: { ...headers, origin: 'https://evil.example.net' },
    body: JSON.stringify({ url: 'example.com' }),
  });
  res.status === 403 ? ok('cross-site request → 403') : bad(`cross-site request → HTTP ${res.status}`);
}
{
  const r = await scan('this-domain-should-not-exist-9x7.com');
  r.error === 'dns_failed' ? ok('unknown domain → friendly "dns_failed"') : bad(`unknown domain → ${r.error ?? 'scanned?'}`);
}

// 3. Real scans
console.log('\n3. Real scans');
let firstResult = null;
let scansOk = 0;
for (const d of targets) {
  const r = await scan(d);
  if (r.result) {
    scansOk++;
    firstResult ??= r;
    const res = r.result;
    const unknown = res.checks.filter((c) => c.status === 'unknown').map((c) => c.id);
    const cats = res.categories.map((c) => `${c.id} ${c.earned}/${c.points}`).join(', ');
    console.log(`  ✓ ${d.padEnd(24)} ${String(res.score).padStart(3)}/100  ${res.band.padEnd(6)} ${(r.ms / 1000).toFixed(1)}s  [${cats}]`);
    console.log(`      top fixes: ${res.topFixes.map((f) => f.id).join(', ') || 'none'}`);
    if (unknown.length) console.log(`      couldn't check: ${unknown.join(', ')}`);
    if (!r.signature) console.log('      ! result is unsigned: set SCAN_SIGNING_SECRET in Vercel');
    if (r.ms > 15000) console.log('      ! slow (>15s)');
    const leaked = res.checks.find((c) => /[<>]/.test(c.evidence));
    if (leaked) bad(`      evidence contains < or >: ${leaked.id}`);
  } else {
    console.log(`  - ${d.padEnd(24)} error: ${r.error} (${(r.ms / 1000).toFixed(1)}s)`);
  }
}
if (!scansOk) bad('no real scan succeeded');

// 4. Lead (optional)
if (leadEmail) {
  console.log('\n4. Test lead');
  if (!firstResult) bad('skipped: no successful scan to attach');
  else {
    const res = await fetch(`${base}/api/lead`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        name: 'Smoke Test',
        email: leadEmail,
        phone: '',
        sms_consent: false,
        language: 'en',
        result: firstResult.result,
        signature: firstResult.signature,
      }),
    });
    const body = await res.json().catch(() => ({}));
    if (res.ok && body.delivered) ok(`lead delivered for ${firstResult.result.domain}; check GHL for "Smoke Test" <${leadEmail}> tagged ai-score + band-${firstResult.result.band}`);
    else if (res.ok) bad('lead accepted but NOT delivered: GHL_WEBHOOK_URL is not set');
    else bad(`lead failed: HTTP ${res.status} ${JSON.stringify(body)}`);

    const forged = await fetch(`${base}/api/lead`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        name: 'Forged',
        email: leadEmail,
        result: { ...firstResult.result, checks: firstResult.result.checks.map((c) => ({ ...c, status: 'pass' })) },
        signature: firstResult.signature,
      }),
    });
    if (firstResult.signature) forged.status === 400 ? ok('forged score rejected') : bad(`forged score accepted (HTTP ${forged.status})`);
  }
}

// 5. Rate limit (optional)
if (doRateLimit) {
  console.log('\n5. Rate limit (10 per hour)');
  let got429 = false;
  for (let i = 0; i < 12 && !got429; i++) {
    const r = await scan('this-domain-should-not-exist-9x7.com');
    if (r.status === 429) got429 = true;
  }
  got429 ? ok('429 returned after the limit') : console.log('  ! no 429 seen. On Vercel each server copy counts separately, so this can happen; see README "Known limits"');
}

console.log(failures ? `\n${failures} check(s) FAILED\n` : '\nAll checks passed\n');
process.exit(failures ? 1 : 0);
