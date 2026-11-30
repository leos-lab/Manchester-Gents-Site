import { NextResponse } from 'next/server';
import { getToken } from 'next-auth/jwt';
import { requestHost, stageFromHost } from './lib/stage';
import { maintenanceHtml, MAINTENANCE_TEXT } from './lib/maintenancePage';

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

function getComingSoonState(req) {
  return cachedSetting(req, 'coming-soon', () => loadComingSoonState(req));
}

async function loadComingSoonState(req) {
  const fallback = {
    enabled: IS_PREVIEW ? false : FALLBACK_COMING_SOON_ENABLED,
    disableAtMs: FALLBACK_DISABLE_AT_MS,
    // The settings couldn't be read: usually the database is down.
    unavailable: true
  };
  try {
    const res = await internalFetch(req, '/api/coming-soon');
    if (!res.ok) {
      return fallback;
    }
    const data = await res.json();
    const disableAtMs = data?.disableAt ? parseDateToMs(data.disableAt) : null;
    return {
      enabled: typeof data?.enabled === 'boolean' ? data.enabled : fallback.enabled,
      disableAtMs: Number.isNaN(disableAtMs) ? fallback.disableAtMs : disableAtMs,
      // The route answers from env defaults when its database read failed.
      unavailable: data?.source === 'env-fallback'
    };
  } catch (error) {
    return fallback;
  }
}

function getPhotoNoticeState(req) {
  return cachedSetting(req, 'photo-notice', () => loadPhotoNoticeState(req));
}

async function loadPhotoNoticeState(req) {
  const fallback = { enabled: !IS_PREVIEW, updatedAtMs: null, unavailable: true };
  try {
    const res = await internalFetch(req, '/api/photo-notice');
    if (!res.ok) {
      return fallback;
    }
    const data = await res.json();
    return {
      enabled: typeof data?.enabled === 'boolean' ? data.enabled : fallback.enabled,
      updatedAtMs: data?.updatedAt ? parseDateToMs(data.updatedAt) : null
    };
  } catch (error) {
    return fallback;
  }
}

// Maintenance (see lib/health.js; middleware can't import Prisma, so the
// switch is read here too). The app shows its maintenance screen for this reply.
// Read per request: on Cloudflare Workers, env vars aren't set yet when this module loads.
const maintenanceSwitchOn = () => ['1', 'true', 'on'].includes(String(process.env.MAINTENANCE_MODE || '').toLowerCase());

function maintenanceJson() {
  return NextResponse.json(
    { error: MAINTENANCE_TEXT, maintenance: true },
    { status: 503, headers: { 'Cache-Control': 'no-store', 'Retry-After': '30' } }
  );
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

// Paths middleware fetches internally (getComingSoonState/getPhotoNoticeState/session-version),
// plus /api/health, which must answer even when the database (and so every gate) is down.
// These must bail out before any network call, or a request to one of them re-enters
// middleware, which fetches them again, recursing exponentially.
const INTERNAL_STATUS_PATH =
  /^\/api\/(auth|session-version|coming-soon|photo-notice|beta-access|health)(\/|$)/;

// On dev and UAT, signed-in members who aren't beta testers can still see
// these; anything else sends them to Get the app to request access.
const BETA_PUBLIC_PATH =
  /^\/($|get-the-app|privacy|guidelines|login|register|forgot-password|reset-password|coming-soon|photo-notice|api\/)/;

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

export async function middleware(req) {
  const { pathname, searchParams } = req.nextUrl;

  // manchestergents.com → www.manchestergents.com (sign-in cookies live on www).
  if (requestHost(req.headers).split(':')[0] === 'manchestergents.com') {
    const url = req.nextUrl.clone();
    url.host = 'www.manchestergents.com';
    url.protocol = 'https:';
    url.port = '';
    return NextResponse.redirect(url, 308);
  }

  if (INTERNAL_STATUS_PATH.test(pathname) || STATIC_PUBLIC_PATH.test(pathname)) {
    return NextResponse.next();
  }

  const isApi = pathname.startsWith('/api/');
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
  const hasExpired =
    comingSoon.disableAtMs !== null && Date.now() >= comingSoon.disableAtMs;
  const comingSoonActive = comingSoon.enabled && !hasExpired;

  const isComingSoonPublicPath =
    pathname.startsWith('/coming-soon') ||
    pathname.startsWith('/api/auth') ||
    pathname.startsWith('/api/session-version') ||
    pathname.startsWith('/api/coming-soon') ||
    STATIC_PUBLIC_PATH.test(pathname);

  const currentSessionVersion = (
    await cachedSetting(req, 'session-version', async () => {
      try {
        const versionRes = await internalFetch(req, '/api/session-version');
        if (!versionRes.ok) return { version: null, unavailable: true };
        const data = await versionRes.json();
        return data?.version ? { version: data.version } : { version: null, unavailable: true };
      } catch (error) {
        return { version: null, unavailable: true };
      }
    })
  ).version;

  let token = null;
  if (process.env.NEXTAUTH_SECRET) {
    try {
      token = await getToken({ req, secret: process.env.NEXTAUTH_SECRET });
    } catch (error) {
      // Ignore malformed or stale auth cookies; treat as unauthenticated.
      token = null;
    }
  }

  const hasValidVersion =
    Boolean(token?.sessionVersion) &&
    Boolean(currentSessionVersion) &&
    token.sessionVersion === currentSessionVersion;
  const validToken = hasValidVersion ? token : null;

  const isAdmin = validToken?.role === 'ADMIN';

  if (comingSoonActive && !isComingSoonPublicPath) {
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
      return NextResponse.redirect(redirectUrl);
    }
  }

  if (
    validToken &&
    !isAdmin &&
    !validToken.betaApprovedAt &&
    stageFromHost(requestHost(req.headers)) !== 'prod' &&
    !BETA_PUBLIC_PATH.test(pathname) &&
    !(await hasBetaAccess(req))
  ) {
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
    pathname.startsWith('/coming-soon') ||
    STATIC_PUBLIC_PATH.test(pathname);

  if (validToken && !isPhotoNoticePublicPath) {
    const photoNotice = await getPhotoNoticeState(req);
    if (photoNotice.enabled) {
      const agreedMs = parseDateToMs(validToken.photoNoticeAgreedAt);
      const needsAcknowledgment =
        !agreedMs || (photoNotice.updatedAtMs !== null && agreedMs < photoNotice.updatedAtMs);

      if (needsAcknowledgment) {
        const redirectUrl = req.nextUrl.clone();
        redirectUrl.pathname = '/photo-notice';
        redirectUrl.search = '';
        redirectUrl.searchParams.set('next', pathname);
        return NextResponse.redirect(redirectUrl);
      }
    }
  }

  return NextResponse.next();
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico).*)']
};
