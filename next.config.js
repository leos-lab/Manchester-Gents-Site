const DEFAULT_PRIMARY_URL = 'https://manchestergents.com';
const LOCAL_FALLBACK_URL = 'http://localhost:3000';

function parseDomainList(raw) {
  return (raw || '')
    .split(',')
    .map((url) => url.trim())
    .filter(Boolean)
    .map((url) => {
      try {
        return new URL(url).origin;
      } catch (err) {
        console.warn(`Ignoring invalid NEXTAUTH_URL entry: ${url}`, err);
        return null;
      }
    })
    .filter(Boolean);
}

function pickPrimary(urls) {
  const preferred = urls.find((url) => {
    try {
      const host = new URL(url).hostname.replace(/^www\./, '');
      return host === 'manchestergents.com';
    } catch {
      return false;
    }
  });
  const candidate = preferred || urls[0] || DEFAULT_PRIMARY_URL;
  try {
    return new URL(candidate).origin;
  } catch {
    return DEFAULT_PRIMARY_URL;
  }
}

const parsedOrigins = parseDomainList(process.env.NEXTAUTH_URL);
const primaryOrigin = pickPrimary(parsedOrigins.length ? parsedOrigins : [LOCAL_FALLBACK_URL]);
const allowedOriginsEnv = Array.from(new Set([primaryOrigin, ...(parsedOrigins.length ? parsedOrigins : [LOCAL_FALLBACK_URL])])); // dedupe with preferred first

// Ensure NextAuth sees a single canonical host (helps when NEXTAUTH_URL is comma-separated)
process.env.NEXTAUTH_URL = primaryOrigin;

// Without the CSP, which only middleware.js sends (it depends on the stage, and
// on OpenNext a header set here would win over the middleware's).
const { BASE_HEADERS } = require('./lib/securityHeaders.cjs');

/** @type {import('next').NextConfig} */
const nextConfig = {
  poweredByHeader: false,
  // Only loaded on Cloudflare Workers (lib/email.js); it imports cloudflare:sockets.
  serverExternalPackages: ['worker-mailer'],
  experimental: {
    serverActions: {
      // Support multiple domains for NextAuth/Server Actions (comma-separated)
      allowedOrigins: allowedOriginsEnv
    }
  },
  // Test copies (dev, UAT, *.workers.dev) must not be indexed by search engines.
  async headers() {
    return [
      { source: '/:path*', headers: BASE_HEADERS },
      // Hashed build files never change.
      { source: '/_next/static/:path*', headers: [{ key: 'Cache-Control', value: 'public, max-age=31536000, immutable' }] },
      // The service worker is checked with the server on every visit, so a fix reaches everyone (public/_headers on Workers).
      { source: '/sw.js', headers: [{ key: 'Cache-Control', value: 'no-cache' }] },
      {
        source: '/:path*',
        has: [{ type: 'host', value: '(dev|uat)\\..*|.*\\.workers\\.dev' }],
        headers: [{ key: 'X-Robots-Tag', value: 'noindex, nofollow' }]
      }
    ];
  },
  images: {
    // Pinstripe already serves sized images, and Workers has no image optimiser.
    unoptimized: true,
    remotePatterns: [
      {
        protocol: 'https',
        hostname: '**'
      }
    ]
  }
};

module.exports = nextConfig;

// `next dev` gets the Cloudflare bindings (Hyperdrive etc.) from wrangler.jsonc.
if (process.env.CF_DEV === '1') {
  require('@opennextjs/cloudflare').initOpenNextCloudflareForDev();
}
