/**
 * SSRF protection.
 *  - isBlockedIp(): loopback, private, link-local, CGNAT, multicast, reserved,
 *    documentation, benchmarking, IPv4-mapped/NAT64/6to4 IPv6 forms, etc.
 *  - checkHostname(): rejects internal-looking hostnames and private IP literals.
 *  - makeSafeLookup(): a DNS lookup for the HTTP client that refuses to connect
 *    to a blocked address. Because it runs at connect time for every request
 *    (including redirects), it also defeats DNS-rebinding tricks.
 */
import dns, { type LookupAddress } from 'node:dns';
import net, { BlockList } from 'node:net';
import { ScanError } from './errors';

const blockList = new BlockList();
const V4 = [
  ['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16],
  ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.0.2.0', 24], ['192.31.196.0', 24], ['192.52.193.0', 24],
  ['192.88.99.0', 24], ['192.168.0.0', 16], ['192.175.48.0', 24], ['198.18.0.0', 15],
  ['198.51.100.0', 24], ['203.0.113.0', 24], ['224.0.0.0', 4], ['240.0.0.0', 4],
] as const;
const V6 = [
  // NOTE: no ::ffff:0:0/96 here — Node's BlockList would then match every IPv4
  // address. IPv4-mapped IPv6 is handled in isBlockedIp() instead.
  ['::', 128], ['::1', 128], ['::', 96], ['64:ff9b::', 96], ['64:ff9b:1::', 48], ['100::', 64],
  ['2001::', 23], ['2001:db8::', 32], ['2002::', 16], ['3fff::', 20], ['5f00::', 16], ['fc00::', 7],
  ['fe80::', 10], ['fec0::', 10], ['ff00::', 8],
] as const;
for (const [a, p] of V4) blockList.addSubnet(a, p, 'ipv4');
for (const [a, p] of V6) blockList.addSubnet(a, p, 'ipv6');

/** True if this IP must never be fetched. Unparseable input is treated as blocked. */
export function isBlockedIp(ip: string): boolean {
  const addr = ip.replace(/^\[|\]$/g, '').split('%')[0];
  const v = net.isIP(addr);
  if (v === 4) return blockList.check(addr, 'ipv4');
  if (v === 6) {
    // Canonicalize (e.g. ::ffff:127.0.0.1 → ::ffff:7f00:1), then refuse any
    // IPv4-mapped address outright: public sites never publish those in DNS.
    let canonical: string;
    try {
      canonical = new URL(`http://[${addr}]/`).hostname.replace(/^\[|\]$/g, '').toLowerCase();
    } catch {
      return true;
    }
    if (canonical.startsWith('::ffff:')) return true;
    return blockList.check(canonical, 'ipv6');
  }
  return true;
}

const BLOCKED_SUFFIXES = [
  'localhost', 'local', 'localdomain', 'internal', 'intranet', 'lan', 'home', 'corp', 'private',
  'home.arpa', 'test', 'invalid', 'example', 'onion',
];

/** Throws ScanError if the hostname is not an acceptable public name or IP. */
export function checkHostname(hostname: string): void {
  const host = hostname.replace(/\.$/, '').toLowerCase();
  if (!host) throw new ScanError('invalid_url');
  const literal = host.replace(/^\[|\]$/g, '');
  if (net.isIP(literal)) {
    if (isBlockedIp(literal)) throw new ScanError('blocked_address', `IP ${literal} is not public`);
    return;
  }
  for (const suffix of BLOCKED_SUFFIXES) {
    if (host === suffix || host.endsWith('.' + suffix)) throw new ScanError('blocked_address', `host ${host}`);
  }
  const labels = host.split('.');
  if (labels.length < 2) throw new ScanError('invalid_url', 'single-label host');
  if (host.endsWith('.arpa')) throw new ScanError('blocked_address', 'reverse DNS zone');
  const tld = labels[labels.length - 1];
  if (!/^(?:[a-z]{2,63}|xn--[a-z0-9-]{1,59})$/.test(tld)) throw new ScanError('invalid_url', 'bad TLD');
  for (const l of labels) {
    if (!l || l.length > 63 || !/^[a-z0-9_](?:[a-z0-9_-]*[a-z0-9_])?$/.test(l)) throw new ScanError('invalid_url', 'bad label');
  }
}

type LookupFn = (
  hostname: string,
  options: dns.LookupAllOptions,
  cb: (err: NodeJS.ErrnoException | null, addresses: LookupAddress[]) => void,
) => void;

type LookupCallback = (err: NodeJS.ErrnoException | null, address: string | LookupAddress[], family?: number) => void;

const blockedError = (ip: string) =>
  Object.assign(new Error(`Blocked address ${ip}`), { code: 'EBLOCKED' }) as NodeJS.ErrnoException;

/** DNS lookup for the HTTP client: resolves, then refuses any blocked address. */
export function makeSafeLookup(resolver: LookupFn = dns.lookup as unknown as LookupFn) {
  return function safeLookup(hostname: string, options: dns.LookupOptions | number | undefined, callback: LookupCallback) {
    const opts: dns.LookupOptions = typeof options === 'object' && options ? options : {};
    resolver(hostname, { family: opts.family as number | undefined, hints: opts.hints, all: true } as dns.LookupAllOptions, (err, addresses) => {
      if (err) return callback(err, []);
      if (!addresses || !addresses.length) {
        return callback(Object.assign(new Error(`ENOTFOUND ${hostname}`), { code: 'ENOTFOUND' }), []);
      }
      const bad = addresses.find((a) => isBlockedIp(a.address));
      if (bad) return callback(blockedError(bad.address), []);
      if (opts.all) return callback(null, addresses);
      return callback(null, addresses[0].address, addresses[0].family);
    });
  };
}

/** Resolve a hostname up front and make sure every address is public. */
export async function assertPublicHost(
  hostname: string,
  resolve: (h: string) => Promise<LookupAddress[]> = (h) => dns.promises.lookup(h, { all: true }),
): Promise<string[]> {
  checkHostname(hostname);
  const literal = hostname.replace(/^\[|\]$/g, '');
  if (net.isIP(literal)) return [literal];
  let addrs: LookupAddress[];
  try {
    addrs = await resolve(hostname);
  } catch {
    throw new ScanError('dns_failed', `could not resolve ${hostname}`);
  }
  if (!addrs.length) throw new ScanError('dns_failed');
  const bad = addrs.find((a) => isBlockedIp(a.address));
  if (bad) throw new ScanError('blocked_address', `${hostname} resolves to ${bad.address}`);
  return addrs.map((a) => a.address);
}
