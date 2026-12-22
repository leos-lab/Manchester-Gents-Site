// End-to-end: round 1 review fixes (2026-12-01). Security headers (CSP
// enforced since 2026-12-22), the open-redirect and sign-in enumeration fixes,
// the cross-site write check, chat tokens, reports about members, email
// opt-out and unsubscribe links.
// Uses members A and B and the admin test member (dev/UAT only).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { loadSettings, api, login } from './lib.mjs';

const s = loadSettings();
const skip = (!s.ready || !s.adminReady) && `test members or admin not set in ${s.file}`;
const ctx = {};

// A website sign-in (NextAuth cookie), as the login form does it.
async function webSignIn(identifier, password) {
  const jar = new Map();
  const keep = (res) => {
    for (const line of res.headers.getSetCookie?.() || []) {
      const [pair] = line.split(';');
      const i = pair.indexOf('=');
      jar.set(pair.slice(0, i).trim(), pair.slice(i + 1));
    }
  };
  const cookie = () => [...jar].map(([k, v]) => `${k}=${v}`).join('; ');
  const csrfRes = await fetch(`${s.baseUrl}/api/auth/csrf`);
  keep(csrfRes);
  const { csrfToken } = await csrfRes.json();
  const res = await fetch(`${s.baseUrl}/api/auth/callback/credentials`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', cookie: cookie() },
    body: new URLSearchParams({ csrfToken, identifier, password, json: 'true' }),
    redirect: 'manual'
  });
  keep(res);
  // With json=true NextAuth answers { url } (the error is in its query) rather than redirecting.
  const body = await res.json().catch(() => null);
  return { cookie: cookie(), location: res.headers.get('location') || body?.url || '' };
}

before(async () => {
  if (skip) return;
  ctx.a = await login(s.baseUrl, s.a.email, s.a.password);
  ctx.b = await login(s.baseUrl, s.b.email, s.b.password);
  ctx.admin = await login(s.baseUrl, s.admin.email, s.admin.password);
  ctx.A = api(s.baseUrl, ctx.a.token);
  ctx.ADMIN = api(s.baseUrl, ctx.admin.token);
});

after(async () => {
  if (skip) return;
  await ctx.A('PATCH', '/api/v1/me', { emailNews: true }).catch(() => {});
  // Leave no open test reports behind.
  const list = await ctx.ADMIN('GET', '/api/v1/admin/reports').catch(() => null);
  for (const r of list?.json?.contentReports || []) {
    if (r.reporter?.id === ctx.a.user.id) await ctx.ADMIN('POST', `/api/v1/admin/content-reports/${r.id}`, { action: 'dismiss' });
  }
});

// The headers every response carries, whichever part of the site sends it.
function assertSecurityHeaders(res, what) {
  const h = res.headers;
  assert.match(h.get('strict-transport-security') || '', /max-age=\d+; includeSubDomains/, `${what}: HSTS`);
  assert.equal(h.get('x-frame-options'), 'DENY', `${what}: X-Frame-Options`);
  assert.equal(h.get('x-content-type-options'), 'nosniff', `${what}: nosniff`);
  assert.equal(h.get('referrer-policy'), 'strict-origin-when-cross-origin', `${what}: Referrer-Policy`);
  assert.match(h.get('permissions-policy') || '', /geolocation=\(self\)/, `${what}: Permissions-Policy`);
  // Enforced, not report-only (unless the CSP_REPORT_ONLY rollback switch is on).
  assert.match(h.get('content-security-policy') || '', /frame-ancestors 'none'/, `${what}: CSP`);
  assert.equal(h.get('content-security-policy-report-only'), null, `${what}: CSP report-only`);
  assert.equal(h.get('x-powered-by'), null, `${what}: X-Powered-By`);
}

// The stage's CSP: the chat server it may connect to.
const chatInCsp = /connect-src 'self' wss?:\/\/[^ ;]+/;

test('security headers on pages and API replies', async () => {
  for (const path of ['/', '/login', '/api/health', '/api/v1/me']) {
    const res = await fetch(`${s.baseUrl}${path}`, { redirect: 'manual' });
    assertSecurityHeaders(res, path);
    assert.match(res.headers.get('content-security-policy'), chatInCsp, `${path}: chat server`);
  }
});

// The Pinstripe origin is baked into the middleware at build time: if that
// failed, the CSP would leave it out and photos and uploads would be blocked.
test('the CSP allows Pinstripe for images and connections', async () => {
  const res = await fetch(`${s.baseUrl}/login`, { redirect: 'manual' });
  const csp = res.headers.get('content-security-policy') || '';
  for (const name of ['img-src', 'connect-src']) {
    const sources = csp.split('; ').find((d) => d.startsWith(`${name} `))?.split(' ') || [];
    assert.ok(sources.includes('https://api.pinstripehq.com'), `${name}: ${csp}`);
    assert.equal(sources.includes('https://cdn.pinstripehq.com'), name === 'img-src', `${name}: ${csp}`);
    assert.ok(!sources.includes('https://i.ibb.co'), `${name}: ${csp}`);
  }
});

test('security headers on a reply the middleware makes itself, and on a static file', async () => {
  const refused = await fetch(`${s.baseUrl}/api/v1/reports`, {
    method: 'POST',
    headers: { cookie: 'next-auth.session-token=x', Origin: 'https://evil.example' },
    redirect: 'manual'
  });
  assert.equal(refused.status, 403);
  assertSecurityHeaders(refused, 'cross-site refusal');
  assert.match(refused.headers.get('content-security-policy'), chatInCsp);

  const file = await fetch(`${s.baseUrl}/icons/apple-touch-icon-180x180.png`);
  assert.equal(file.status, 200);
  assertSecurityHeaders(file, 'static file');
});

test('the CSP allows the chat server the app is told to use', { skip }, async () => {
  const res = await fetch(`${s.baseUrl}/login`, { redirect: 'manual' });
  const chat = new URL(ctx.a.chatUrl);
  const csp = res.headers.get('content-security-policy') || '';
  assert.ok(csp.includes(` ${chat.protocol}//${chat.host}`), `${ctx.a.chatUrl} not in: ${csp}`);
});

test('sign-in: unknown account and wrong password give the same answer', { skip }, async () => {
  const unknown = await webSignIn(`nobody-${Date.now()}@example.invalid`, 'wrong-password-1');
  const wrong = await webSignIn(s.a.handle || s.a.email, 'wrong-password-1');
  const msg = (loc) => new URL(loc, s.baseUrl).searchParams.get('error');
  assert.ok(msg(unknown.location), `no error for unknown account: ${unknown.location}`);
  assert.equal(msg(unknown.location), msg(wrong.location));
  const app = await api(s.baseUrl)('POST', '/api/v1/auth/login', { identifier: `nobody-${Date.now()}`, password: 'wrong-password-1' });
  assert.equal(app.status, 401);
});

test('no open redirect after sign-in', { skip }, async () => {
  const { cookie } = await webSignIn(s.a.handle || s.a.email, s.a.password);
  for (const target of ['//example.org/x', '/\\example.org/x', 'https://example.org/x']) {
    const res = await fetch(`${s.baseUrl}/login?redirect=${encodeURIComponent(target)}`, { headers: { cookie }, redirect: 'manual' });
    const location = res.headers.get('location') || '';
    assert.ok(!/example\.org/.test(location), `${target} → ${res.status} ${location}`);
  }
  const ok = await fetch(`${s.baseUrl}/login?redirect=${encodeURIComponent('/events')}`, { headers: { cookie }, redirect: 'manual' });
  assert.match(ok.headers.get('location') || '', /\/events$/);
});

test('cross-site writes with the website cookie are refused', { skip }, async () => {
  const { cookie } = await webSignIn(s.a.handle || s.a.email, s.a.password);
  const post = (origin) =>
    fetch(`${s.baseUrl}/api/v1/reports`, {
      method: 'POST',
      headers: { cookie, 'Content-Type': 'application/json', ...(origin ? { Origin: origin } : {}) },
      body: JSON.stringify({ kind: 'member', targetId: 'does-not-exist' })
    });
  assert.equal((await post('https://evil.example')).status, 403);
  // Same site gets through to the route (which then says the member doesn't exist).
  assert.equal((await post(s.baseUrl)).status, 404);
});

test('chat: the app gets a separate 1-hour chat token', { skip }, async () => {
  assert.ok(ctx.a.chatToken, 'no chat token');
  assert.notEqual(ctx.a.chatToken, ctx.a.token);
  const claims = JSON.parse(Buffer.from(ctx.a.chatToken.split('.')[1], 'base64url').toString());
  assert.equal(claims.kind, 'chat');
  assert.ok(claims.exp - claims.iat <= 3600, 'chat token lives longer than an hour');
  const appClaims = JSON.parse(Buffer.from(ctx.a.token.split('.')[1], 'base64url').toString());
  assert.equal(appClaims.kind, 'app');
  assert.equal(appClaims.role, undefined, 'the app token still carries the role');
});

test('reports: a member reports another, once; admins see it and deal with it', { skip }, async () => {
  const self = await ctx.A('POST', '/api/v1/reports', { kind: 'member', targetId: ctx.a.user.id, reason: 'E2E' });
  assert.equal(self.status, 400, JSON.stringify(self.json));
  const first = await ctx.A('POST', '/api/v1/reports', { kind: 'member', targetId: ctx.b.user.id, reason: 'Something else: E2E test report' });
  assert.ok([200, 409].includes(first.status), JSON.stringify(first.json)); // 409 if an interrupted run left it open
  const again = await ctx.A('POST', '/api/v1/reports', { kind: 'member', targetId: ctx.b.user.id, reason: 'again' });
  assert.equal(again.status, 409);

  const member = await ctx.A('GET', '/api/v1/admin/reports');
  assert.equal(member.status, 403);
  const list = await ctx.ADMIN('GET', '/api/v1/admin/reports');
  assert.equal(list.status, 200);
  const mine = (list.json.contentReports || []).find((r) => r.reporter?.id === ctx.a.user.id && r.targetId === ctx.b.user.id);
  assert.ok(mine, 'report not listed for admins');
  assert.equal(mine.kind, 'member');
  assert.ok(mine.target?.href?.startsWith('/admin/members/'), JSON.stringify(mine.target));
  const dealt = await ctx.ADMIN('POST', `/api/v1/admin/content-reports/${mine.id}`, { action: 'resolve' });
  assert.equal(dealt.status, 200, JSON.stringify(dealt.json));
  assert.equal(dealt.json.report.status, 'ACTIONED');
});

test('emails about nights: a member can turn them off and on', { skip }, async () => {
  const off = await ctx.A('PATCH', '/api/v1/me', { emailNews: false });
  assert.equal(off.status, 200, JSON.stringify(off.json));
  assert.equal((await ctx.A('GET', '/api/v1/me')).json.me.emailNews, false);
  await ctx.A('PATCH', '/api/v1/me', { emailNews: true });
  assert.equal((await ctx.A('GET', '/api/v1/me')).json.me.emailNews, true);
});

test('unsubscribe link: a bad or missing token changes nothing', async () => {
  const res = await fetch(`${s.baseUrl}/api/email/unsubscribe?t=not-a-token`);
  assert.equal(res.status, 400);
  const post = await fetch(`${s.baseUrl}/api/email/unsubscribe`, { method: 'POST' });
  assert.equal(post.status, 400);
});
