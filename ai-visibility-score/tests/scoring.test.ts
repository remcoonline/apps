import { describe, expect, it } from 'vitest';
import { BANDS, CHECKS, POINTS, TOTAL_POINTS, bandFor, runChecks, scoreSite, topFixes } from '../lib/scoring';
import type { CheckId } from '../lib/types';
import { check, fixture, inputs, netError, ok, page, status, words } from './helpers';

const bad = () => fixture('bad.html');

describe('point table', () => {
  it('adds up to exactly 100', () => {
    expect(TOTAL_POINTS).toBe(100);
  });

  it('matches the category budgets 20 / 30 / 25 / 25', () => {
    const sum = (cat: string) => CHECKS.filter((c) => c.category === cat).reduce((a, c) => a + POINTS[c.id], 0);
    expect(sum('crawler')).toBe(20);
    expect(sum('content')).toBe(30);
    expect(sum('schema')).toBe(25);
    expect(sum('trust')).toBe(25);
  });

  it('every check has a point value and a unique id', () => {
    const ids = CHECKS.map((c) => c.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids.sort()).toEqual((Object.keys(POINTS) as CheckId[]).sort());
  });
});

describe('A) AI crawler access', () => {
  const crawlerIds: CheckId[] = [
    'crawler_gptbot',
    'crawler_oai_searchbot',
    'crawler_claudebot',
    'crawler_perplexitybot',
    'crawler_google_extended',
  ];

  it('robots.txt that allows all → every crawler passes', () => {
    for (const id of crawlerIds) {
      const c = check(id);
      expect(c.status, id).toBe('pass');
      expect(c.earned).toBe(3);
    }
  });

  it('“User-agent: * / Disallow: /” → every crawler fails with evidence', () => {
    for (const id of crawlerIds) {
      const c = check(id, { robots: ok('robots.txt', fixture('robots-block-all.txt')) });
      expect(c.status, id).toBe('fail');
      expect(c.earned).toBe(0);
      expect(c.evidence).toContain('Disallow: /');
    }
  });

  it('specific AI blocks fail only the named bots', () => {
    const robots = ok('robots.txt', fixture('robots-block-ai.txt'));
    expect(check('crawler_gptbot', { robots }).status).toBe('fail');
    expect(check('crawler_claudebot', { robots }).status).toBe('fail');
    expect(check('crawler_perplexitybot', { robots }).status).toBe('fail');
    expect(check('crawler_google_extended', { robots }).status).toBe('fail');
    expect(check('crawler_oai_searchbot', { robots }).status).toBe('pass');
  });

  it('a specific Allow group beats a * block', () => {
    const robots = ok('robots.txt', fixture('robots-star-block-oai-allowed.txt'));
    const c = check('crawler_oai_searchbot', { robots });
    expect(c.status).toBe('pass');
    expect(c.evidence).toContain('User-agent: OAI-SearchBot');
    expect(check('crawler_gptbot', { robots }).status).toBe('fail');
  });

  it('missing robots.txt (404) → allowed by default', () => {
    const c = check('crawler_gptbot', { robots: status('robots.txt', 404) });
    expect(c.status).toBe('pass');
    expect(c.evidence).toMatch(/allowed by default/);
  });

  it('robots.txt that returns an HTML page (soft 404) → allowed', () => {
    expect(check('crawler_claudebot', { robots: ok('robots.txt', page('<p>Not found</p>')) }).status).toBe('pass');
  });

  it('robots.txt timeout or 5xx/403 → couldn’t check', () => {
    expect(check('crawler_gptbot', { robots: netError('robots.txt') }).status).toBe('unknown');
    expect(check('crawler_gptbot', { robots: status('robots.txt', 503) }).status).toBe('unknown');
    expect(check('crawler_gptbot', { robots: status('robots.txt', 403) }).status).toBe('unknown');
    expect(check('crawler_gptbot', { robots: netError('robots.txt') }).earned).toBe(0);
  });

  describe('llms_txt', () => {
    it('passes for a non-empty text file', () => {
      const c = check('llms_txt');
      expect(c.status).toBe('pass');
      expect(c.earned).toBe(5);
      expect(c.evidence).toContain('Maria Lopez Realty');
    });
    it('fails when missing', () => {
      expect(check('llms_txt', { llms: status('llms.txt', 404) }).status).toBe('fail');
    });
    it('fails when empty', () => {
      expect(check('llms_txt', { llms: ok('llms.txt', '   \n ') }).status).toBe('fail');
    });
    it('fails when the server returns an HTML page instead', () => {
      expect(check('llms_txt', { llms: ok('llms.txt', page('<h1>Oops</h1>')) }).status).toBe('fail');
    });
    it('is unknown on a network error', () => {
      expect(check('llms_txt', { llms: netError('llms.txt') }).status).toBe('unknown');
    });
  });
});

describe('B) Local answer content', () => {
  describe('question_headings', () => {
    it('passes with 3+ question headings', () => {
      const c = check('question_headings');
      expect(c.status).toBe('pass');
      expect(c.earned).toBe(10);
    });
    it('fails with none', () => {
      expect(check('question_headings', { html: bad() }).status).toBe('fail');
    });
    it('fails with only 2', () => {
      const html = page('<h2>How do I sell?</h2><h3>Why us?</h3><h2>Listings</h2>');
      const c = check('question_headings', { html });
      expect(c.status).toBe('fail');
      expect(c.evidence).toContain('Only 2');
    });
    it('counts who/what/how/why/best starters without a "?"', () => {
      const html = page('<h2>Best realtor in town</h2><h2>What we do</h2><h3>Who we serve</h3>');
      expect(check('question_headings', { html }).status).toBe('pass');
    });
    it('counts Spanish questions', () => {
      const html = page('<h2>¿Cuánto vale mi casa</h2><h2>¿Cómo vendo rápido?</h2><h3>Por qué elegirnos</h3>');
      expect(check('question_headings', { html }).status).toBe('pass');
    });
    it('ignores H4+ and does not count "whatever" as "what"', () => {
      const html = page('<h4>How?</h4><h2>Whatever happens</h2><h2>Bestow</h2><h2>Howdy</h2>');
      expect(check('question_headings', { html }).status).toBe('fail');
    });
  });

  describe('faq_section', () => {
    it('passes for a "Frequently Asked Questions" heading', () => {
      const c = check('faq_section');
      expect(c.status).toBe('pass');
      expect(c.evidence).toContain('Frequently Asked Questions');
    });
    it('passes for an element with id="faq"', () => {
      expect(check('faq_section', { html: page('<div id="faq"><p>Q and A</p></div>') }).status).toBe('pass');
    });
    it('passes for 2+ <details><summary> blocks', () => {
      const html = page('<details><summary>Q1</summary>A</details><details><summary>Q2</summary>B</details>');
      expect(check('faq_section', { html }).status).toBe('pass');
    });
    it('fails when absent', () => {
      expect(check('faq_section', { html: bad() }).status).toBe('fail');
    });
  });

  describe('location_in_title', () => {
    it('passes when the title names the city/state', () => {
      const c = check('location_in_title');
      expect(c.status).toBe('pass');
      expect(c.evidence).toMatch(/Title names/);
    });
    it('passes for a county name in the H1', () => {
      const html = page('<h1>Homes for sale in Bergen County</h1>', '<title>Smith Realty</title>');
      const c = check('location_in_title', { html });
      expect(c.status).toBe('pass');
      expect(c.evidence).toContain('Bergen County');
    });
    it('passes for "City, ST" with an ambiguous code', () => {
      expect(check('location_in_title', { html: page('', '<title>Homes in Portland, OR</title>') }).status).toBe('pass');
    });
    it('does not treat the word "OR" as Oregon', () => {
      expect(check('location_in_title', { html: page('<h1>Buy OR Sell Today</h1>', '<title>Agent</title>') }).status).toBe(
        'fail',
      );
    });
    it('fails for a generic title', () => {
      expect(check('location_in_title', { html: bad() }).status).toBe('fail');
    });
  });

  describe('word_count', () => {
    it('passes with 600+ visible words', () => {
      const c = check('word_count');
      expect(c.status).toBe('pass');
    });
    it('fails with a short page', () => {
      expect(check('word_count', { html: bad() }).status).toBe('fail');
    });
    it('passes at exactly 600 words and fails at 599', () => {
      expect(check('word_count', { html: page(`<p>${words(600)}</p>`) }).status).toBe('pass');
      expect(check('word_count', { html: page(`<p>${words(599)}</p>`) }).status).toBe('fail');
    });
    it('ignores scripts, styles and hidden text', () => {
      const hidden = `<script>${words(700)}</script><style>/* ${words(700)} */</style><div hidden>${words(700)}</div><div style="display: none">${words(700)}</div>`;
      const c = check('word_count', { html: page(`<p>${words(10)}</p>${hidden}`) });
      expect(c.status).toBe('fail');
      expect(c.evidence).toContain('10 words');
    });
    it('separates words across tags', () => {
      const html = page(`<p>${words(300)}</p><p>${words(300)}</p>`);
      expect(check('word_count', { html }).status).toBe('pass');
    });
  });

  describe('direct_answer', () => {
    it('passes for a short answer right under a question heading', () => {
      const c = check('direct_answer');
      expect(c.status).toBe('pass');
      expect(c.evidence).toContain('How much is my home worth');
    });
    it('fails with no question headings', () => {
      expect(check('direct_answer', { html: bad() }).status).toBe('fail');
    });
    it('fails when the answer is too long', () => {
      const html = page(`<h2>How do I sell?</h2><p>${'x '.repeat(200)}</p>`);
      const c = check('direct_answer', { html });
      expect(c.status).toBe('fail');
      expect(c.evidence).toMatch(/characters/);
    });
    it('fails when the answer is too short', () => {
      expect(check('direct_answer', { html: page('<h2>Why us?</h2><p>We rock.</p>') }).status).toBe('fail');
    });
    it('fails when the next thing is another heading', () => {
      expect(
        check('direct_answer', { html: page('<h2>Why us?</h2><h2>Next</h2><p>An answer that is long enough to count here ok.</p>') })
          .status,
      ).toBe('fail');
    });
    it('handles the wrapper pattern <div><h3>Q?</h3></div><div><p>A</p></div>', () => {
      const html = page(
        '<div><h3>What does a buyer agent cost?</h3></div><div><p>In most NJ sales the seller pays the buyer agent, so buyers pay nothing.</p></div>',
      );
      expect(check('direct_answer', { html }).status).toBe('pass');
    });
  });
});

describe('C) Structured data', () => {
  describe('jsonld_present', () => {
    it('passes with valid JSON-LD', () => {
      const c = check('jsonld_present');
      expect(c.status).toBe('pass');
      expect(c.evidence).toContain('RealEstateAgent');
    });
    it('fails when only invalid JSON-LD exists', () => {
      const c = check('jsonld_present', { html: bad() });
      expect(c.status).toBe('fail');
      expect(c.evidence).toMatch(/none are valid/);
    });
    it('fails when there is none', () => {
      expect(check('jsonld_present', { html: page('<p>hi</p>') }).status).toBe('fail');
    });
  });

  const ld = (obj: unknown) => page('', `<title>t</title><script type="application/ld+json">${JSON.stringify(obj)}</script>`);

  describe('business_schema', () => {
    it('passes for RealEstateAgent inside @graph', () => {
      expect(check('business_schema').status).toBe('pass');
    });
    it('passes for Organization', () => {
      expect(check('business_schema', { html: ld({ '@type': 'Organization', name: 'X' }) }).status).toBe('pass');
    });
    it('passes for a LocalBusiness subtype and array @type', () => {
      expect(check('business_schema', { html: ld({ '@type': ['Thing', 'Plumber'] }) }).status).toBe('pass');
    });
    it('passes for full schema.org URL types', () => {
      expect(check('business_schema', { html: ld({ '@type': 'http://schema.org/LocalBusiness' }) }).status).toBe('pass');
    });
    it('fails for WebSite only', () => {
      expect(check('business_schema', { html: ld({ '@type': 'WebSite' }) }).status).toBe('fail');
    });
  });

  describe('faq_schema', () => {
    it('passes for FAQPage with questions', () => {
      const c = check('faq_schema');
      expect(c.status).toBe('pass');
      expect(c.evidence).toContain('2 questions');
    });
    it('fails without FAQPage', () => {
      expect(check('faq_schema', { html: bad() }).status).toBe('fail');
    });
  });

  describe('same_as', () => {
    it('passes with sameAs profile links', () => {
      const c = check('same_as');
      expect(c.status).toBe('pass');
      expect(c.evidence).toContain('zillow.com');
    });
    it('passes with a single sameAs string', () => {
      expect(check('same_as', { html: ld({ '@type': 'Organization', sameAs: 'https://facebook.com/x' }) }).status).toBe('pass');
    });
    it('fails with no sameAs or non-URL values', () => {
      expect(check('same_as', { html: ld({ '@type': 'Organization', sameAs: ['not a url'] }) }).status).toBe('fail');
      expect(check('same_as', { html: bad() }).status).toBe('fail');
    });
  });

  describe('open_graph', () => {
    it('passes with title, description and image', () => {
      expect(check('open_graph').status).toBe('pass');
    });
    it('fails and lists what is missing', () => {
      const html = page('', '<meta property="og:title" content="T"><meta property="og:image" content="">');
      const c = check('open_graph', { html });
      expect(c.status).toBe('fail');
      expect(c.evidence).toContain('og:description');
      expect(c.evidence).toContain('og:image');
      expect(c.evidence).not.toContain('og:title');
    });
  });
});

describe('D) Trust & local signals', () => {
  describe('https', () => {
    it('passes for https', () => {
      expect(check('https').status).toBe('pass');
    });
    it('fails for http', () => {
      expect(check('https', { finalUrl: 'http://example-realtor.com/' }).status).toBe('fail');
    });
  });

  describe('sitemap', () => {
    it('passes for a valid XML sitemap', () => {
      const c = check('sitemap');
      expect(c.status).toBe('pass');
      expect(c.evidence).toContain('2 links');
    });
    it('passes for a sitemap index', () => {
      expect(check('sitemap', { sitemap: ok('sitemap.xml', '<sitemapindex><sitemap><loc>x</loc></sitemap></sitemapindex>') }).status).toBe(
        'pass',
      );
    });
    it('fails when missing', () => {
      expect(check('sitemap', { sitemap: status('sitemap.xml', 404) }).status).toBe('fail');
    });
    it('fails when a 200 page is not XML (soft 404)', () => {
      expect(check('sitemap', { sitemap: ok('sitemap.xml', page('<h1>Home</h1>')) }).status).toBe('fail');
    });
    it('is unknown on network error', () => {
      expect(check('sitemap', { sitemap: netError('sitemap.xml') }).status).toBe('unknown');
    });
  });

  describe('canonical', () => {
    it('passes with a canonical link', () => {
      expect(check('canonical').status).toBe('pass');
    });
    it('passes with an uppercase rel', () => {
      expect(check('canonical', { html: page('', '<link rel="Canonical" href="/x">') }).status).toBe('pass');
    });
    it('fails without one or with empty href', () => {
      expect(check('canonical', { html: bad() }).status).toBe('fail');
      expect(check('canonical', { html: page('', '<link rel="canonical" href="">') }).status).toBe('fail');
    });
  });

  describe('about_link', () => {
    it('passes with an /about-us link', () => {
      expect(check('about_link').status).toBe('pass');
    });
    it('passes with "Meet the Team" text', () => {
      expect(check('about_link', { html: page('<a href="/people">Meet the Team</a>') }).status).toBe('pass');
    });
    it('passes with Spanish "Sobre nosotros"', () => {
      expect(check('about_link', { html: page('<a href="/equipo">Sobre nosotros</a>') }).status).toBe('pass');
    });
    it('fails without one, and ignores javascript: links', () => {
      expect(check('about_link', { html: bad() }).status).toBe('fail');
      expect(check('about_link', { html: page('<a href="javascript:about()">x</a>') }).status).toBe('fail');
    });
  });

  describe('maps_link', () => {
    it('passes with a maps.app.goo.gl link', () => {
      expect(check('maps_link').status).toBe('pass');
    });
    it('passes with only an embedded Google Map', () => {
      expect(check('maps_link', { html: page('<iframe src="https://www.google.com/maps/embed?pb=1"></iframe>') }).status).toBe(
        'pass',
      );
    });
    it('passes with a Google Business Profile link', () => {
      expect(check('maps_link', { html: page('<a href="https://g.page/my-business">Reviews</a>') }).status).toBe('pass');
    });
    it('fails without one, and is not fooled by lookalike domains', () => {
      expect(check('maps_link', { html: bad() }).status).toBe('fail');
      expect(check('maps_link', { html: page('<a href="https://evil.com/?google.com/maps">x</a>') }).status).toBe('fail');
    });
  });

  describe('contact_info', () => {
    it('passes with phone and street address', () => {
      const c = check('contact_info');
      expect(c.status).toBe('pass');
      expect(c.evidence).toContain('Market Street');
    });
    it('passes with a license number alone', () => {
      expect(check('contact_info', { html: page('<p>NJ Real Estate License #0123456</p>') }).status).toBe('pass');
      expect(check('contact_info', { html: page('<p>DRE# 01234567</p>') }).status).toBe('pass');
    });
    it('fails with phone only', () => {
      const c = check('contact_info', { html: page('<p>Call (973) 555-0142</p>') });
      expect(c.status).toBe('fail');
      expect(c.evidence).toMatch(/no street address/);
    });
    it('fails with address only', () => {
      expect(check('contact_info', { html: page('<p>Visit 55 Main St, Clifton</p>') }).status).toBe('fail');
    });
    it('uses a tel: link and schema streetAddress', () => {
      const html = page(
        '<a href="tel:+12015550100">Call</a>',
        '<script type="application/ld+json">{"@type":"LocalBusiness","address":{"@type":"PostalAddress","streetAddress":"9 Oak Ave"}}</script>',
      );
      expect(check('contact_info', { html }).status).toBe('pass');
    });
    it('fails with nothing', () => {
      expect(check('contact_info', { html: bad() }).status).toBe('fail');
    });
  });
});

describe('overall scoring', () => {
  it('the good fixture scores 100 and is green', () => {
    const r = scoreSite(inputs());
    const failed = r.checks.filter((c) => c.status !== 'pass').map((c) => `${c.id}: ${c.evidence}`);
    expect(failed).toEqual([]);
    expect(r.score).toBe(100);
    expect(r.band).toBe('green');
    expect(r.bandLabel).toBe('AI-ready');
    expect(r.topFixes).toEqual([]);
    expect(r.categories.map((c) => [c.id, c.earned, c.points])).toEqual([
      ['crawler', 20, 20],
      ['content', 30, 30],
      ['schema', 25, 25],
      ['trust', 25, 25],
    ]);
  });

  it('the bad fixture scores red', () => {
    const r = scoreSite(
      inputs({
        html: fixture('bad.html'),
        finalUrl: 'http://example-realtor.com/',
        robots: ok('robots.txt', fixture('robots-block-all.txt')),
        llms: status('llms.txt', 404),
        sitemap: status('sitemap.xml', 404),
      }),
    );
    expect(r.score).toBe(0);
    expect(r.band).toBe('red');
    expect(r.domain).toBe('example-realtor.com');
  });

  it('unknown checks earn nothing and are not offered as fixes', () => {
    const r = scoreSite(inputs({ robots: netError('robots.txt') }));
    expect(r.score).toBe(85);
    expect(r.topFixes).toEqual([]);
  });

  it('top fixes are the 3 failed checks worth the most points', () => {
    const r = scoreSite(inputs({ html: fixture('bad.html') }));
    expect(r.topFixes).toHaveLength(3);
    expect(r.topFixes.map((f) => f.id)).toEqual(['question_headings', 'business_schema', 'faq_section']);
    expect(r.topFixes[0].points).toBe(10);
    expect(r.topFixes[0].fix.length).toBeGreaterThan(10);
  });

  it('topFixes ignores passes and unknowns', () => {
    const checks = runChecks(inputs({ llms: netError('llms.txt'), sitemap: status('sitemap.xml', 404) }));
    expect(topFixes(checks).map((f) => f.id)).toEqual(['sitemap']);
  });

  it('band boundaries: 49 red, 50 yellow, 74 yellow, 75 green', () => {
    expect(bandFor(0)).toBe('red');
    expect(bandFor(49)).toBe('red');
    expect(bandFor(50)).toBe('yellow');
    expect(bandFor(74)).toBe('yellow');
    expect(bandFor(75)).toBe('green');
    expect(bandFor(100)).toBe('green');
    expect(BANDS.map((b) => b.id)).toEqual(['green', 'yellow', 'red']);
  });

  it('every check result has the required shape', () => {
    for (const c of runChecks(inputs({ html: fixture('bad.html') }))) {
      expect(Object.keys(c).sort()).toEqual(['category', 'earned', 'evidence', 'fix', 'id', 'label', 'points', 'status'].sort());
      expect(['pass', 'fail', 'unknown']).toContain(c.status);
      expect(c.evidence.length).toBeGreaterThan(0);
    }
  });

  it('never leaks HTML into evidence', () => {
    const html = page(
      '<h2>How &lt;script&gt;alert(1)&lt;/script&gt; works?</h2><h2>Why <b>bold</b>?</h2><h2>What <img src=x onerror=alert(1)>?</h2>',
      '<title>&lt;img src=x onerror=alert(1)&gt; in Newark</title>',
    );
    for (const c of runChecks(inputs({ html }))) {
      expect(c.evidence).not.toMatch(/[<>]/);
    }
  });
});
