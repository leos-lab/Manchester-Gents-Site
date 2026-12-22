// Security headers for every response. Pure: no Next.js, no process.env.
//
// Where each set goes (see docs/superpowers/specs/2026-12-22-launch-features-design.md, part 2):
// - middleware.js: the whole set, CSP included, on every page and API reply
//   (its own redirects and 503s, and the responses it lets through). The CSP
//   is built per request from the stage's own settings: CHAT_SERVER_URL is a
//   runtime var in wrangler.jsonc, NEXT_PUBLIC_PINSTRIPE_API_URL is baked in
//   from cloudflare/<stage>.build.env.
// - next.config.js headers(): the headers without a CSP, for pages and files
//   the middleware doesn't see (Vercel's public files, /_next/image). On
//   OpenNext, next.config headers win over the middleware's when both set the
//   same one, so the CSP must only come from the middleware.
// - public/_headers: files Workers Static Assets serves before the Worker
//   runs (/_next/static, /sw.js, /icons...). It can't know the stage, so it
//   has STATIC_FILE_CSP, which allows nothing but the site itself.
//   test/securityHeaders.test.mjs checks the file against this one.

const BASE_HEADERS = [
  { key: 'Strict-Transport-Security', value: 'max-age=31536000; includeSubDomains' },
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  // Geolocation stays on for the site itself: "Share location" in the
  // website's chat uses navigator.geolocation (components/chat/ChatApp.js).
  { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=(self), payment=()' }
];

// Pinstripe's backup copies of gallery photos (ImgBB). The photo pages fall
// back to them when Pinstripe can't serve a file, and Pinstripe's own file
// route redirects there when a file is missing from its storage. Allowed for
// images and for connections: saving a photo fetches it, redirect included.
const PINSTRIPE_BACKUP_IMAGES = 'https://i.ibb.co';

// For files only (scripts, styles, images, the service worker): the service
// worker only fetches this site, and nothing else here is a page.
const STATIC_FILE_CSP = "default-src 'self'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'; object-src 'none'";

// The origin of a configured URL, if it uses one of the given protocols.
function originOf(url, protocols) {
  if (!url) return null;
  try {
    const parsed = new URL(String(url).trim());
    return protocols.includes(parsed.protocol) ? parsed.origin : null;
  } catch {
    return null;
  }
}

// The chat server's WebSocket origin, from CHAT_SERVER_URL (wss://host/ws).
// new URL('wss://…').origin is "null", so it's put together by hand.
function chatOrigin(url) {
  if (!url) return null;
  try {
    const parsed = new URL(String(url).trim());
    return ['ws:', 'wss:'].includes(parsed.protocol) ? `${parsed.protocol}//${parsed.host}` : null;
  } catch {
    return null;
  }
}

// The Content-Security-Policy for pages, for one stage.
//   chatServerUrl   CHAT_SERVER_URL (wss://chat-dev.manchestergents.com/ws)
//   pinstripeApiUrl NEXT_PUBLIC_PINSTRIPE_API_URL (https://api.pinstripehq.com)
//   dev             `next dev`: React's dev build needs eval
function buildCsp({ chatServerUrl, pinstripeApiUrl, dev = false } = {}) {
  const pinstripe = originOf(pinstripeApiUrl, ['https:', 'http:']);
  const chat = chatOrigin(chatServerUrl);
  const backup = pinstripe && PINSTRIPE_BACKUP_IMAGES;
  const list = (...items) => items.filter(Boolean).join(' ');
  return [
    "default-src 'self'",
    // Next's inline bootstrap and RSC payload scripts. Nonces would make every
    // page dynamic and uncacheable on OpenNext.
    `script-src ${list("'self'", "'unsafe-inline'", dev && "'unsafe-eval'")}`,
    "style-src 'self' 'unsafe-inline'",
    // Link-preview pictures come through this site (/api/v1/link-preview/…/image),
    // and chat photos through /api/v1/chat/messages/…/image; blob: is a photo
    // still sending.
    `img-src ${list("'self'", 'data:', 'blob:', pinstripe, backup)}`,
    "font-src 'self' data:",
    // The chat server, and Pinstripe (or its backup) for gallery reads, uploads
    // and downloads.
    `connect-src ${list("'self'", chat, pinstripe, backup)}`,
    "worker-src 'self'",
    "manifest-src 'self'",
    "frame-ancestors 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "object-src 'none'"
  ].join('; ');
}

// The whole set for pages and API replies on one stage. reportOnly (the
// CSP_REPORT_ONLY switch) sends the CSP as Content-Security-Policy-Report-Only,
// a way back if the enforced policy breaks something after a deploy.
function securityHeaders({ chatServerUrl, pinstripeApiUrl, reportOnly = false, dev = false } = {}) {
  return [
    ...BASE_HEADERS,
    {
      key: reportOnly ? 'Content-Security-Policy-Report-Only' : 'Content-Security-Policy',
      value: buildCsp({ chatServerUrl, pinstripeApiUrl, dev })
    }
  ];
}

const STATIC_FILE_HEADERS = [...BASE_HEADERS, { key: 'Content-Security-Policy', value: STATIC_FILE_CSP }];

module.exports = { BASE_HEADERS, STATIC_FILE_CSP, STATIC_FILE_HEADERS, PINSTRIPE_BACKUP_IMAGES, buildCsp, securityHeaders };
