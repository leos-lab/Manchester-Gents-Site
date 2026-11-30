// End-to-end: the website's own pages, signed out and signed in (NextAuth
// credentials, same as the login form). Catches pages that crash on render,
// for example after a framework upgrade or the move to Cloudflare Workers.
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { loadSettings } from './lib.mjs';

const s = loadSettings();
const skip = !s.ready && `test members not set in ${s.file}`;
let cookie = '';

// Minimal cookie jar: keep the latest value of each cookie.
const jar = new Map();
function keep(res) {
  for (const line of res.headers.getSetCookie?.() || []) {
    const [pair] = line.split(';');
    const i = pair.indexOf('=');
    jar.set(pair.slice(0, i).trim(), pair.slice(i + 1));
  }
  cookie = [...jar].map(([k, v]) => `${k}=${v}`).join('; ');
}

async function get(path) {
  const res = await fetch(`${s.baseUrl}${path}`, { headers: cookie ? { cookie } : {}, redirect: 'manual' });
  keep(res);
  return res;
}

before(async () => {
  if (skip) return;
  const csrfRes = await get('/api/auth/csrf');
  const { csrfToken } = await csrfRes.json();
  const res = await fetch(`${s.baseUrl}/api/auth/callback/credentials`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', cookie },
    body: new URLSearchParams({ csrfToken, identifier: s.a.handle, password: s.a.password, json: 'true' }),
    redirect: 'manual'
  });
  keep(res);
});

const looksBroken = (html) =>
  /Application error|Internal Server Error|This page could not be found|NEXT_REDIRECT/.test(html);

for (const path of ['/', '/events', '/login', '/register', '/forgot-password', '/privacy', '/guidelines', '/get-the-app']) {
  test(`signed out: ${path} renders`, async () => {
    const res = await fetch(`${s.baseUrl}${path}`, { redirect: 'manual' });
    assert.equal(res.status, 200, `${path} → ${res.status}`);
    assert.ok(!looksBroken(await res.text()), `${path} shows an error`);
  });
}

test('signed out: member pages send you to sign in', async () => {
  for (const path of ['/dashboard', '/profile', '/members', '/chat']) {
    const res = await fetch(`${s.baseUrl}${path}`, { redirect: 'manual' });
    assert.ok([302, 303, 307, 308].includes(res.status), `${path} → ${res.status}`);
  }
});

test('signed in: session belongs to the test member', { skip }, async () => {
  const res = await get('/api/auth/session');
  const session = await res.json();
  assert.ok(session?.user, 'no session after signing in');
  assert.equal(session.user.email, s.a.email);
});

for (const path of ['/dashboard', '/profile', '/members', '/chat', '/notifications', '/events', `/events/${'e2e-test-event'}`]) {
  test(`signed in: ${path} renders`, { skip }, async () => {
    const res = await get(path);
    assert.equal(res.status, 200, `${path} → ${res.status} ${res.headers.get('location') || ''}`);
    assert.ok(!looksBroken(await res.text()), `${path} shows an error`);
  });
}

test('signed in: a member page does not expose admin tools', { skip }, async () => {
  const res = await get('/admin');
  assert.notEqual(res.status, 200, '/admin must not render for a member');
});
