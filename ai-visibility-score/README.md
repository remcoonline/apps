# AI Visibility Score — by AI Lead Finders

A free lead-magnet tool: a realtor or local business types their website and gets a
**0–100 score** for how ready the site is to be named by AI answer engines (ChatGPT,
Gemini, Google AI Overviews, Perplexity).

**Flow:** free scan (no email) → score + top 3 fixes → optional "Email me the full report"
(goes to GoHighLevel) → "Book my free AI audit" (your calendar).

Stack: Next.js 14 (App Router) · TypeScript · Tailwind CSS · cheerio · undici · Vitest. No database.

---

## 1. Setup

Requires Node 18.17+ (Node 20 or 22 recommended).

```bash
cd ai-visibility-score
npm install
cp .env.example .env.local   # then fill in the values
npm run dev                  # http://localhost:3000
```

| Command | What it does |
|---|---|
| `npm run dev` | Dev server |
| `npm test` | All unit + route tests (Vitest) |
| `npm run typecheck` | TypeScript check |
| `npm run lint` | ESLint |
| `npm run build && npm start` | Production build / server |

## 2. Environment variables

| Name | Required | What it is |
|---|---|---|
| `GHL_WEBHOOK_URL` | **Yes (prod)** | GoHighLevel inbound webhook. In GHL: Automation → Workflows → new workflow → trigger **Inbound Webhook** → copy URL. |
| `ZAPIER_WEBHOOK_URL` | No | Zapier "Catch Hook" URL. Same payload is sent here too if set. |
| `CALENDAR_URL` | **Yes** | Link for the "Book my free AI audit" button. UTM tags (`utm_source=ai-visibility-score`, `utm_campaign=band-red/yellow/green`) are added automatically. |
| `PRIVACY_URL` | Yes | Privacy policy link next to the SMS consent box (A2P 10DLC reviewers check this). |
| `TERMS_URL` | Yes | Terms link next to the SMS consent box. |
| `FRAME_ANCESTORS` | No | Space-separated sites allowed to embed the app (see 6b). Defaults to aileadfinders.com + GHL domains. Needs a redeploy to change. |
| `SCAN_SIGNING_SECRET` | Recommended | Random string (`openssl rand -hex 32`). Signs each scan so nobody can post a fake score to your CRM. If unset, leads still arrive but with `scan_verified: false`. |

If neither webhook is set, the lead form returns an error in production (so leads are never
silently lost) and logs a warning in development.

## 3. How to change points (or any scoring rule)

**Everything lives in [`lib/scoring.ts`](lib/scoring.ts).** The UI reads from the scan result,
so you never touch components.

- **Points:** edit the `POINTS` table at the top. Example: make llms.txt worth 8 → `llms_txt: 8`.
- **Bands:** edit `BANDS` (`green` ≥ 75, `yellow` ≥ 50, else `red`).
- **Thresholds:** edit `RULES` (minimum words, question-heading count, answer length, accepted schema types).
- **Logic:** each check's `run()` in the `CHECKS` array.
- **Wording (English + Spanish):** check labels and fixes are in [`lib/i18n.ts`](lib/i18n.ts) under `checks`.
- **Your own towns:** add them to `EXTRA_CITIES` in [`lib/locations.ts`](lib/locations.ts).

The score is always `earned ÷ total × 100`, so it stays 0–100 even if the total changes.
After edits, run `npm test`. The "adds up to exactly 100" and category-budget tests will
fail on purpose if you change totals — update those numbers in `tests/scoring.test.ts`.

### Current rules (100 points)

| Category | Check | Pts |
|---|---|---|
| **A. AI Crawler Access (20)** | robots.txt allows GPTBot / OAI-SearchBot / ClaudeBot / PerplexityBot / Google-Extended | 3 each |
| | `/llms.txt` exists and is non-empty | 5 |
| **B. Local Answer Content (30)** | 3+ question-style H2/H3 | 10 |
| | FAQ section | 5 |
| | City / county / state in `<title>` or H1 | 5 |
| | 600+ words of visible text | 5 |
| | 40–300 char direct answer under a question heading | 5 |
| **C. Structured Data (25)** | Any valid JSON-LD | 5 |
| | RealEstateAgent / LocalBusiness / Organization (or a subtype) | 8 |
| | FAQPage | 4 |
| | `sameAs` profile links | 4 |
| | Open Graph title + description + image | 4 |
| **D. Trust & Local Signals (25)** | HTTPS | 5 |
| | Sitemap reachable (`/sitemap.xml`, or the `Sitemap:` line in robots.txt) | 5 |
| | Canonical tag | 3 |
| | Link to an About page | 4 |
| | Link to Google Maps / Business Profile | 4 |
| | Phone **and** street address visible, or a license number | 4 |

Each check returns `{ id, category, label, points, earned, status: "pass"|"fail"|"unknown", evidence, fix }`.
"Couldn't check" (`unknown`, e.g. robots.txt timed out or returned 403) earns 0 points and is
never listed as a top fix. A missing robots.txt counts as "allowed" (that's the web standard).

## 4. Lead payload (GoHighLevel / Zapier)

`POST` JSON to `GHL_WEBHOOK_URL` (and `ZAPIER_WEBHOOK_URL` if set):

```json
{
  "name": "Ana Ruiz", "first_name": "Ana", "last_name": "Ruiz",
  "email": "ana@example.org", "phone": "+12015550100",
  "sms_consent": true,
  "sms_consent_text": "Yes, text me about my AI Visibility report… Reply STOP to opt out…",
  "sms_consent_version": "2026-12-v1", "sms_consent_at": "2026-12-04T16:47:24.461Z",
  "domain": "smithrealty.com", "website": "https://smithrealty.com",
  "score": 18, "band": "red", "band_label": "Invisible to AI",
  "top_fixes": ["At least 3 question headings (+10 pts): Add headings that…", "…", "…"],
  "top_fixes_text": "1. …\n2. …\n3. …",
  "tags": ["ai-score", "band-red"],
  "language": "en", "source": "AI Visibility Score",
  "scan_verified": true, "submitted_at": "…",
  "scan": { "…full scan result with every check…" }
}
```

In the GHL workflow: map `email`, `phone`, `first_name`, `last_name`, add the tags from
`tags`, save `score` / `band` / `top_fixes_text` to custom fields, and only add the contact to
SMS campaigns when `sms_consent` is `true`. The consent text, version and timestamp are your
A2P audit trail.

## 5. Security

- **SSRF:** only `http(s)` on ports 80/443; no credentials in URLs; `localhost`, `.local`,
  `.internal` etc. rejected; private/reserved/loopback/link-local/CGNAT/multicast IPv4 and IPv6
  (incl. IPv4-mapped, NAT64, 6to4, cloud metadata `169.254.169.254`) blocked. DNS is resolved
  and checked **before** fetching, and again **at connect time** for every request and redirect
  (custom DNS lookup on the HTTP agent), which defeats DNS-rebinding.
- **Fetch limits:** 8 s per request (including redirects), max 3 redirects (each re-validated),
  max 2 MB per response (after decompression).
- **Rate limits:** 10 scans per IP per hour; 5 lead submissions per IP per hour.
- **Output:** raw HTML is never returned. Every evidence string is stripped of tags, angle
  brackets and control characters, and capped at 220 chars. Lead submissions are rebuilt
  server-side from known fields only, and the score is recomputed (and signature-checked).
- **Other:** cross-site browser POSTs to the API are refused; honeypot field on the lead form;
  security headers (`nosniff`, `DENY` framing, referrer policy).

## 6. Deploy to Vercel

1. Push this repo to GitHub.
2. In Vercel: **Add New → Project** → import the repo.
3. **Root Directory:** `ai-visibility-score` (the app lives in this subfolder). Framework is auto-detected as Next.js.
4. **Settings → Environment Variables:** add `GHL_WEBHOOK_URL`, `CALENDAR_URL`, `PRIVACY_URL`,
   `TERMS_URL`, `SCAN_SIGNING_SECRET` (and `ZAPIER_WEBHOOK_URL` if used) for Production and Preview.
5. Deploy. Then scan 2–3 real sites on the preview URL and submit one test lead to confirm it lands in GHL.
6. Optional: add a domain such as `score.aileadfinders.com` under **Settings → Domains**.

### Pre-launch test (run against the preview URL)

```bash
npm run smoke -- https://your-preview.vercel.app                         # security + 4 default sites
npm run smoke -- https://your-preview.vercel.app kw.com mysite.com      # your own list
npm run smoke -- https://your-preview.vercel.app --lead you@email.com   # + sends ONE real test lead to GHL
npm run smoke -- https://your-preview.vercel.app --rate-limit           # + proves the 10/hour limit (uses up your hour)
```

It checks the page loads and shows your booking link, confirms private and unsafe addresses are refused, scans real sites (score, band, timing, "couldn't check" items), and optionally sends a test lead and confirms a forged score is rejected. If previews use Vercel Authentication, turn it off while testing (Settings → Deployment Protection).

`/api/scan` sets `maxDuration = 30` seconds, which fits Vercel's Hobby and Pro limits.
Env changes need a redeploy on Vercel.

## 6b. Put it on your GoHighLevel website

GHL pages can't run the scanner themselves (it needs a server), so the app runs on Vercel and GHL shows it in an embed.

1. Deploy to Vercel (section 6) and note the URL, e.g. `https://ai-visibility-score.vercel.app` (or a custom domain like `score.aileadfinders.com`).
2. Open [`embed/ghl-embed.html`](embed/ghl-embed.html) and change the one `APP_URL` line to that URL.
3. In GHL: **Sites → Websites/Funnels → edit your page → + Add Element → Custom JS/HTML**, paste the whole snippet, save, publish.

The embed hides the app's own header and footer, keeps the English/Spanish toggle, resizes to fit its content (no inner scrollbar), and scrolls the visitor to the results.

**Which sites may embed it:** by default your own domain plus GHL's hosting domains (`aileadfinders.com`, `*.aileadfinders.com`, `*.leadconnectorhq.com`, `*.msgsndr.com`, `*.gohighlevel.com`). If your GHL site uses another domain, add a `FRAME_ANCESTORS` env var in Vercel (space-separated, e.g. `https://mybrand.com https://*.mybrand.com`) and **redeploy**; this list is fixed at build time. Any other site trying to embed it gets a blank frame.

You can also skip the embed and simply link a GHL button to the Vercel URL.

## 7. Project map

```
app/
  page.tsx               reads env, renders the app
  api/scan/route.ts      validates, rate-limits, streams progress + result (NDJSON)
  api/lead/route.ts      validates form, verifies scan, posts to GHL/Zapier
components/              ScoreApp (state machine), Hero, Loading, Results, CheckItem, LeadForm, Gauge
lib/
  scoring.ts             ★ ALL scoring rules, points and bands
  i18n.ts                ★ ALL UI text, English + Spanish
  scanner.ts             fetch homepage + robots/llms/sitemap, then score
  fetcher.ts             safe HTTP client (timeouts, redirects, size cap)
  ssrf.ts / url.ts       SSRF protection and input normalization
  robots.ts              robots.txt parser (RFC 9309)
  locations.ts           US states, counties, cities for the location check
  leads.ts / sign.ts     lead validation, payload, webhook delivery, HMAC signing
  rateLimit.ts           in-memory rate limiter
tests/                   Vitest suites + HTML/robots/llms/sitemap fixtures
```

## 8. Known limits (v1)

- **Rate limit is per server instance.** On Vercel each serverless instance has its own memory,
  so the 10/hour limit is approximate. For a strict global limit, swap `lib/rateLimit.ts` for
  Upstash Redis / Vercel KV (same `check()` interface).
- **Homepage only.** JavaScript-rendered sites (pure React/Wix pages with no server HTML) may
  score lower than what a browser shows. AI crawlers mostly see the same HTML we do.
- **"Evidence" text is English** in both languages (it quotes the site); labels, fixes and all UI are translated.
- **The email report itself is sent by your GHL workflow**, not by this app.
