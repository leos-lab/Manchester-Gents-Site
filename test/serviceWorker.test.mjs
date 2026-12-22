// The website's service worker (public/sw.js), run in a sandbox with a fake
// `self`: what a push shows, where a tapped notification goes, what it
// caches (only the offline page and its font) and what it answers.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { createRequire } from 'node:module';

const SOURCE = readFileSync(new URL('../public/sw.js', import.meta.url), 'utf8');
const ORIGIN = 'https://dev.manchestergents.com';
const ICON = '/icons/apple-touch-icon-180x180.png';

class FakeRequest {
  constructor(url, init = {}) {
    this.url = new URL(url, ORIGIN).href;
    this.method = init.method || 'GET';
    this.mode = init.mode || 'cors';
    this.cache = init.cache || 'default';
  }
}

const page = (status = 200, extra = {}) => ({ ok: status >= 200 && status < 300, status, redirected: false, ...extra });

// A fresh worker each time, with what it was given and what it did.
function worker({ network, caches: startCaches = {}, windows = [] } = {}) {
  const handlers = {};
  const log = { shown: [], opened: [], focused: [], posted: [], steps: [], put: [], deleted: [], skipWaiting: 0, claimed: 0, fetched: [] };
  const stores = new Map(Object.entries(startCaches).map(([name, entries]) => [name, new Map(Object.entries(entries))]));
  const keyOf = (req) => new URL(typeof req === 'string' ? req : req.url, ORIGIN).pathname;
  const cacheApi = {
    async open(name) {
      if (!stores.has(name)) stores.set(name, new Map());
      const store = stores.get(name);
      return {
        async put(req, res) {
          log.put.push([name, keyOf(req)]);
          store.set(keyOf(req), res);
        },
        async match(req) {
          return store.get(keyOf(req));
        }
      };
    },
    async keys() {
      return [...stores.keys()];
    },
    async delete(name) {
      log.deleted.push(name);
      return stores.delete(name);
    },
    async match(req) {
      for (const store of stores.values()) if (store.has(keyOf(req))) return store.get(keyOf(req));
      return undefined;
    }
  };
  const clientList = windows.map((w) => ({
    type: 'window',
    focused: false,
    visibilityState: 'visible',
    ...w,
    postMessage(message) {
      // Copied out of the sandbox, as a real postMessage copies it.
      log.posted.push([w.id, JSON.parse(JSON.stringify(message))]);
      log.steps.push(`post ${w.id}`);
    },
    async focus() {
      log.steps.push(`focus ${w.id}`);
      if (w.focusFails) throw new Error('Not allowed to focus a window.');
      log.focused.push(w.id);
      return this;
    }
  }));
  const self = {
    location: new URL('/sw.js', ORIGIN),
    addEventListener(type, fn) {
      handlers[type] = fn;
    },
    registration: {
      async showNotification(title, options) {
        log.shown.push([title, options]);
      },
      navigationPreload: { async enable() {} }
    },
    clients: {
      async matchAll(options) {
        log.matchAll = options;
        return clientList;
      },
      async openWindow(url) {
        log.opened.push(url);
        return null;
      },
      async claim() {
        log.claimed += 1;
      }
    },
    async skipWaiting() {
      log.skipWaiting += 1;
    },
    caches: cacheApi,
    async fetch(req) {
      log.fetched.push(req);
      if (!network) throw new TypeError('Failed to fetch');
      return network(req);
    },
    Request: FakeRequest,
    Response,
    URL,
    Promise,
    console
  };
  self.self = self;
  vm.createContext(self);
  vm.runInContext(SOURCE, self, { filename: 'sw.js' });
  const fire = async (type, event) => {
    const waits = [];
    let responded = null;
    const ev = {
      ...event,
      waitUntil(p) {
        waits.push(p);
      },
      respondWith(p) {
        responded = Promise.resolve(p);
      }
    };
    handlers[type](ev);
    await Promise.all(waits);
    return responded ? { response: await responded } : { response: undefined, ignored: true };
  };
  return { handlers, log, fire, stores };
}

const pushOf = (value) => ({ data: { json: () => (typeof value === 'function' ? value() : value) } });

test('push: shows the title, body, chat tag and icon, and keeps the link', async () => {
  const w = worker();
  await w.fire('push', pushOf({ title: 'Alex', body: 'Pint?', url: '/chat?room=r1', tag: 'room-r1' }));
  assert.equal(w.log.shown.length, 1);
  const [title, options] = w.log.shown[0];
  assert.equal(title, 'Alex');
  assert.equal(options.body, 'Pint?');
  assert.equal(options.icon, ICON);
  assert.equal(options.tag, 'room-r1');
  // The next message in the same chat replaces this one and still sounds.
  assert.equal(options.renotify, true);
  assert.equal(options.data.url, `${ORIGIN}/chat?room=r1`);
});

test('push: without a tag there is none (announcements and reminders stack)', async () => {
  const w = worker();
  await w.fire('push', pushOf({ title: 'Tonight', body: 'Doors at 8', url: '/events/x' }));
  const [, options] = w.log.shown[0];
  assert.equal('tag' in options, false);
  assert.equal('renotify' in options, false);
  assert.equal(options.data.url, `${ORIGIN}/events/x`);
});

test('push: anything unreadable still shows a plain notification, and never throws', async () => {
  for (const event of [
    { data: null },
    {},
    pushOf(() => {
      throw new SyntaxError('Unexpected token');
    }),
    pushOf(null),
    pushOf('just text'),
    pushOf([1, 2]),
    pushOf({ title: 42, body: { x: 1 }, url: 7, tag: 9 }),
    pushOf({ title: '   ', body: 'Hi' })
  ]) {
    const w = worker();
    await w.fire('push', event);
    assert.equal(w.log.shown.length, 1, JSON.stringify(event));
    const [title, options] = w.log.shown[0];
    assert.equal(title, 'Manchester Gents');
    assert.equal(typeof options.body, 'string');
    assert.equal(options.icon, ICON);
    assert.equal(options.data.url, `${ORIGIN}/`);
    assert.equal('tag' in options, false);
  }
});

test('push: a link off the site becomes the home page', async () => {
  const w = worker();
  await w.fire('push', pushOf({ title: 'Alex', body: 'x', url: 'https://evil.example/' }));
  assert.equal(w.log.shown[0][1].data.url, `${ORIGIN}/`);
});

const click = (url) => {
  const note = { data: { url }, closed: false };
  note.close = () => {
    note.closed = true;
  };
  return { notification: note };
};

test('notificationclick: only links on this site; anything else opens the home page', async () => {
  const cases = [
    ['/chat?room=abc', `${ORIGIN}/chat?room=abc`],
    [`${ORIGIN}/events/x#top`, `${ORIGIN}/events/x#top`],
    ['//evil.example/x', `${ORIGIN}/`],
    ['https://evil.example/', `${ORIGIN}/`],
    ['http://dev.manchestergents.com/chat', `${ORIGIN}/`],
    ['/\\evil.example', `${ORIGIN}/`],
    ['\t//evil.example', `${ORIGIN}/`],
    ['/chat\n', `${ORIGIN}/`],
    ['\u0000//evil.example', `${ORIGIN}/`],
    ['javascript:alert(1)', `${ORIGIN}/`],
    ['data:text/html,hi', `${ORIGIN}/`],
    ['', `${ORIGIN}/`],
    [null, `${ORIGIN}/`],
    [42, `${ORIGIN}/`]
  ];
  for (const [url, expected] of cases) {
    const w = worker();
    const event = click(url);
    await w.fire('notificationclick', event);
    assert.equal(event.notification.closed, true);
    assert.deepEqual(w.log.opened, [expected], JSON.stringify(url));
  }
});

test('notificationclick: an open chat tab is told which chat to open, and focused', async () => {
  const w = worker({
    windows: [
      { id: 'home', url: `${ORIGIN}/` },
      { id: 'chat-back', url: `${ORIGIN}/chat?room=old`, visibilityState: 'hidden' },
      { id: 'chat-front', url: `${ORIGIN}/chat`, focused: true }
    ]
  });
  await w.fire('notificationclick', click('/chat?room=r1'));
  assert.deepEqual(w.log.posted, [['chat-front', { type: 'open', url: `${ORIGIN}/chat?room=r1` }]]);
  assert.deepEqual(w.log.focused, ['chat-front']);
  assert.deepEqual(w.log.opened, []);
  assert.equal(w.log.matchAll.type, 'window');
  assert.equal(w.log.matchAll.includeUncontrolled, true);
});

test('notificationclick: the chat tab is focused before it is told which chat to open', async () => {
  const w = worker({ windows: [{ id: 'chat', url: `${ORIGIN}/chat?room=old` }] });
  await w.fire('notificationclick', click('/chat?room=r1'));
  assert.deepEqual(w.log.steps, ['focus chat', 'post chat']);
});

test('notificationclick: a chat tab that can’t be focused is left alone, and a new window opens', async () => {
  const w = worker({ windows: [{ id: 'chat', url: `${ORIGIN}/chat?room=old`, focusFails: true }] });
  await w.fire('notificationclick', click('/chat?room=r1'));
  assert.deepEqual(w.log.posted, [], 'the tab the member is not looking at keeps its chat');
  assert.deepEqual(w.log.opened, [`${ORIGIN}/chat?room=r1`]);
});

test('the service worker is always checked with the server: no-cache on Workers and in next.config.js', async () => {
  const file = readFileSync(new URL('../public/_headers', import.meta.url), 'utf8');
  const block = file.match(/^\/sw\.js\n((?:[ \t]+.*\n?)+)/m);
  assert.ok(block, 'public/_headers has a /sw.js block');
  assert.match(block[1], /^\s+Cache-Control: no-cache\s*$/m);

  const config = createRequire(import.meta.url)('../next.config.js');
  const rules = await config.headers();
  const sw = rules.find((rule) => rule.source === '/sw.js');
  assert.ok(sw, 'next.config.js has a /sw.js rule');
  assert.deepEqual(
    sw.headers.filter((h) => h.key.toLowerCase() === 'cache-control').map((h) => h.value),
    ['no-cache']
  );
});

test('notificationclick: a chat link with no chat tab opens a new window', async () => {
  const w = worker({ windows: [{ id: 'home', url: `${ORIGIN}/` }] });
  await w.fire('notificationclick', click('/chat?room=r1'));
  assert.deepEqual(w.log.posted, []);
  assert.deepEqual(w.log.opened, [`${ORIGIN}/chat?room=r1`]);
});

test('notificationclick: another page already open is focused; otherwise a new window', async () => {
  const open = worker({ windows: [{ id: 'reports', url: `${ORIGIN}/admin/chat-reports` }, { id: 'chat', url: `${ORIGIN}/chat` }] });
  await open.fire('notificationclick', click('/admin/chat-reports'));
  assert.deepEqual(open.log.focused, ['reports']);
  assert.deepEqual(open.log.posted, []);
  assert.deepEqual(open.log.opened, []);

  const closed = worker({ windows: [{ id: 'chat', url: `${ORIGIN}/chat` }] });
  await closed.fire('notificationclick', click('/admin/chat-reports'));
  assert.deepEqual(closed.log.posted, []);
  assert.deepEqual(closed.log.opened, [`${ORIGIN}/admin/chat-reports`]);
});

test('notificationclick: a tab on another site is never used', async () => {
  const w = worker({ windows: [{ id: 'other', url: 'https://evil.example/chat' }] });
  await w.fire('notificationclick', click('/chat?room=r1'));
  assert.deepEqual(w.log.posted, []);
  assert.deepEqual(w.log.focused, []);
  assert.deepEqual(w.log.opened, [`${ORIGIN}/chat?room=r1`]);
});

test('install: caches the offline page fresh from the network, and takes over at once', async () => {
  const w = worker({ network: () => page(200) });
  await w.fire('install', {});
  const paths = w.log.put.map(([, path]) => path).sort();
  assert.deepEqual(paths, ['/fonts/Thelorin.otf', '/offline']);
  assert.ok(w.log.put.every(([name]) => /^mg-offline-v\d+$/.test(name)));
  assert.ok(w.log.fetched.every((req) => req.cache === 'reload'));
  assert.equal(w.log.skipWaiting, 1);
});

test('install: fails if the offline page can’t be cached; the font is optional', async () => {
  const bad = worker({ network: (req) => (req.url.endsWith('/offline') ? page(503) : page(200)) });
  await assert.rejects(bad.fire('install', {}));

  const moved = worker({ network: (req) => (req.url.endsWith('/offline') ? page(200, { redirected: true }) : page(200)) });
  await assert.rejects(moved.fire('install', {}));

  const noFont = worker({ network: (req) => (req.url.endsWith('/offline') ? page(200) : page(404)) });
  await noFont.fire('install', {});
  assert.deepEqual(
    noFont.log.put.map(([, path]) => path),
    ['/offline']
  );
});

test('activate: removes older caches of ours and claims open pages', async () => {
  const w = worker({ caches: { 'mg-offline-v0': {}, 'someone-else': {} } });
  await w.fire('install', {}).catch(() => {});
  await w.fire('activate', {});
  assert.deepEqual(w.log.deleted, ['mg-offline-v0']);
  assert.equal(w.log.claimed, 1);
});

const nav = (path, extra = {}) => ({ request: new FakeRequest(new URL(path, ORIGIN).href, { mode: 'navigate', ...extra }) });

test('fetch: a page loads from the network, and nothing is cached', async () => {
  const fresh = page(200, { body: 'chat' });
  const w = worker({ network: () => fresh });
  const { response } = await w.fire('fetch', nav('/chat'));
  assert.equal(response, fresh);
  assert.deepEqual(w.log.put, []);
});

test('fetch: a server error is shown as it is (only no network means offline)', async () => {
  const down = page(503);
  const w = worker({ network: () => down });
  const { response } = await w.fire('fetch', nav('/chat'));
  assert.equal(response, down);
});

// The current cache's name: the one install fills.
async function cacheName() {
  const probe = worker({ network: () => page(200) });
  await probe.fire('install', {});
  return probe.log.put[0][0];
}

test('fetch: with no network, a page is the cached offline page', async () => {
  const offline = page(200, { body: 'offline' });
  const w = worker({ network: null, caches: { [await cacheName()]: { '/offline': offline } } });
  const { response } = await w.fire('fetch', nav('/chat?room=r1'));
  assert.equal(response, offline);
});

test('fetch: no network and no cached page gives a network error, not a crash', async () => {
  const w = worker({ network: null });
  const { response } = await w.fire('fetch', nav('/chat'));
  assert.equal(response.type, 'error');
});

test('fetch: the preloaded page is used when there is one', async () => {
  const preloaded = page(200, { body: 'preloaded' });
  const w = worker({ network: () => page(200) });
  const { response } = await w.fire('fetch', { ...nav('/'), preloadResponse: Promise.resolve(preloaded) });
  assert.equal(response, preloaded);
  assert.deepEqual(w.log.fetched, []);
});

test('fetch: the offline page’s font is served from the cache only when the network fails', async () => {
  const font = page(200, { body: 'font' });
  const request = () => ({ request: new FakeRequest(`${ORIGIN}/fonts/Thelorin.otf`, { mode: 'cors' }) });
  const offline = worker({ network: null, caches: { [await cacheName()]: { '/fonts/Thelorin.otf': font } } });
  assert.equal((await offline.fire('fetch', request())).response, font);
  const fresh = page(200, { body: 'fresh font' });
  const online = worker({ network: () => fresh });
  assert.equal((await online.fire('fetch', request())).response, fresh);
  assert.deepEqual(online.log.put, []);
});

test('fetch: everything else is left to the browser', async () => {
  const w = worker({ network: () => page(200) });
  for (const event of [
    { request: new FakeRequest(`${ORIGIN}/api/v1/web-push`, { method: 'POST', mode: 'cors' }) },
    { request: new FakeRequest(`${ORIGIN}/chat`, { method: 'POST', mode: 'navigate' }) },
    { request: new FakeRequest(`${ORIGIN}/api/v1/me`, { mode: 'cors' }) },
    { request: new FakeRequest(`${ORIGIN}/_next/static/chunks/app.js`, { mode: 'no-cors' }) },
    { request: new FakeRequest(`${ORIGIN}/fonts/Thelorin.otf?v=2`, { mode: 'cors' }) },
    { request: new FakeRequest('https://evil.example/', { mode: 'navigate' }) },
    { request: new FakeRequest('https://images.pinstripehq.com/x.jpg', { mode: 'no-cors' }) }
  ]) {
    const { ignored } = await w.fire('fetch', event);
    assert.equal(ignored, true, `${event.request.method} ${event.request.url}`);
  }
  assert.deepEqual(w.log.fetched, []);
  assert.deepEqual(w.log.put, []);
});
