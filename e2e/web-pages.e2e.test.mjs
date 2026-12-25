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

test('signed out: the full guidelines, with the link the app stores use', async () => {
  const html = await (await fetch(`${s.baseUrl}/guidelines`)).text();
  for (const id of ['protecting-children', 'illegal-content', 'private-photos', 'complaints']) assert.match(html, new RegExp(`<h2 id="${id}"`), id);
  assert.match(html, /We aim to look at every report within 24 hours, and always within 48\./);
});

test('signed out: joining says what your details are for, with the privacy policy', async () => {
  const html = await (await fetch(`${s.baseUrl}/register`)).text();
  assert.match(html, /We use what you tell us to run your membership\./);
  assert.match(html, /<a [^>]*href="\/privacy"[^>]*>Read the privacy policy<\/a>/);
});

test('the app gets the same privacy policy as the website', async () => {
  const { privacy } = await (await fetch(`${s.baseUrl}/api/v1/content`)).json();
  const html = await (await fetch(`${s.baseUrl}/privacy`)).text();
  assert.match(html, new RegExp(`Last updated ${privacy.updated}`));
  const { body } = privacy.sections.find((section) => section.id === 'how-long');
  const [what, howLong] = body[0].table.rows.find(([name]) => name === 'Emails and complaints you send us');
  for (const words of [what, howLong]) assert.ok(html.includes(words), words);
});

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

test('signed in: a member’s profile offers Report and Block', { skip }, async () => {
  const found = await (await get(`/api/v1/members?q=${encodeURIComponent(s.b.handle)}`)).json();
  const res = await get(`/members/${found.members[0].id}`);
  assert.equal(res.status, 200);
  const html = await res.text();
  assert.ok(!looksBroken(html), 'the profile shows an error');
  assert.match(html, />Report</);
  assert.match(html, />(Block|Unblock) /);
});

test('signed in: a member page does not expose admin tools', { skip }, async () => {
  const res = await get('/admin');
  assert.notEqual(res.status, 200, '/admin must not render for a member');
});

test('favicon and web manifest are served', async () => {
  const icon = await fetch(`${s.baseUrl}/favicon.ico`);
  assert.equal(icon.status, 200);
  const manifest = await fetch(`${s.baseUrl}/manifest.webmanifest`);
  assert.equal(manifest.status, 200);
  assert.equal((await manifest.json()).short_name, 'MCR Gents');
});

test('test copies of the site ask search engines not to index them', async () => {
  const host = new URL(s.baseUrl).hostname;
  if (!/^(dev|uat)\.|\.workers\.dev$/.test(host)) return;
  const res = await fetch(`${s.baseUrl}/`, { redirect: 'manual' });
  assert.match(res.headers.get('x-robots-tag') || '', /noindex/);
});

test('rate limit: a burst of password resets is cut off (Workers only)', async (t) => {
  if (!/workers\.dev$|^(dev|uat)\./.test(new URL(s.baseUrl).hostname)) return t.skip('only on Cloudflare');
  const codes = [];
  // Cloudflare counts approximately (per location, eventually consistent), so send plenty.
  for (let i = 0; i < 20; i++) {
    const res = await fetch(`${s.baseUrl}/api/auth/forgot-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ identifier: `nobody-e2e-${Date.now()}-${i}` })
    });
    codes.push(res.status);
  }
  assert.ok(codes.includes(429), `no 429 in ${codes.join(',')}`);
});

test('sitemap lists the public pages and events', async () => {
  const res = await fetch(`${s.baseUrl}/sitemap.xml`);
  assert.equal(res.status, 200);
  const xml = await res.text();
  assert.match(xml, /<urlset/);
  assert.match(xml, /\/events<\/loc>/);
  assert.ok(!xml.includes('e2e-'), 'test events must not be in the sitemap');
});
