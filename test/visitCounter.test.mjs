// The browser's side of counting visits (lib/visitChoice.js) and the switch on
// the privacy page that turns it off.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { renderToStaticMarkup } from 'react-dom/server';
import { db, load } from './helpers/site.mjs';

const { NO_VISITS_KEY, createVisitCounter, setVisitsAllowed, visitBody, visitsAllowed } = await load('lib/visitChoice.js');
const { pagePattern } = await load('lib/analytics/clean.js');

const memory = (values = {}) => ({
  values,
  getItem: (key) => values[key] ?? null,
  setItem: (key, value) => void (values[key] = String(value)),
  removeItem: (key) => void delete values[key]
});
const refuse = () => {
  throw new Error('SecurityError');
};
const blocked = { getItem: refuse, setItem: refuse, removeItem: refuse };

test('counted unless switched off or the browser asks us not to; storage that can’t be read doesn’t stop it', () => {
  assert.equal(NO_VISITS_KEY, 'mg-no-visits');
  assert.equal(visitsAllowed({ storage: memory(), navigator: {} }), true);
  assert.equal(visitsAllowed({ storage: memory({ 'mg-no-visits': '1' }), navigator: {} }), false);
  assert.equal(visitsAllowed({ storage: memory(), navigator: { globalPrivacyControl: true } }), false);
  assert.equal(visitsAllowed({ storage: blocked, navigator: {} }), true);
  assert.equal(visitsAllowed({ storage: blocked, navigator: { globalPrivacyControl: true } }), false);
  // Reading `window.localStorage` at all can throw.
  const env = { navigator: {}, get storage() { return refuse(); } };
  assert.equal(visitsAllowed(env), true);
});

test('the choice is saved and removed, and says when it couldn’t be', () => {
  const storage = memory();
  assert.equal(setVisitsAllowed(storage, false), true);
  assert.deepEqual(storage.values, { 'mg-no-visits': '1' });
  assert.equal(setVisitsAllowed(storage, true), true);
  assert.deepEqual(storage.values, {});
  assert.equal(setVisitsAllowed(blocked, false), false);
  assert.equal(setVisitsAllowed(blocked, true), false);
  assert.equal(setVisitsAllowed(null, false), false);
});

const ARRIVED = {
  pathname: '/events',
  search: '?utm_source=instagram&utm_medium=bio&utm_campaign=launch&utm_content=one&utm_term=no&token=secret',
  referrer: 'https://l.instagram.com/some/path?u=secret#part'
};

test('the first page says where it came from: the four tags and the referring site’s name, nothing else', () => {
  assert.deepEqual(visitBody({ ...ARRIVED, first: true }), {
    page: '/events',
    referrer: 'https://l.instagram.com',
    utm: { source: 'instagram', medium: 'bio', campaign: 'launch', content: 'one' }
  });
  assert.deepEqual(visitBody({ pathname: '/', search: '?token=secret', referrer: '', first: true }), { page: '/' });
  assert.deepEqual(visitBody({ pathname: '/', search: '', referrer: 'not an address', first: true }), { page: '/' });
  assert.equal(visitBody({ pathname: '/', search: '', referrer: 'android-app://com.example.app/x', first: true }).referrer, 'android-app://com.example.app');
});

test('later pages say only which page', () => {
  assert.deepEqual(visitBody({ ...ARRIVED, first: false }), { page: '/events' });
});

test('a member’s handle and a chat room are never sent, and the site still knows the page', () => {
  for (const [pathname, page] of [
    ['/members/some_handle', '/members/[handle]'],
    ['/members/some_handle/', '/members/[handle]'],
    ['/chat/dm-abc-def', '/chat/[room]'],
    ['/members', '/members'],
    ['/chat', '/chat']
  ]) {
    assert.equal(visitBody({ pathname, search: '', referrer: '', first: false }).page, page);
    assert.equal(pagePattern(page), page);
  }
});

// A browser window, as far as the counter looks.
function browser({ url = 'https://club.invalid/', referrer = '', storage = memory(), navigator = {}, fetch } = {}) {
  const sent = [];
  const win = {
    location: new URL(url),
    document: { referrer },
    navigator,
    localStorage: storage,
    fetch: fetch || (async (address, options) => void sent.push({ address, ...options, body: JSON.parse(options.body) }))
  };
  const go = (path) => (win.location = new URL(path, win.location));
  return { win, sent, go };
}

test('one POST a page: not twice in a row, not for a new query or hash, again on going back', () => {
  const count = createVisitCounter();
  const { win, sent, go } = browser({ url: 'https://club.invalid/?utm_source=poster', referrer: 'https://example.org/a' });
  count(win);
  count(win); // React runs effects twice in development.
  go('/?tab=2#top');
  count(win);
  go('/events');
  count(win);
  go('/');
  count(win);
  assert.deepEqual(sent.map(({ body }) => body), [
    { page: '/', referrer: 'https://example.org', utm: { source: 'poster' } },
    { page: '/events' },
    { page: '/' }
  ]);
  const { address, method, keepalive, headers } = sent[0];
  assert.deepEqual({ address, method, keepalive, headers }, { address: '/api/visit', method: 'POST', keepalive: true, headers: { 'Content-Type': 'application/json' } });
});

test('the tags survive OpenInApp taking its own mark off the address first', () => {
  const url = new URL('https://club.invalid/coming-soon?from=email&utm_source=news%20letter');
  url.searchParams.delete('from');
  const { win, sent } = browser({ url: url.href });
  createVisitCounter()(win);
  assert.deepEqual(sent[0].body, { page: '/coming-soon', utm: { source: 'news letter' } });
});

test('switched off: nothing is sent, and a later page isn’t taken for the first', () => {
  const count = createVisitCounter();
  const storage = memory({ 'mg-no-visits': '1' });
  const { win, sent, go } = browser({ url: 'https://club.invalid/privacy?utm_source=poster', referrer: 'https://example.org/', storage });
  count(win);
  assert.equal(sent.length, 0);
  storage.removeItem('mg-no-visits');
  go('/events');
  count(win);
  assert.deepEqual(sent.map(({ body }) => body), [{ page: '/events' }]);
});

test('admin pages send nothing, and still count as the first page', () => {
  const count = createVisitCounter();
  const { win, sent, go } = browser({ url: 'https://club.invalid/admin?utm_source=poster', referrer: 'https://example.org/' });
  count(win);
  for (const path of ['/admin/members', '/events/some-night/admin', '/events/some-night/admin/door']) {
    assert.equal(pagePattern(path), null);
    go(path);
    count(win);
  }
  assert.equal(sent.length, 0);
  for (const path of ['/events/some-night', '/events/admin', '/administration']) {
    go(path);
    count(win);
  }
  assert.deepEqual(sent.map(({ body }) => body), [{ page: '/events/some-night' }, { page: '/events/admin' }, { page: '/administration' }]);
});

test('storage blocked altogether (an in-app browser): still counted', () => {
  const { win, sent } = browser();
  Object.defineProperty(win, 'localStorage', { get: refuse });
  createVisitCounter()(win);
  assert.equal(sent.length, 1);
});

test('a send that fails, either way, is nobody’s problem', async () => {
  const unhandled = [];
  const note = (error) => unhandled.push(error);
  process.on('unhandledRejection', note);
  createVisitCounter()(browser({ fetch: async () => refuse() }).win);
  createVisitCounter()(browser({ fetch: refuse }).win);
  await new Promise((resolve) => setTimeout(resolve, 10));
  process.off('unhandledRejection', note);
  assert.deepEqual(unhandled, []);
});

test('the privacy page has the switch in its cookies section, off until the browser says otherwise', async () => {
  db.event = { findMany: async () => [], findFirst: async () => null };
  const { default: PrivacyPage } = await load('app/privacy/page.js');
  const markup = renderToStaticMarkup(await PrivacyPage());
  const cookies = markup.split('<section').find((section) => section.includes('<h2 id="cookies"'));
  assert.ok(cookies, 'there’s a cookies section');
  assert.match(cookies, /<button[^>]*role="switch"[^>]*aria-checked="false"[^>]*aria-label="Don’t count my visits"/);
  assert.equal(markup.match(/role="switch"/g).length, 1);
});
