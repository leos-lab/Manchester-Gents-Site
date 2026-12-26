import { NextResponse } from 'next/server';
import { getToken } from 'next-auth/jwt';
import { requestHost, stageFromHost } from './lib/stage';
import { maintenanceHtml, MAINTENANCE_TEXT } from './lib/maintenancePage';
import { securityHeaders, withSecurityHeaders } from './lib/securityHeaders';
import { returnPath } from './lib/safeNext';
import { FROM_EMAIL, emailLinkPage, openInApp } from './lib/emailLinks';

function parseDateToMs(value) {
  if (!value) return null;
  const parsed = Date.parse(value);
  return Number.isNaN(parsed) ? null : parsed;
}

// The middleware asks the site's own API routes for gate settings. On Vercel
// preview deployments with Deployment Protection, those requests are blocked
// unless they carry the visitor's Vercel sign-in cookie (or the automation
// bypass secret), so forward both.
function internalFetch(req, pathname) {
  const url = req.nextUrl.clone();
  url.pathname = pathname;
  url.search = '';
  const headers = { 'x-mg-internal': '1' };
  const cookie = req.headers.get('cookie');
  if (cookie) headers.cookie = cookie;
  if (process.env.VERCEL_AUTOMATION_BYPASS_SECRET) {
    headers['x-vercel-protection-bypass'] = process.env.VERCEL_AUTOMATION_BYPASS_SECRET;
  }
  return fetch(url.toString(), { cache: 'no-store', headers, redirect: 'manual' });
}

// Site-wide settings (coming soon, photo notice, session version) are the same
// for every visitor, so each server instance keeps them for a few seconds
// instead of asking its own API on every request. Failed reads (database
// down) are never kept. "Log everyone out" can take up to SETTINGS_TTL_MS.
const SETTINGS_TTL_MS = 10_000;
const FAILURE_TTL_MS = 5_000;
const settingsCache = new Map();
async function cachedSetting(req, name, load) {
  const key = `${req.nextUrl.host}:${name}`;
  const hit = settingsCache.get(key);
  if (hit && hit.expires > Date.now()) return hit.value;
  const value = await load();
  // While the database is down, remember that for a few seconds too, so a
  // burst of visitors doesn't pile retries onto the N100.
  const ttl = value && !value.unavailable ? SETTINGS_TTL_MS : FAILURE_TTL_MS;
  settingsCache.set(key, { value, expires: Date.now() + ttl });
  return value;
}

// If the settings can't be read on a preview deployment, don't gate: the
// coming-soon page reads the database directly and would bounce visitors
// straight back, causing a redirect loop. Production still fails closed.
const IS_PREVIEW = (process.env.VERCEL_ENV || process.env.NEXT_PUBLIC_VERCEL_ENV) === 'preview';

const FALLBACK_COMING_SOON_ENABLED = process.env.NEXT_PUBLIC_COMING_SOON !== 'false';
const FALLBACK_DISABLE_AT_MS = parseDateToMs(process.env.NEXT_PUBLIC_COMING_SOON_DISABLE_AT);

// One internal call (/api/gate) for all three settings. On Workers the reply
// is also kept in the colo's cache for SETTINGS_TTL_MS, so a cold isolate
// usually doesn't need to call back into the Worker at all.
const GATE_CACHE_SECONDS = SETTINGS_TTL_MS / 1000;
const colocache = () => (typeof caches !== 'undefined' && caches.default ? caches.default : null);

function getGate(req) {
  return cachedSetting(req, 'gate', () => loadGate(req));
}

async function loadGate(req) {
  const cache = colocache();
  const cacheKey = cache ? new Request(`https://${req.nextUrl.host}/__mg-gate`) : null;
  try {
    if (cache) {
      const hit = await cache.match(cacheKey);
      if (hit) return await hit.json();
    }
    const res = await internalFetch(req, '/api/gate');
    if (!res.ok) return { unavailable: true };
    const data = await res.json();
    if (cache && !data.unavailable) {
      await cache.put(
        cacheKey,
        new Response(JSON.stringify(data), {
          headers: { 'Content-Type': 'application/json', 'Cache-Control': `max-age=${GATE_CACHE_SECONDS}` }
        })
      );
    }
    return data;
  } catch (error) {
    return { unavailable: true };
  }
}

async function getComingSoonState(req) {
  const gate = await getGate(req);
  const fallback = {
    enabled: IS_PREVIEW ? false : FALLBACK_COMING_SOON_ENABLED,
    disableAtMs: FALLBACK_DISABLE_AT_MS
  };
  if (!gate?.comingSoon) return { ...fallback, unavailable: true };
  const disableAtMs = gate.comingSoon.disableAt ? parseDateToMs(gate.comingSoon.disableAt) : null;
  return {
    enabled: typeof gate.comingSoon.enabled === 'boolean' ? gate.comingSoon.enabled : fallback.enabled,
    disableAtMs: Number.isNaN(disableAtMs) ? fallback.disableAtMs : disableAtMs,
    unavailable: Boolean(gate.unavailable)
  };
}

async function getPhotoNoticeState(req) {
  const gate = await getGate(req);
  if (!gate?.photoNotice) return { enabled: !IS_PREVIEW, updatedAtMs: null, unavailable: true };
  return {
    enabled: typeof gate.photoNotice.enabled === 'boolean' ? gate.photoNotice.enabled : !IS_PREVIEW,
    updatedAtMs: gate.photoNotice.updatedAt ? parseDateToMs(gate.photoNotice.updatedAt) : null
  };
}

// Cross-site request forgery: a browser request that changes something and
// carries the sign-in cookie must come from this site. The app (bearer token)
// and server-to-server callers (no Origin or Sec-Fetch-Site) aren't affected.
const SESSION_COOKIE = /(^|;\s*)(__Secure-)?next-auth\.session-token(\.\d+)?=/;
function isCrossSiteWrite(req) {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return false;
  if (req.headers.get('authorization')) return false;
  if (!SESSION_COOKIE.test(req.headers.get('cookie') || '')) return false;
  const origin = req.headers.get('origin');
  if (origin) {
    try {
      return new URL(origin).host !== requestHost(req.headers);
    } catch {
      return true;
    }
  }
  const site = req.headers.get('sec-fetch-site');
  return Boolean(site) && site !== 'same-origin' && site !== 'none';
}

// Maintenance (see lib/health.js; middleware can't import Prisma, so the
// switch is read here too). The app shows its maintenance screen for this reply.
// Read per request: on Cloudflare Workers, env vars aren't set yet when this module loads.
const maintenanceSwitchOn = () => ['1', 'true', 'on'].includes(String(process.env.MAINTENANCE_MODE || '').toLowerCase());

function maintenanceJson() {
  return NextResponse.json({ error: MAINTENANCE_TEXT, maintenance: true }, { status: 503, headers: { 'Cache-Control': 'no-store', 'Retry-After': '30' } });
}

// Pages get the branded "Back shortly" page; API callers (the app) get JSON.
function maintenanceResponse(isApi) {
  if (isApi) return maintenanceJson();
  return new NextResponse(maintenanceHtml(), {
    status: 503,
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'no-store',
      'Retry-After': '30',
      'X-Robots-Tag': 'noindex'
    }
  });
}

const STATIC_PUBLIC_PATH =
  /(^\/_next|^\/icons|^\/images|^\/fonts|^\/favicon\.ico$|^\/manifest\.json$|^\/site\.webmanifest$|^\/robots\.txt$|^\/sitemap\.xml$|\/opengraph-image$|\.[^/]+$)/;

// Paths middleware fetches internally (/api/gate, /api/beta-access),
// plus /api/health, which must answer even when the database (and so every gate) is down,
// and /api/visit (counting, open to anyone, which no gate should turn away).
// These must bail out before any network call, or a request to one of them re-enters
// middleware, which fetches them again, recursing exponentially.
const INTERNAL_STATUS_PATH = /^\/api\/(auth|gate|beta-access|health|visit)(\/|$)/;

// The offline page (app/offline/route.js), which the service worker caches
// when it installs: no gate, sign-in or database, so it caches the same for
// everyone and never as a redirect. /sw.js and /emoji/data.json already pass
// as STATIC_PUBLIC_PATH (and on Workers they're static files, served before
// the middleware runs).
const OFFLINE_PATH = /^\/offline\/?$/;

// What phones read to let our emails' links open the app (lib/appLinks.js): on
// every address, whatever the gates say, and never a redirect, which Apple
// doesn't follow.
const APP_LINK_FILE = /^\/\.well-known\/(apple-app-site-association|assetlinks\.json)$/;

// On dev and UAT, signed-in members who aren't beta testers can still see
// these; anything else sends them to Get the app to request access.
const BETA_PUBLIC_PATH = /^\/($|get-the-app|selected-beta-tester|privacy|guidelines|delete-account|login|register|forgot-password|reset-password|verify-email|coming-soon|photo-notice)/;
// The API calls those pages make (their own account, asking for access). Every
// other API answers 403 to them, so the test copies' real member data stays
// behind the beta (the app's own sign-in already refuses non-beta members).
const BETA_PUBLIC_API = /^\/api\/(auth|gate|health|beta-access|beta-requests|register|email|photo-notice|profile|member-photos|v1\/auth|v1\/me(\/avatar.*)?$)/;

// Requests from the iOS/Android app: the app's own API (/api/v1), sign-up,
// and anything it sends with its bearer token or its client header (see
// mobile/src/lib/api.js). Each route still checks who's asking itself; this
// only decides whether the coming-soon gate applies.
function isAppApiRequest(req, pathname) {
  if (/^\/api\/(v1|register)(\/|$)/.test(pathname)) return true;
  if ((req.headers.get('authorization') || '').startsWith('Bearer ')) return true;
  return req.headers.get('x-mg-client') === 'app';
}

async function hasBetaAccess(req) {
  try {
    const res = await internalFetch(req, '/api/beta-access');
    if (!res.ok) return true;
    const data = await res.json();
    return Boolean(data?.approved);
  } catch (error) {
    return true;
  }
}

// The security headers, with the CSP for this stage (lib/securityHeaders.cjs).
// Read per request, like the maintenance switch. The NEXT_PUBLIC_ ones are
// baked in at build time, so they have to be written out in full here.
// CSP_REPORT_ONLY=1 (a Worker secret) stops enforcing the CSP on pages and API
// replies without a redeploy.
const stageHeaders = () =>
  securityHeaders({
    chatServerUrl: process.env.CHAT_SERVER_URL,
    pinstripeApiUrl: process.env.NEXT_PUBLIC_PINSTRIPE_API_URL,
    pinstripeCdnUrl: process.env.NEXT_PUBLIC_PINSTRIPE_CDN_URL,
    stripePublishableKey: process.env.STRIPE_PUBLISHABLE_KEY,
    reportOnly: ['1', 'true', 'on'].includes(String(process.env.CSP_REPORT_ONLY || '').toLowerCase()),
    dev: process.env.NODE_ENV === 'development'
  });

export async function middleware(req) {
  return withSecurityHeaders(await gateRequest(req), stageHeaders());
}

async function gateRequest(req) {
  const { pathname, searchParams } = req.nextUrl;

  if (pathname.startsWith('/api/') && isCrossSiteWrite(req)) {
    return NextResponse.json({ error: 'This request came from another site.' }, { status: 403 });
  }

  if (APP_LINK_FILE.test(pathname)) return NextResponse.next();

  const isApi = pathname.startsWith('/api/');

  // manchestergents.com → www.manchestergents.com (sign-in cookies live on www).
  // API calls are answered on either host: redirecting a POST or a request
  // with an Authorization header isn't safe (clients may drop the body or header).
  if (!isApi && requestHost(req.headers).split(':')[0] === 'manchestergents.com') {
    const url = req.nextUrl.clone();
    url.host = 'www.manchestergents.com';
    url.protocol = 'https:';
    url.port = '';
    return NextResponse.redirect(url, 308);
  }

  // A link in one of our emails, on a phone without the app or on a computer:
  // on to the page itself, which has its own gates.
  const emailPage = emailLinkPage(pathname);
  if (emailPage) {
    const url = req.nextUrl.clone();
    url.pathname = emailPage;
    if (openInApp(emailPage)) url.searchParams.set(...FROM_EMAIL); // offers the app there
    const response = NextResponse.redirect(url, 307);
    response.headers.set('Cache-Control', 'no-store');
    return response;
  }

  if (INTERNAL_STATUS_PATH.test(pathname) || STATIC_PUBLIC_PATH.test(pathname) || OFFLINE_PATH.test(pathname)) {
    return NextResponse.next();
  }

  // MAINTENANCE_MODE=1 (e.g. during a prod migration): the whole site.
  if (maintenanceSwitchOn()) {
    return maintenanceResponse(isApi);
  }

  const comingSoon = await getComingSoonState(req);

  // Without the gate settings the database is down: pages get the maintenance
  // page instead of a redirect to /coming-soon (which needs the database too),
  // and API callers such as the app get a 503 they understand.
  if (comingSoon.unavailable && !IS_PREVIEW) {
    return maintenanceResponse(isApi);
  }
  const hasExpired = comingSoon.disableAtMs !== null && Date.now() >= comingSoon.disableAtMs;
  const comingSoonActive = comingSoon.enabled && !hasExpired;

  const isComingSoonPublicPath =
    pathname.startsWith('/coming-soon') ||
    pathname.startsWith('/api/auth') ||
    pathname.startsWith('/api/gate') ||
    // Legal pages, unsubscribe links and the link that confirms an email (people
    // join in the app meanwhile) must work while the site is "coming soon".
    /^\/(privacy|guidelines|photo-notice|delete-account|verify-email|adults-only)(\/|$)/.test(pathname) ||
    pathname.startsWith('/api/email/') ||
    // Stripe's messages about supporters; the route checks Stripe signed them.
    pathname === '/api/support/webhook' ||
    STATIC_PUBLIC_PATH.test(pathname);

  const currentSessionVersion = (await getGate(req))?.sessionVersion || null;

  let token = null;
  if (process.env.NEXTAUTH_SECRET) {
    try {
      token = await getToken({ req, secret: process.env.NEXTAUTH_SECRET });
    } catch (error) {
      // Ignore malformed or stale auth cookies; treat as unauthenticated.
      token = null;
    }
  }

  const hasValidVersion = Boolean(token?.sessionVersion) && Boolean(currentSessionVersion) && token.sessionVersion === currentSessionVersion;
  const validToken = hasValidVersion ? token : null;

  const isAdmin = validToken?.role === 'ADMIN';

  // Signed-out visitors stop here. Whether someone signed in is an admin is for
  // each page to say (lib/adminPage.js): the cookie's role is from sign-in, so
  // it's out of date for a member who has just been made an admin.
  if (/^\/admin(\/|$)/i.test(pathname) && !token && !comingSoonActive) {
    const redirectUrl = req.nextUrl.clone();
    redirectUrl.pathname = '/login';
    redirectUrl.search = '';
    redirectUrl.searchParams.set('redirect', '/admin');
    return NextResponse.redirect(redirectUrl);
  }

  // The app keeps working for everyone while the website shows coming soon.
  const isAppApi = isApi && isAppApiRequest(req, pathname);

  if (comingSoonActive && !isComingSoonPublicPath && !isAppApi) {
    // Other API callers get JSON they can read, not the coming-soon page.
    if (isApi && !isAdmin) {
      return NextResponse.json({ error: 'The site is coming soon.', comingSoon: true }, { status: 503, headers: { 'Cache-Control': 'no-store' } });
    }

    const isAdminLoginPath = pathname.startsWith('/login') || pathname.startsWith('/register');

    if (isAdminLoginPath && (isAdmin || searchParams.has('admin'))) {
      return NextResponse.next();
    }

    if (!isAdmin) {
      const redirectUrl = req.nextUrl.clone();
      redirectUrl.pathname = '/coming-soon';
      redirectUrl.search = '';
      if (searchParams.has('admin')) {
        redirectUrl.searchParams.set('admin', searchParams.get('admin') || '1');
      }
      // Campaign tags too, so the visit is counted as coming from them.
      for (const tag of ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content']) {
        if (searchParams.has(tag)) redirectUrl.searchParams.set(tag, searchParams.get(tag));
      }
      return NextResponse.redirect(redirectUrl);
    }
  }

  if (
    validToken &&
    !isAdmin &&
    !validToken.betaApprovedAt &&
    stageFromHost(requestHost(req.headers)) !== 'prod' &&
    !(isApi ? BETA_PUBLIC_API.test(pathname) : BETA_PUBLIC_PATH.test(pathname)) &&
    !(await hasBetaAccess(req))
  ) {
    if (isApi) {
      return NextResponse.json({ error: 'This test site is for beta testers. Ask to join on Get the app.' }, { status: 403 });
    }
    const redirectUrl = req.nextUrl.clone();
    redirectUrl.pathname = '/get-the-app';
    redirectUrl.search = '';
    redirectUrl.searchParams.set('beta', 'required');
    return NextResponse.redirect(redirectUrl);
  }

  const isPhotoNoticePublicPath =
    pathname.startsWith('/photo-notice') ||
    pathname.startsWith('/api/') ||
    pathname.startsWith('/login') ||
    pathname.startsWith('/register') ||
    pathname.startsWith('/verify-email') ||
    pathname.startsWith('/coming-soon') ||
    STATIC_PUBLIC_PATH.test(pathname);

  if (validToken && !isPhotoNoticePublicPath) {
    const photoNotice = await getPhotoNoticeState(req);
    if (photoNotice.enabled) {
      const agreedMs = parseDateToMs(validToken.photoNoticeAgreedAt);
      const needsAcknowledgment = !agreedMs || (photoNotice.updatedAtMs !== null && agreedMs < photoNotice.updatedAtMs);

      if (needsAcknowledgment) {
        const redirectUrl = req.nextUrl.clone();
        redirectUrl.pathname = '/photo-notice';
        redirectUrl.search = '';
        redirectUrl.searchParams.set('next', returnPath(req.nextUrl));
        return NextResponse.redirect(redirectUrl);
      }
    }
  }

  return NextResponse.next();
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico).*)']
};
