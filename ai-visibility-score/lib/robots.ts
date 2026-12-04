/**
 * Minimal, spec-aligned robots.txt evaluator (RFC 9309):
 *  - groups start with one or more `User-agent` lines
 *  - the most specific matching group wins; `*` is the fallback
 *  - longest matching rule wins; on a tie, Allow wins
 *  - supports `*` wildcards and `$` end anchors
 */
export interface RobotsGroup {
  agents: string[];
  rules: { allow: boolean; path: string }[];
}

export interface RobotsVerdict {
  allowed: boolean;
  /** which group applied: the agent token, '*' or null (no group → allowed) */
  matchedAgent: string | null;
  /** the rule that decided it, e.g. "Disallow: /" */
  rule: string | null;
}

export function parseRobots(txt: string): { groups: RobotsGroup[]; sitemaps: string[] } {
  const groups: RobotsGroup[] = [];
  const sitemaps: string[] = [];
  let current: RobotsGroup | null = null;
  let lastWasAgent = false;

  for (const rawLine of txt.split(/\r\n|\r|\n/)) {
    const line = rawLine.replace(/#.*$/, '').trim();
    if (!line) continue;
    const idx = line.indexOf(':');
    if (idx === -1) continue;
    const key = line.slice(0, idx).trim().toLowerCase();
    const value = line.slice(idx + 1).trim();

    if (key === 'user-agent') {
      if (!current || !lastWasAgent) {
        current = { agents: [], rules: [] };
        groups.push(current);
      }
      current.agents.push(value.toLowerCase());
      lastWasAgent = true;
    } else if (key === 'allow' || key === 'disallow') {
      lastWasAgent = false;
      if (!current) continue; // rules before any user-agent are ignored
      // empty Disallow = allow everything; it adds no rule
      if (value === '') continue;
      current.rules.push({ allow: key === 'allow', path: value });
    } else if (key === 'sitemap') {
      if (value) sitemaps.push(value);
    } else {
      lastWasAgent = false;
    }
  }
  return { groups, sitemaps };
}

function ruleMatches(rulePath: string, path: string): boolean {
  const anchored = rulePath.endsWith('$');
  const body = anchored ? rulePath.slice(0, -1) : rulePath;
  const re = body
    .split('*')
    .map((p) => p.replace(/[.+?^${}()|[\]\\]/g, '\\$&'))
    .join('.*');
  return new RegExp('^' + re + (anchored ? '$' : '')).test(path);
}

export function isAllowed(txt: string, botToken: string, path = '/'): RobotsVerdict {
  const { groups } = parseRobots(txt);
  const token = botToken.toLowerCase();

  // Specific group: user-agent value equals the token (or is a prefix-token of it, per RFC)
  let applicable = groups.filter((g) => g.agents.some((a) => a !== '*' && a === token));
  let matchedAgent: string | null = applicable.length ? botToken : null;
  if (!applicable.length) {
    applicable = groups.filter((g) => g.agents.includes('*'));
    matchedAgent = applicable.length ? '*' : null;
  }
  if (!applicable.length) return { allowed: true, matchedAgent: null, rule: null };

  // Merge all applicable groups (RFC 9309 §2.2.1)
  const rules = applicable.flatMap((g) => g.rules);
  let best: { allow: boolean; path: string } | null = null;
  for (const r of rules) {
    if (!ruleMatches(r.path, path)) continue;
    const len = r.path.length;
    if (!best || len > best.path.length || (len === best.path.length && r.allow && !best.allow)) {
      best = r;
    }
  }
  if (!best) return { allowed: true, matchedAgent, rule: null };
  return {
    allowed: best.allow,
    matchedAgent,
    rule: `${best.allow ? 'Allow' : 'Disallow'}: ${best.path}`,
  };
}
