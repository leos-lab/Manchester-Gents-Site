// The website's service worker, registered for signed-in members by
// components/ServiceWorker.js. It does three things:
//   - push: shows a browser notification ({ title, body, url, tag? } from the
//     chat server's Web Push, chat-server/src/webPush.js);
//   - notificationclick: opens the notification's page on this site, in an
//     open chat tab when there is one (ChatApp opens the chat on our message);
//   - fetch: pages come from the network; when there's no network at all, the
//     offline page (app/offline/route.js) instead.
// It caches only the offline page and its font: never API replies, signed-in
// pages or anything else. Tested in test/serviceWorker.test.mjs.
//
// Served with Cache-Control: no-cache (public/_headers, next.config.js), and
// it takes over as soon as it's installed, so a fix reaches everyone on
// their next visit. Change VERSION when the offline page or its font change.

const VERSION = 'v1';
const CACHE = `mg-offline-${VERSION}`;
const OFFLINE_URL = '/offline';
// Nice to have offline, but not worth failing the install over.
const OFFLINE_ASSETS = ['/fonts/Thelorin.otf'];
const ICON = '/icons/apple-touch-icon-180x180.png';
const FALLBACK_TITLE = 'Manchester Gents';

// A link on this site, as a full URL; anything else is the home page.
// Control characters and backslashes are refused outright (the URL parser
// would quietly drop them, or read a backslash as a slash), then the result
// must be on this very origin. Same rule as openTarget in lib/webNotify.js.
// eslint-disable-next-line no-control-regex
const ODD = /[\u0000-\u001f\u007f\\]/;
function siteUrl(raw) {
  const origin = self.location.origin;
  const home = `${origin}/`;
  if (typeof raw !== 'string' || !raw || ODD.test(raw)) return home;
  let url;
  try {
    url = new URL(raw, origin);
  } catch (e) {
    return home;
  }
  return url.origin === origin ? url.href : home;
}

function readPush(data) {
  let payload = null;
  try {
    payload = data ? data.json() : null;
  } catch (e) {
    payload = null;
  }
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) payload = {};
  const title = typeof payload.title === 'string' && payload.title.trim() ? payload.title : FALLBACK_TITLE;
  const options = {
    body: typeof payload.body === 'string' ? payload.body : '',
    icon: ICON,
    data: { url: siteUrl(payload.url) }
  };
  // One chat's notifications replace each other, and each new one still
  // sounds (a second message in the same chat isn't silent).
  if (typeof payload.tag === 'string' && payload.tag) {
    options.tag = payload.tag;
    options.renotify = true;
  }
  return { title, options };
}

self.addEventListener('push', (event) => {
  const { title, options } = readPush(event.data);
  event.waitUntil(self.registration.showNotification(title, options).catch(() => {}));
});

function pathOf(href) {
  try {
    const url = new URL(href);
    return { origin: url.origin, path: url.pathname, page: url.pathname + url.search };
  } catch (e) {
    return null;
  }
}

// The tab to use: for a chat, an open chat tab (the one in front first),
// which is told which chat to open; for another page, a tab already on it.
function pickWindow(windows, href) {
  const target = pathOf(href);
  const ours = windows
    .map((client) => ({ client, at: pathOf(client.url) }))
    .filter(({ at }) => at && at.origin === self.location.origin);
  if (target.path === '/chat') {
    const rank = ({ client }) => (client.focused ? 2 : 0) + (client.visibilityState === 'visible' ? 1 : 0);
    const chats = ours.filter(({ at }) => at.path === '/chat').sort((a, b) => rank(b) - rank(a));
    if (chats.length) return { client: chats[0].client, tell: true };
  }
  const same = ours.find(({ at }) => at.page === target.page);
  return same ? { client: same.client, tell: false } : null;
}

async function openPage(href) {
  const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
  const pick = pickWindow(windows, href);
  if (pick) {
    // Focused first, then told which chat to open: a tab that can't be
    // focused keeps the chat it has, and a new window opens instead.
    let focused = true;
    try {
      await pick.client.focus();
    } catch (e) {
      focused = false;
    }
    if (focused) {
      if (pick.tell) pick.client.postMessage({ type: 'open', url: href });
      return;
    }
  }
  if (self.clients.openWindow) await self.clients.openWindow(href);
}

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const data = event.notification.data;
  event.waitUntil(openPage(siteUrl(data && data.url)));
});

async function precache() {
  const cache = await self.caches.open(CACHE);
  const save = async (path) => {
    const res = await self.fetch(new Request(path, { cache: 'reload' }));
    if (!res.ok || res.redirected) throw new Error(`Couldn’t cache ${path} (${res.status}).`);
    await cache.put(path, res);
  };
  await Promise.all([save(OFFLINE_URL), ...OFFLINE_ASSETS.map((path) => save(path).catch(() => {}))]);
}

self.addEventListener('install', (event) => {
  self.skipWaiting();
  event.waitUntil(precache());
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const names = await self.caches.keys();
      await Promise.all(names.filter((name) => name.startsWith('mg-') && name !== CACHE).map((name) => self.caches.delete(name)));
      // The page request starts while the worker wakes up.
      if (self.registration.navigationPreload) await self.registration.navigationPreload.enable().catch(() => {});
      await self.clients.claim();
    })()
  );
});

async function fromCache(path) {
  const cache = await self.caches.open(CACHE);
  return (await cache.match(path)) || Response.error();
}

async function page(event) {
  try {
    const preloaded = await event.preloadResponse;
    if (preloaded) return preloaded;
    return await self.fetch(event.request);
  } catch (e) {
    // No network at all (a server error is shown as it is).
    return fromCache(OFFLINE_URL);
  }
}

async function asset(request, path) {
  try {
    return await self.fetch(request);
  } catch (e) {
    return fromCache(path);
  }
}

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  let url;
  try {
    url = new URL(request.url);
  } catch (e) {
    return;
  }
  if (url.origin !== self.location.origin) return;
  if (request.mode === 'navigate') {
    event.respondWith(page(event));
    return;
  }
  // The offline page's own font, exactly; everything else is the browser's.
  if (!url.search && OFFLINE_ASSETS.includes(url.pathname)) event.respondWith(asset(request, url.pathname));
});
