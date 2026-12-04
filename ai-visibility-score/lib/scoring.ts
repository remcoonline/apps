/**
 * ─────────────────────────────────────────────────────────────────────────────
 *  AI VISIBILITY SCORE — ALL SCORING RULES LIVE IN THIS FILE.
 *
 *  • Change how many points a check is worth → edit POINTS below.
 *  • Change band cut-offs → edit BANDS below.
 *  • Change how a check decides pass/fail → edit its `run()` in CHECKS.
 *  • Check labels / fixes (English + Spanish) → lib/i18n.ts → `checks`.
 *
 *  The UI reads everything from the scan result, so no UI changes are needed.
 *  Run `npm test` after editing: tests confirm points still add up to 100
 *  (update the TOTAL test if you intentionally change the total).
 * ─────────────────────────────────────────────────────────────────────────────
 */
import { load, type CheerioAPI } from 'cheerio';
import type { AnyNode } from 'domhandler';
import { messages, type BandId, type CategoryId, type CheckId } from './i18n';
import { isAllowed } from './robots';
import { findLocation } from './locations';
import { quote, sanitizeEvidence, sanitizeText } from './sanitize';
import type {
  CategoryScore,
  CheckResult,
  CheckStatus,
  FetchedResource,
  ScanInputs,
  ScanResult,
  TopFix,
} from './types';

// ── 1. POINTS ────────────────────────────────────────────────────────────────
export const POINTS: Record<CheckId, number> = {
  // A) AI Crawler Access — 20
  crawler_gptbot: 3,
  crawler_oai_searchbot: 3,
  crawler_claudebot: 3,
  crawler_perplexitybot: 3,
  crawler_google_extended: 3,
  llms_txt: 5,
  // B) Local Answer Content — 30
  question_headings: 10,
  faq_section: 5,
  location_in_title: 5,
  word_count: 5,
  direct_answer: 5,
  // C) Structured Data — 25
  jsonld_present: 5,
  business_schema: 8,
  faq_schema: 4,
  same_as: 4,
  open_graph: 4,
  // D) Trust & Local Signals — 25
  https: 5,
  sitemap: 5,
  canonical: 3,
  about_link: 4,
  maps_link: 4,
  contact_info: 4,
};

// ── 2. BANDS (checked top to bottom; first `min` the score reaches wins) ───────
export const BANDS: { id: BandId; min: number }[] = [
  { id: 'green', min: 75 },
  { id: 'yellow', min: 50 },
  { id: 'red', min: 0 },
];

// ── 3. TUNABLE THRESHOLDS ──────────────────────────────────────────────────────
export const RULES = {
  minQuestionHeadings: 3,
  minWords: 600,
  directAnswerMin: 40,
  directAnswerMax: 300,
  questionStarters: [
    'who', 'what', 'how', 'why', 'best',
    // Spanish
    'quién', 'quien', 'qué', 'que', 'cómo', 'como', 'por qué', 'mejor', 'cuál', 'cuánto', 'dónde', 'cuándo',
  ],
  businessTypes: [
    'RealEstateAgent', 'LocalBusiness', 'Organization',
    // Common subtypes of LocalBusiness / Organization also count
    'Corporation', 'ProfessionalService', 'HomeAndConstructionBusiness', 'GeneralContractor',
    'RoofingContractor', 'Plumber', 'Electrician', 'HVACBusiness', 'HousePainter', 'Locksmith',
    'MovingCompany', 'FinancialService', 'InsuranceAgency', 'LegalService', 'Attorney',
    'AccountingService', 'MedicalBusiness', 'Dentist', 'AutomotiveBusiness', 'AutoRepair',
    'FoodEstablishment', 'Restaurant', 'Store', 'HomeGoodsStore', 'EmergencyService',
    'LodgingBusiness', 'SelfStorage', 'EntertainmentBusiness', 'HealthAndBeautyBusiness',
    'SportsActivityLocation', 'EmploymentAgency', 'TravelAgency', 'OnlineBusiness',
    'EducationalOrganization', 'NGO',
  ],
};

export const CATEGORY_ORDER: CategoryId[] = ['crawler', 'content', 'schema', 'trust'];

// ── Parsed page context (built once per scan) ─────────────────────────────────
interface JsonLdEntity {
  types: string[];
  raw: Record<string, unknown>;
}

export interface PageContext {
  finalUrl: URL;
  /** Visible-content DOM (scripts, styles, hidden elements removed). */
  $: CheerioAPI;
  /** Untouched DOM, for <head> tags, iframes and JSON-LD. */
  raw: CheerioAPI;
  title: string;
  h1s: string[];
  /** h2/h3 elements with their text */
  subheadings: { el: AnyNode; text: string }[];
  visibleText: string;
  wordCount: number;
  jsonLdBlocks: number;
  jsonLdInvalid: number;
  entities: JsonLdEntity[];
  inputs: ScanInputs;
}

function nodeText(node: AnyNode): string {
  const parts: string[] = [];
  const walk = (n: AnyNode) => {
    if (n.type === 'text') parts.push((n as unknown as { data: string }).data);
    const kids = (n as unknown as { children?: AnyNode[] }).children;
    if (kids) for (const k of kids) walk(k);
  };
  walk(node);
  return parts.join(' ').replace(/\s+/g, ' ').trim();
}

function normalizeType(t: unknown): string | null {
  if (typeof t !== 'string') return null;
  return t.replace(/^https?:\/\/schema\.org\//i, '').replace(/^schema:/i, '').trim();
}

function collectEntities(node: unknown, out: JsonLdEntity[], depth = 0): void {
  if (depth > 12 || node === null || typeof node !== 'object') return;
  if (Array.isArray(node)) {
    for (const n of node) collectEntities(n, out, depth + 1);
    return;
  }
  const obj = node as Record<string, unknown>;
  const rawType = obj['@type'];
  const types = (Array.isArray(rawType) ? rawType : [rawType]).map(normalizeType).filter(Boolean) as string[];
  if (types.length) out.push({ types, raw: obj });
  for (const v of Object.values(obj)) {
    if (v && typeof v === 'object') collectEntities(v, out, depth + 1);
  }
}

export function buildContext(inputs: ScanInputs): PageContext {
  const raw = load(inputs.html);
  const $ = load(inputs.html);

  let jsonLdBlocks = 0;
  let jsonLdInvalid = 0;
  const entities: JsonLdEntity[] = [];
  raw('script').each((_, el) => {
    const type = (raw(el).attr('type') || '').toLowerCase().trim();
    if (type !== 'application/ld+json') return;
    const json = (raw(el).html() || '')
      .replace(/^\s*<!--/, '')
      .replace(/-->\s*$/, '')
      .replace(/^\s*\/\/\s*<!\[CDATA\[/, '')
      .replace(/\/\/\s*\]\]>\s*$/, '')
      .trim();
    if (!json) return;
    jsonLdBlocks++;
    try {
      collectEntities(JSON.parse(json), entities);
    } catch {
      jsonLdInvalid++;
    }
  });

  const title = sanitizeText(raw('title').first().text(), 300);
  const h1s = $('h1')
    .toArray()
    .map((el) => nodeText(el))
    .filter(Boolean);

  // Strip non-visible content before measuring text
  $('script, style, noscript, template, svg, iframe, object, canvas, head').remove();
  $('[hidden], [aria-hidden="true"]').remove();
  $('[style]').each((_, el) => {
    const style = ($(el).attr('style') || '').replace(/\s+/g, '').toLowerCase();
    if (style.includes('display:none') || style.includes('visibility:hidden')) $(el).remove();
  });

  const subheadings = $('h2, h3')
    .toArray()
    .map((el) => ({ el, text: nodeText(el) }))
    .filter((h) => h.text.length > 0);

  const body = $('body').get(0);
  const visibleText = body ? nodeText(body) : nodeText($.root().get(0) as AnyNode);
  const wordCount = visibleText.split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length;

  return {
    finalUrl: new URL(inputs.finalUrl),
    $,
    raw,
    title,
    h1s,
    subheadings,
    visibleText,
    wordCount,
    jsonLdBlocks,
    jsonLdInvalid,
    entities,
    inputs,
  };
}

// ── Helpers shared by checks ──────────────────────────────────────────────────
type Outcome = { status: CheckStatus; evidence: string };
const pass = (evidence: string): Outcome => ({ status: 'pass', evidence });
const fail = (evidence: string): Outcome => ({ status: 'fail', evidence });
const unknown = (evidence: string): Outcome => ({ status: 'unknown', evidence });

export type ResourceState = 'ok' | 'missing' | 'unknown';

/** ok = 2xx, missing = 404/410/other 4xx, unknown = network error, 401/403/429, 5xx */
export function classifyResource(r: FetchedResource): ResourceState {
  if (r.status === null) return 'unknown';
  if (r.status >= 200 && r.status < 300) return 'ok';
  if ([401, 403, 407, 429].includes(r.status)) return 'unknown';
  if (r.status >= 400 && r.status < 500) return 'missing';
  return 'unknown';
}

const looksLikeHtml = (body: string | null) => !!body && /^\s*(<!doctype html|<html|<head|<body)/i.test(body);

function describeUnknown(r: FetchedResource, file: string): string {
  if (r.status === null) return `Could not load ${file} (${r.error || 'no response'}).`;
  return `${file} answered with HTTP ${r.status}, so we could not read it.`;
}

export function isQuestionHeading(text: string): boolean {
  const t = text.trim().toLowerCase();
  if (!t) return false;
  if (/[?？]\s*$/.test(t) || t.startsWith('¿')) return true;
  return RULES.questionStarters.some((w) => t === w || t.startsWith(w + ' ') || t.startsWith(w + "'"));
}

function questionHeadings(ctx: PageContext) {
  return ctx.subheadings.filter((h) => isQuestionHeading(h.text));
}

function findAnswerAfter(ctx: PageContext, heading: AnyNode): string | null {
  const $ = ctx.$;
  const isHeading = (el: AnyNode) => /^h[1-6]$/i.test((el as unknown as { name?: string }).name || '');
  const firstTextFrom = (start: ReturnType<CheerioAPI>): string | null => {
    let cur = start;
    for (let i = 0; i < 4 && cur.length; i++) {
      const el = cur.get(0)!;
      if (isHeading(el)) return null;
      let text = nodeText(el);
      if (text.length > RULES.directAnswerMax) {
        // Big container: use its first paragraph
        const p = $(el).find('p').first().get(0);
        if (p) text = nodeText(p);
      }
      if (text) return text;
      cur = cur.next();
    }
    return null;
  };
  const own = firstTextFrom($(heading).next());
  if (own) return own;
  // Wrapper pattern: <div><h3>Q?</h3></div><div><p>A</p></div>
  const parent = $(heading).parent();
  if (parent.length && parent.children().length === 1) return firstTextFrom(parent.next());
  return null;
}

function hasType(ctx: PageContext, names: string[]): string | null {
  const wanted = new Set(names.map((n) => n.toLowerCase()));
  for (const e of ctx.entities) {
    for (const t of e.types) if (wanted.has(t.toLowerCase())) return t;
  }
  return null;
}

function metaContent(ctx: PageContext, key: string): string {
  const el = ctx.raw(`meta[property="${key}"], meta[name="${key}"]`).first();
  return (el.attr('content') || '').trim();
}

function resolveHref(ctx: PageContext, href: string): URL | null {
  try {
    return new URL(href, ctx.finalUrl);
  } catch {
    return null;
  }
}

// ── 4. THE CHECKS ─────────────────────────────────────────────────────────────
export interface CheckDef {
  id: CheckId;
  category: CategoryId;
  run: (ctx: PageContext) => Outcome;
}

function crawlerCheck(id: CheckId, token: string): CheckDef {
  return {
    id,
    category: 'crawler',
    run: (ctx) => {
      const r = ctx.inputs.robots;
      const state = classifyResource(r);
      if (state === 'unknown') return unknown(describeUnknown(r, 'robots.txt'));
      if (state === 'missing' || looksLikeHtml(r.body) || !r.body?.trim()) {
        return pass(`No robots.txt rules found, so ${token} is allowed by default.`);
      }
      const v = isAllowed(r.body, token, '/');
      if (v.allowed) {
        if (v.matchedAgent === token) return pass(`robots.txt has a “User-agent: ${token}” group that allows the homepage.`);
        if (v.matchedAgent === '*') return pass(`${token} is not named; the “User-agent: *” rules allow the homepage.`);
        return pass(`robots.txt does not block ${token}.`);
      }
      const who = v.matchedAgent === '*' ? 'User-agent: *' : `User-agent: ${token}`;
      return fail(`robots.txt blocks ${token} with “${who}” → “${v.rule}”.`);
    },
  };
}

export const CHECKS: CheckDef[] = [
  // A) AI Crawler Access
  crawlerCheck('crawler_gptbot', 'GPTBot'),
  crawlerCheck('crawler_oai_searchbot', 'OAI-SearchBot'),
  crawlerCheck('crawler_claudebot', 'ClaudeBot'),
  crawlerCheck('crawler_perplexitybot', 'PerplexityBot'),
  crawlerCheck('crawler_google_extended', 'Google-Extended'),
  {
    id: 'llms_txt',
    category: 'crawler',
    run: (ctx) => {
      const r = ctx.inputs.llms;
      const state = classifyResource(r);
      if (state === 'unknown') return unknown(describeUnknown(r, 'llms.txt'));
      if (state === 'missing') return fail(`No llms.txt found (HTTP ${r.status}).`);
      if (looksLikeHtml(r.body)) return fail('/llms.txt returned a web page, not a text file.');
      const body = (r.body || '').trim();
      if (!body) return fail('/llms.txt exists but is empty.');
      const firstLine = body.split(/\r?\n/).find((l) => l.trim()) || '';
      return pass(`Found llms.txt (${body.length} characters). Starts with ${quote(firstLine, 60)}.`);
    },
  },

  // B) Local Answer Content
  {
    id: 'question_headings',
    category: 'content',
    run: (ctx) => {
      const qs = questionHeadings(ctx);
      const sample = qs.slice(0, 3).map((q) => quote(q.text, 60)).join(', ');
      if (qs.length >= RULES.minQuestionHeadings) return pass(`${qs.length} question headings, e.g. ${sample}.`);
      if (qs.length === 0) return fail(`No question-style H2/H3 headings (found ${ctx.subheadings.length} H2/H3 in total).`);
      return fail(`Only ${qs.length} question heading${qs.length === 1 ? '' : 's'}: ${sample}. Need ${RULES.minQuestionHeadings}.`);
    },
  },
  {
    id: 'faq_section',
    category: 'content',
    run: (ctx) => {
      const $ = ctx.$;
      const faqWords = /\b(faqs?|frequently asked|common questions|questions & answers|q\s*&\s*a|preguntas frecuentes)\b/i;
      const heading = $('h1, h2, h3, h4, h5, h6, summary, strong, button')
        .toArray()
        .map((el) => nodeText(el))
        .find((t) => faqWords.test(t) && t.length < 120);
      if (heading) return pass(`FAQ heading found: ${quote(heading)}.`);
      const attr = $('[id], [class]')
        .toArray()
        .find((el) => {
          const id = $(el).attr('id') || '';
          const cls = $(el).attr('class') || '';
          return /faq/i.test(id) || /(^|[\s_-])faqs?($|[\s_-])|faq-|accordion-faq/i.test(cls);
        });
      if (attr) {
        const id = $(attr).attr('id');
        return pass(`FAQ block found (${id ? `id="${sanitizeText(id, 40)}"` : 'FAQ class'}).`);
      }
      const details = $('details > summary').length;
      if (details >= 2) return pass(`${details} expandable question/answer blocks found.`);
      return fail('No FAQ section found on the homepage.');
    },
  },
  {
    id: 'location_in_title',
    category: 'content',
    run: (ctx) => {
      const fromTitle = findLocation(ctx.title);
      if (fromTitle) return pass(`Title names ${quote(fromTitle, 40)}: ${quote(ctx.title)}.`);
      for (const h of ctx.h1s) {
        const loc = findLocation(h);
        if (loc) return pass(`H1 names ${quote(loc, 40)}: ${quote(h)}.`);
      }
      const t = ctx.title ? `Title: ${quote(ctx.title)}` : 'No <title> tag';
      const h = ctx.h1s[0] ? `H1: ${quote(ctx.h1s[0])}` : 'no H1';
      return fail(`No city, county or state found. ${t}; ${h}.`);
    },
  },
  {
    id: 'word_count',
    category: 'content',
    run: (ctx) =>
      ctx.wordCount >= RULES.minWords
        ? pass(`About ${ctx.wordCount} words of visible text.`)
        : fail(`Only about ${ctx.wordCount} words of visible text (need ${RULES.minWords}+).`),
  },
  {
    id: 'direct_answer',
    category: 'content',
    run: (ctx) => {
      const qs = questionHeadings(ctx);
      if (!qs.length) return fail('No question headings, so no direct answers to check.');
      let closest: { q: string; len: number } | null = null;
      for (const q of qs) {
        const answer = findAnswerAfter(ctx, q.el);
        if (!answer) continue;
        const len = answer.length;
        if (len >= RULES.directAnswerMin && len <= RULES.directAnswerMax) {
          return pass(`${quote(q.text, 60)} is answered in ${len} characters: ${quote(answer, 90)}.`);
        }
        if (!closest) closest = { q: q.text, len };
      }
      if (closest) {
        return fail(
          `Answers are not ${RULES.directAnswerMin}–${RULES.directAnswerMax} characters. ${quote(closest.q, 60)} is followed by ${closest.len} characters.`,
        );
      }
      return fail('No text found right under your question headings.');
    },
  },

  // C) Structured Data
  {
    id: 'jsonld_present',
    category: 'schema',
    run: (ctx) => {
      if (!ctx.jsonLdBlocks) return fail('No JSON-LD structured data on the homepage.');
      const valid = ctx.jsonLdBlocks - ctx.jsonLdInvalid;
      if (!valid) return fail(`Found ${ctx.jsonLdBlocks} JSON-LD block(s), but none are valid JSON.`);
      const types = Array.from(new Set(ctx.entities.flatMap((e) => e.types))).slice(0, 6);
      return pass(`${valid} valid JSON-LD block(s)${types.length ? `: ${types.join(', ')}` : ''}.`);
    },
  },
  {
    id: 'business_schema',
    category: 'schema',
    run: (ctx) => {
      const t = hasType(ctx, RULES.businessTypes);
      return t ? pass(`Found ${sanitizeText(t, 40)} schema.`) : fail('No RealEstateAgent, LocalBusiness or Organization schema.');
    },
  },
  {
    id: 'faq_schema',
    category: 'schema',
    run: (ctx) => {
      const faq = ctx.entities.find((e) => e.types.some((t) => t.toLowerCase() === 'faqpage'));
      if (!faq) return fail('No FAQPage schema.');
      const main = faq.raw.mainEntity;
      const n = Array.isArray(main) ? main.length : main ? 1 : 0;
      return pass(`FAQPage schema with ${n} question${n === 1 ? '' : 's'}.`);
    },
  },
  {
    id: 'same_as',
    category: 'schema',
    run: (ctx) => {
      const hosts = new Set<string>();
      for (const e of ctx.entities) {
        const sa = e.raw.sameAs;
        const list = Array.isArray(sa) ? sa : sa ? [sa] : [];
        for (const v of list) {
          if (typeof v !== 'string') continue;
          try {
            const u = new URL(v);
            if (u.protocol === 'http:' || u.protocol === 'https:') hosts.add(u.hostname.replace(/^www\./, ''));
          } catch {
            /* ignore */
          }
        }
      }
      if (!hosts.size) return fail('No sameAs profile links in your schema.');
      return pass(`sameAs links to ${Array.from(hosts).slice(0, 6).join(', ')}.`);
    },
  },
  {
    id: 'open_graph',
    category: 'schema',
    run: (ctx) => {
      const keys = ['og:title', 'og:description', 'og:image'];
      const missing = keys.filter((k) => !metaContent(ctx, k));
      if (!missing.length) return pass(`og:title ${quote(metaContent(ctx, 'og:title'), 60)}, og:description and og:image are set.`);
      return fail(`Missing ${missing.join(', ')}.`);
    },
  },

  // D) Trust & Local Signals
  {
    id: 'https',
    category: 'trust',
    run: (ctx) =>
      ctx.finalUrl.protocol === 'https:'
        ? pass(`Loads securely at ${sanitizeText(ctx.finalUrl.origin, 80)}.`)
        : fail(`Site loads over plain http (${sanitizeText(ctx.finalUrl.origin, 80)}).`),
  },
  {
    id: 'sitemap',
    category: 'trust',
    run: (ctx) => {
      const r = ctx.inputs.sitemap;
      const state = classifyResource(r);
      const where = sanitizeText(r.url, 100);
      if (state === 'unknown') return unknown(describeUnknown(r, 'sitemap.xml'));
      if (state === 'missing') return fail(`No sitemap at ${where} (HTTP ${r.status}).`);
      if (!/<(urlset|sitemapindex)\b/i.test(r.body || '')) return fail(`${where} is not a valid XML sitemap.`);
      const count = ((r.body || '').match(/<loc>/gi) || []).length;
      return pass(`Sitemap found at ${where}${count ? ` with ${count} link${count === 1 ? '' : 's'}` : ''}.`);
    },
  },
  {
    id: 'canonical',
    category: 'trust',
    run: (ctx) => {
      const doc = ctx.raw;
      const el = doc('link[rel]')
        .toArray()
        .find((l) => (doc(l).attr('rel') || '').toLowerCase().split(/\s+/).includes('canonical'));
      const href = el ? (doc(el).attr('href') || '').trim() : '';
      return href ? pass(`Canonical: ${sanitizeText(href, 100)}`) : fail('No canonical tag.');
    },
  },
  {
    id: 'about_link',
    category: 'trust',
    run: (ctx) => {
      const $ = ctx.$;
      const pathRe = /\/(about|about-us|about-me|meet-|our-team|team|our-story|who-we-are|sobre|acerca|quienes-somos|nosotros)/i;
      const textRe = /\b(about( us| me)?|meet (the team|me|us|[a-z]+)|our (story|team)|who we are|sobre (nosotros|m[ií])|acerca de|qui[eé]nes somos)\b/i;
      for (const a of $('a[href]').toArray()) {
        const href = $(a).attr('href') || '';
        const u = resolveHref(ctx, href);
        if (!u || (u.protocol !== 'http:' && u.protocol !== 'https:')) continue;
        const text = nodeText(a);
        if (pathRe.test(u.pathname) || (text.length < 40 && textRe.test(text))) {
          return pass(`About link: ${quote(text || u.pathname, 40)} → ${sanitizeText(u.pathname, 60)}`);
        }
      }
      return fail('No link to an About page.');
    },
  },
  {
    id: 'maps_link',
    category: 'trust',
    run: (ctx) => {
      const doc = ctx.raw; // iframes were stripped from ctx.$
      const mapsRe =
        /^https?:\/\/(?:(?:www\.)?google\.[a-z.]+\/maps|maps\.google\.[a-z.]+|goo\.gl\/maps|maps\.app\.goo\.gl|g\.page\/|business\.google\.com|g\.co\/kgs|share\.google\/|(?:www\.)?google\.[a-z.]+\/search\?[^ ]*(?:kgmid|ludocid))/i;
      const urls = [
        ...doc('a[href]').toArray().map((el) => doc(el).attr('href') || ''),
        ...doc('iframe[src]').toArray().map((el) => doc(el).attr('src') || ''),
      ];
      const hit = urls.find((u) => mapsRe.test(u.trim()));
      if (!hit) return fail('No link to Google Maps or a Google Business Profile.');
      let host = 'Google Maps';
      try {
        const u = new URL(hit.trim());
        host = u.hostname + u.pathname.slice(0, 20);
      } catch {
        /* ignore */
      }
      return pass(`Found Google link: ${sanitizeText(host, 60)}`);
    },
  },
  {
    id: 'contact_info',
    category: 'trust',
    run: (ctx) => {
      const $ = ctx.$;
      const text = ctx.visibleText;
      const phoneRe = /(?:\+?1[\s.-]?)?\(?\b[2-9]\d{2}\)?[\s.-]?[2-9]\d{2}[\s.-]\d{4}\b/;
      const addressRe =
        /\b\d{1,6}\s+(?:[NSEW]\.?\s+)?(?:[A-Za-z0-9][\w'.-]*\s+){0,4}(?:Street|St|Avenue|Ave|Road|Rd|Boulevard|Blvd|Drive|Dr|Lane|Ln|Way|Court|Ct|Place|Pl|Parkway|Pkwy|Highway|Hwy|Route|Rte|Terrace|Ter|Circle|Cir|Square|Sq|Plaza|Trail|Trl|Turnpike|Tpke|Pike)\b\.?/i;
      const licenseRe =
        /\b(?:licen[cs]e|lic\.|licencia|DRE|BRE|NMLS)\s*(?:#|no\.?|number|num\.?|n[º°]\.?)?\s*:?\s*#?\s*([A-Z]{0,4}[-\s]?\d{4,}[A-Z0-9-]*)/i;

      const telHref = $('a[href^="tel:"]').first().attr('href');
      const phone = text.match(phoneRe)?.[0] || (telHref ? telHref.replace(/^tel:/i, '') : null);
      let address = text.match(addressRe)?.[0] || null;
      if (!address) {
        const street = ctx.entities.map((e) => e.raw.address).find(Boolean) as Record<string, unknown> | string | undefined;
        if (street && typeof street === 'object' && typeof street.streetAddress === 'string') address = street.streetAddress;
      }
      const license = text.match(licenseRe)?.[0] || null;

      if (phone && address) return pass(`Phone ${sanitizeText(phone, 30)} and address ${quote(address, 60)} are visible.`);
      if (license) return pass(`License number shown: ${quote(license, 50)}.`);
      if (phone) return fail(`Phone ${sanitizeText(phone, 30)} found, but no street address or license number.`);
      if (address) return fail(`Address ${quote(address, 60)} found, but no phone number.`);
      return fail('No phone number, street address or license number found.');
    },
  },
];

// ── 5. SCORING ────────────────────────────────────────────────────────────────
export const TOTAL_POINTS = Object.values(POINTS).reduce((a, b) => a + b, 0);

export function bandFor(score: number): BandId {
  return (BANDS.find((b) => score >= b.min) ?? BANDS[BANDS.length - 1]).id;
}

export function runChecks(inputs: ScanInputs): CheckResult[] {
  const ctx = buildContext(inputs);
  const text = messages.en.checks;
  return CHECKS.map((def) => {
    let outcome: Outcome;
    try {
      outcome = def.run(ctx);
    } catch {
      outcome = unknown('This check hit an error while reading your page.');
    }
    const points = POINTS[def.id];
    return {
      id: def.id,
      category: def.category,
      label: text[def.id].label,
      fix: text[def.id].fix,
      points,
      earned: outcome.status === 'pass' ? points : 0,
      status: outcome.status,
      evidence: sanitizeEvidence(outcome.evidence),
    };
  });
}

export function topFixes(checks: CheckResult[], n = 3): TopFix[] {
  return checks
    .map((c, i) => ({ c, i }))
    .filter(({ c }) => c.status === 'fail')
    .sort((a, b) => b.c.points - a.c.points || a.i - b.i)
    .slice(0, n)
    .map(({ c }) => ({ id: c.id, label: c.label, fix: c.fix, points: c.points }));
}

export function scoreSite(inputs: ScanInputs, now = new Date()): ScanResult {
  const checks = runChecks(inputs);
  const earned = checks.reduce((a, c) => a + c.earned, 0);
  const score = Math.max(0, Math.min(100, Math.round((earned / TOTAL_POINTS) * 100)));
  const band = bandFor(score);
  const categories: CategoryScore[] = CATEGORY_ORDER.map((id) => {
    const inCat = checks.filter((c) => c.category === id);
    return {
      id,
      label: messages.en.results.categories[id],
      points: inCat.reduce((a, c) => a + c.points, 0),
      earned: inCat.reduce((a, c) => a + c.earned, 0),
    };
  });
  const url = new URL(inputs.finalUrl);
  return {
    domain: url.hostname,
    url: url.origin,
    score,
    band,
    bandLabel: messages.en.results.bands[band].label,
    categories,
    checks,
    topFixes: topFixes(checks),
    scannedAt: now.toISOString(),
  };
}
