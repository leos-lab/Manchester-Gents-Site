// The middleware's gates (middleware.js) for the email check: which pages stay
// open, and that being sent to the photography notice keeps the whole address.
import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { cookie, load, reset } from './helpers/site.mjs';

const { NextRequest } = await import('next/server.js');
const { middleware } = await load('middleware.js');

let gate;
globalThis.fetch = async (url) => {
  if (String(url).endsWith('/api/gate')) return Response.json(gate);
  if (String(url).endsWith('/api/beta-access')) return Response.json({ approved: false });
  throw new Error(`Unexpected request to ${url}`);
};

const NOTICE_AT = '2026-12-01T00:00:00.000Z';
let copy = 0; // settings are cached per host, so each test asks another one
const visit = async (path, { host, ...init } = {}) => {
  const res = await middleware(new NextRequest(`https://${host}${path}`, { ...init, headers: { host, ...init.headers } }));
  const location = res.headers.get('location');
  return { status: res.status, to: location ? new URL(location) : null, passed: res.headers.get('x-middleware-next') === '1', csp: res.headers.get('content-security-policy') };
};

beforeEach(() => {
  reset();
  copy += 1;
  gate = { sessionVersion: '1', comingSoon: { enabled: false }, photoNotice: { enabled: false } };
});
const signedIn = (extra) => {
  cookie.token = { sessionVersion: '1', role: 'MEMBER', ...extra };
};
const here = () => `t${copy}.example.com`;

test('dev and UAT: a member outside the beta can open the link, and nothing more than before', async () => {
  signedIn({});
  const host = here();
  assert.equal((await visit('/verify-email?token=abc', { host })).passed, true);
  assert.equal((await visit('/api/email/resend', { host, method: 'POST' })).passed, true);
  assert.equal((await visit('/members', { host })).to.pathname, '/get-the-app');
  // The testers' page says itself that it isn't for them; what it calls stays shut.
  assert.equal((await visit('/selected-beta-tester', { host })).passed, true);
  assert.equal((await visit('/api/v1/tester/progress', { host, method: 'POST' })).status, 403);
});

test('coming soon: the link and what it calls work; other pages don’t', async () => {
  gate.comingSoon = { enabled: true };
  const host = here();
  assert.equal((await visit('/verify-email?token=abc', { host })).passed, true);
  assert.equal((await visit('/api/email/verify', { host, method: 'POST' })).passed, true);
  // Where signing in sends someone who's told us they're under 18.
  assert.equal((await visit('/adults-only', { host })).passed, true);
  assert.equal((await visit('/events', { host })).to.pathname, '/coming-soon');
  assert.equal((await visit('/api/events', { host })).status, 503);
});

test('coming soon: Stripe’s messages get through; other support calls don’t', async () => {
  gate.comingSoon = { enabled: true };
  const host = here();
  assert.equal((await visit('/api/support/webhook', { host, method: 'POST' })).passed, true);
  for (const path of ['/api/support', '/api/support/portal', '/api/support/webhook/more', '/api/support/webhooks']) {
    assert.equal((await visit(path, { host, method: 'POST' })).status, 503, path);
  }
  assert.equal((await visit('/support-the-club', { host })).to.pathname, '/coming-soon');
});

test('coming soon: the chat server can still ask for a report to be emailed', async () => {
  gate.comingSoon = { enabled: true };
  const host = here();
  const headers = { authorization: 'Bearer shared-secret' };
  assert.equal((await visit('/api/internal/report-email', { host, method: 'POST', headers })).passed, true);
  assert.equal((await visit('/api/internal/report-email', { host, method: 'POST' })).status, 503);
});

test('photography notice: the link isn’t interrupted; elsewhere the way back keeps its query', async () => {
  gate.photoNotice = { enabled: true, updatedAt: NOTICE_AT };
  signedIn({ betaApprovedAt: NOTICE_AT });
  const host = here();
  assert.equal((await visit('/verify-email?token=abc', { host })).passed, true);

  const chat = await visit('/chat?room=r1&x=a%26b', { host });
  assert.equal(chat.to.pathname, '/photo-notice');
  assert.equal(chat.to.searchParams.get('next'), '/chat?room=r1&x=a%26b');
  assert.equal((await visit('/events', { host })).to.searchParams.get('next'), '/events');
  assert.ok(chat.csp, 'the security headers are still there');

  // Never another site.
  for (const path of ['//evil.example/x?y=1', '/\\evil.example/x', '/%5Cevil.example/x']) {
    const { to } = await visit(path, { host });
    assert.equal(to.host, host, path);
    const next = to.searchParams.get('next');
    assert.equal(new URL(next, `https://${host}`).host, host, `${path} → ${next}`);
  }
  signedIn({ betaApprovedAt: NOTICE_AT, photoNoticeAgreedAt: NOTICE_AT });
  assert.equal((await visit('/chat?room=r1', { host })).passed, true);
});

test('every page lets Stripe’s form in once its key is set, and no page before', async () => {
  const host = here();
  assert.doesNotMatch((await visit('/events', { host })).csp, /stripe\.com/);
  process.env.STRIPE_PUBLISHABLE_KEY = 'pk_test_x';
  try {
    assert.match((await visit('/events', { host })).csp, /frame-src [^;]*https:\/\/js\.stripe\.com/);
  } finally {
    delete process.env.STRIPE_PUBLISHABLE_KEY;
  }
});

test('the files that let the confirm link open the app: on every address, never a redirect', async () => {
  gate.comingSoon = { enabled: true };
  process.env.MAINTENANCE_MODE = '1';
  try {
    for (const host of ['manchestergents.com', 'www.manchestergents.com', here()]) {
      for (const file of ['apple-app-site-association', 'assetlinks.json']) assert.equal((await visit(`/.well-known/${file}`, { host })).passed, true, `${host} ${file}`);
    }
    assert.equal((await visit('/.well-known/other', { host: 'manchestergents.com' })).status, 308);
  } finally {
    delete process.env.MAINTENANCE_MODE;
  }
});

test('links in our emails, without the app: on to the page itself, whatever the gates say', async () => {
  for (const [link, page] of [
    ['/go/home', '/'],
    ['/go/events', '/events'],
    ['/go/events/winter-ball', '/events/winter-ball'],
    ['/go/reset-password?token=a%2Bb', '/reset-password?token=a%2Bb'],
    ['/go/unsubscribe?t=abc', '/api/email/unsubscribe?t=abc'],
    // Nothing else, and never another site.
    ['/go', '/'],
    ['/go/', '/'],
    ['/go/admin', '/'],
    ['/go//evil.example', '/'],
    ['/go/https://evil.example', '/'],
    ['/go/events/x/../../admin', '/']
  ]) {
    const host = here();
    const { status, to } = await visit(link, { host });
    assert.equal(to?.host, host, link);
    // A phone is offered the app there, except with a one-time code in the address.
    const offered = !/reset-password|unsubscribe/.test(page);
    assert.equal(`${to.pathname}${to.search}`, offered ? `${page}?from=email` : page, link);
    assert.equal(status, 307);
  }
  assert.equal((await visit('/gorgeous', { host: here() })).passed, true);
});

test('coming soon: turning emails off from an email still works', async () => {
  gate.comingSoon = { enabled: true };
  const host = here();
  const { to } = await visit('/go/unsubscribe?t=abc', { host });
  assert.equal((await visit(`${to.pathname}${to.search}`, { host })).passed, true);
});

test('coming soon: visits are still counted, but not from another site with the sign-in cookie', async () => {
  gate.comingSoon = { enabled: true };
  const host = here();
  assert.equal((await visit('/api/visit', { host, method: 'POST' })).passed, true);
  const headers = { cookie: '__Secure-next-auth.session-token=x', origin: 'https://evil.example' };
  assert.equal((await visit('/api/visit', { host, method: 'POST', headers })).status, 403);
  assert.equal((await visit('/api/visits', { host, method: 'POST' })).status, 503);
});

test('coming soon: the redirect keeps the campaign tags and nothing else', async () => {
  gate.comingSoon = { enabled: true };
  const host = here();
  const sent = async (path) => (await visit(path, { host })).to;
  const tagged = await sent('/?utm_source=instagram&utm_campaign=launch&x=1');
  assert.equal(`${tagged.pathname}${tagged.search}`, '/coming-soon?utm_source=instagram&utm_campaign=launch');
  const all = await sent('/events?utm_source=A%20b&utm_medium=m&utm_campaign=c&utm_content=d&utm_term=t&token=secret&admin');
  assert.deepEqual([...all.searchParams], [['admin', '1'], ['utm_source', 'A b'], ['utm_medium', 'm'], ['utm_campaign', 'c'], ['utm_content', 'd']]);
  assert.equal((await sent('/events?token=secret')).search, '');
});

test('coming soon: the update server can still say what the apps are on', async () => {
  gate.comingSoon = { enabled: true };
  const host = here();
  const headers = { authorization: 'Bearer shared-secret' };
  assert.equal((await visit('/api/internal/app-checks', { host, method: 'POST', headers })).passed, true);
  assert.equal((await visit('/api/internal/app-checks', { host, method: 'POST' })).status, 503);
});
