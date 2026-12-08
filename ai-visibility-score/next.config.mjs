/**
 * Sites allowed to show this app inside an <iframe> (your GHL pages).
 * Set FRAME_ANCESTORS in Vercel as a space-separated list to override, e.g.
 *   FRAME_ANCESTORS="https://aileadfinders.com https://*.aileadfinders.com"
 */
const DEFAULT_FRAME_ANCESTORS = [
  'https://aileadfinders.com',
  'https://*.aileadfinders.com',
  'https://*.leadconnectorhq.com',
  'https://*.msgsndr.com',
  'https://*.gohighlevel.com',
].join(' ');
const frameAncestors = (process.env.FRAME_ANCESTORS || DEFAULT_FRAME_ANCESTORS)
  .split(/\s+/)
  .filter((s) => /^(https:\/\/[a-z0-9*.-]+|http:\/\/localhost)(:\d+)?$/i.test(s))
  .join(' ');

/** @type {import('next').NextConfig} */
const securityHeaders = [
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'Content-Security-Policy', value: `frame-ancestors 'self' ${frameAncestors}` },
  { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
];

const nextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  experimental: {
    serverComponentsExternalPackages: ['cheerio', 'undici'],
  },
  async headers() {
    return [{ source: '/(.*)', headers: securityHeaders }];
  },
};

export default nextConfig;
