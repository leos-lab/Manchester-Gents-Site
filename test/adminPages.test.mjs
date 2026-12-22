// Every page in app/admin turns away anyone who isn't an admin by itself.
// Next skips a layout when the request says the browser already has it, so the
// check in app/admin/layout.js alone let a crafted request read these pages.
import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync } from 'node:fs';
import { cookie, db, load, reset } from './helpers/site.mjs';

const { NextRequest } = await import('next/server.js');
const PAGES = readdirSync(new URL('../app/admin/', import.meta.url), { recursive: true })
  .filter((file) => /(^|\/)page\.js$/.test(file))
  .map((file) => `app/admin/${file}`)
  .concat(['admin', 'admin/door', 'assets'].map((path) => `app/events/[slug]/${path}/page.js`));
const props = () => ({ params: Promise.resolve({ handle: 'someone', slug: 'a-night' }), searchParams: Promise.resolve({}) });
const member = { id: 'm1', role: 'MEMBER', emailVerifiedAt: new Date().toISOString() };

beforeEach(() => reset());

test('there are admin pages to check', () => assert.ok(PAGES.length >= 14, `${PAGES.length} found`));

for (const file of PAGES) {
  test(`${file}: signed out goes to sign in, a member goes home`, async () => {
    const page = await load(file);
    for (const [user, expected] of [[null, /^\/login\?redirect=/], [member, /^\/$/]]) {
      cookie.session = user && { user };
      for (const run of [page.default, page.generateMetadata].filter(Boolean)) {
        await assert.rejects(async () => run(props()), (error) => {
          assert.match(String(error.redirect), expected, error.stack);
          return true;
        });
      }
    }
  });
}

test('middleware: signed-out visitors stop at /admin, crafted headers or not; the pages judge the rest', async (t) => {
  const { middleware } = await load('middleware.js');
  // The middleware's settings; the test never contacts the site.
  t.mock.method(globalThis, 'fetch', async () => Response.json({ sessionVersion: '1', comingSoon: { enabled: false }, photoNotice: { enabled: false } }));
  const go = async (path, token) => {
    cookie.token = token;
    const response = await middleware(new NextRequest(`https://admin-pages.example.com${path}`, { headers: { host: 'admin-pages.example.com', RSC: '1', 'Next-Router-State-Tree': '%5B%22%22%5D' } }));
    const to = response.headers.get('location');
    return to && new URL(to).pathname;
  };
  for (const path of ['/admin', '/admin/members', '/admin/members/someone']) {
    assert.equal(await go(path, null), '/login');
    assert.equal(await go(path, { sessionVersion: '1', role: 'MEMBER', betaApprovedAt: '2026-01-01' }), null);
    assert.equal(await go(path, { sessionVersion: '1', role: 'ADMIN' }), null);
  }
  assert.equal(await go('/administration', null), null);
});

test('a draft night keeps its title from everyone', async (t) => {
  const draft = { title: 'Secret night', description: 'Shh', published: false };
  const before = db.event;
  t.after(() => { db.event = before; });
  db.event = { findUnique: async ({ where }) => (where.published === true ? null : draft) };
  const { generateMetadata } = await load('app/events/[slug]/page.js');
  assert.doesNotMatch(JSON.stringify(await generateMetadata(props())), /Secret|Shh/);
});
