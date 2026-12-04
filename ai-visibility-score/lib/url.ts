import { ScanError } from './errors';
import { checkHostname } from './ssrf';

const DANGEROUS_SCHEME = /^(?:javascript|data|file|ftp|ftps|mailto|blob|about|vbscript|gopher|ws|wss|chrome|view-source|tel|sms|ssh|smb|ldap|dict|jar):/i;

/** Validate a URL we are about to request (also used for every redirect hop). */
export function assertFetchableUrl(url: URL): void {
  if (url.protocol !== 'http:' && url.protocol !== 'https:') throw new ScanError('invalid_url', 'scheme');
  if (url.username || url.password) throw new ScanError('invalid_url', 'credentials in URL');
  if (url.port && url.port !== '80' && url.port !== '443') throw new ScanError('blocked_address', 'non-standard port');
  checkHostname(url.hostname);
}

/**
 * Turn what a person typed ("www.Site.com/contact?x=1", "http://site.com")
 * into a clean origin URL ("https://www.site.com/"). Paths, queries and
 * fragments are dropped. Throws ScanError('invalid_url' | 'blocked_address').
 */
export function normalizeInput(raw: unknown): URL {
  if (typeof raw !== 'string') throw new ScanError('invalid_url');
  let s = raw.trim();
  if (!s || s.length > 2048 || /\s/.test(s)) throw new ScanError('invalid_url');
  if (s.startsWith('//')) s = 'https:' + s;
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(s)) {
    if (!/^https?:\/\//i.test(s)) throw new ScanError('invalid_url', 'scheme');
  } else if (DANGEROUS_SCHEME.test(s)) {
    throw new ScanError('invalid_url', 'scheme');
  } else {
    s = 'https://' + s;
  }
  let url: URL;
  try {
    url = new URL(s);
  } catch {
    throw new ScanError('invalid_url');
  }
  url.hostname = url.hostname.replace(/\.$/, '').toLowerCase();
  assertFetchableUrl(url);
  return new URL(`${url.protocol}//${url.host}/`);
}
