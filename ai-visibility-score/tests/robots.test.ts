import { describe, expect, it } from 'vitest';
import { isAllowed, parseRobots } from '../lib/robots';

describe('robots.txt parser', () => {
  it('empty file allows everything', () => {
    expect(isAllowed('', 'GPTBot').allowed).toBe(true);
  });
  it('agent matching is case-insensitive', () => {
    expect(isAllowed('user-agent: gptbot\ndisallow: /', 'GPTBot').allowed).toBe(false);
  });
  it('a specific group replaces the * group entirely', () => {
    const txt = 'User-agent: *\nDisallow: /\n\nUser-agent: GPTBot\nDisallow: /private';
    expect(isAllowed(txt, 'GPTBot').allowed).toBe(true);
    expect(isAllowed(txt, 'ClaudeBot').allowed).toBe(false);
  });
  it('longest match wins; Allow wins ties', () => {
    expect(isAllowed('User-agent: *\nDisallow: /\nAllow: /$', 'X').allowed).toBe(true);
    expect(isAllowed('User-agent: *\nAllow: /\nDisallow: /', 'X').allowed).toBe(true);
    expect(isAllowed('User-agent: *\nDisallow: /*', 'X').allowed).toBe(false);
  });
  it('rules for other paths do not block the homepage', () => {
    expect(isAllowed('User-agent: *\nDisallow: /wp-admin/\nDisallow: /*?s=', 'X').allowed).toBe(true);
  });
  it('ignores comments and BOM-less junk lines', () => {
    expect(isAllowed('# hi\nUser-agent: GPTBot # the bot\nDisallow: / # all\nnonsense', 'GPTBot').allowed).toBe(false);
  });
  it('merges duplicate groups for the same agent', () => {
    const txt = 'User-agent: GPTBot\nAllow: /x\n\nUser-agent: GPTBot\nDisallow: /';
    expect(isAllowed(txt, 'GPTBot').allowed).toBe(false);
  });
  it('collects Sitemap lines', () => {
    expect(parseRobots('Sitemap: https://a.com/s.xml\nUser-agent: *\nSitemap: https://a.com/b.xml').sitemaps).toEqual([
      'https://a.com/s.xml',
      'https://a.com/b.xml',
    ]);
  });
  it('handles CRLF line endings', () => {
    expect(isAllowed('User-agent: *\r\nDisallow: /\r\n', 'X').allowed).toBe(false);
  });
});
