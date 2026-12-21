// Web Push to members' browsers (the website's service worker shows them).
// Only this server holds the VAPID private key: the website hands its own
// browser sends over as `web_push` notices (see parseWebPushNotice).
import { getVapidHeaders, sendNotification } from 'web-push';

const TTL = 24 * 3600; // a browser that's off for a day doesn't need old news
const CONCURRENCY = 10; // a big announcement mustn't open hundreds of sockets at once
// Sends waiting for one of those ten, across every call. Past this, a send is
// dropped (and logged) rather than queued, so a flood of notices can't grow
// memory without end. Ten thousand covers every member's browsers more than once.
const MAX_QUEUED = 10_000;
const TITLE_MAX = 120;
const BODY_MAX = 240;
const MAX_NOTICE_USERS = 500;

// Cut to `max` characters (whole code points, so no broken emoji), with an ellipsis.
export function cut(text, max) {
  const chars = [...String(text ?? '')];
  return chars.length <= max ? chars.join('') : `${chars.slice(0, max - 1).join('')}…`;
}

// One of the site's own pages ("/events/x"), or the home page. Never another
// site: "//host" and "/\host" are addresses elsewhere.
export function sitePath(path) {
  if (typeof path !== 'string' || path.length > 512 || !path.startsWith('/') || path.startsWith('//') || path.startsWith('/\\')) return '/';
  return path;
}

// The browsers' own push services. This server posts to the endpoint, which
// a member's browser supplied, so nothing else is ever sent to (a member's own
// server, an address on the home network). The website refuses the same list
// when a browser subscribes (lib/webPushRules.js).
const PUSH_SERVICE_HOSTS = ['fcm.googleapis.com', 'android.googleapis.com', 'push.services.mozilla.com', 'notify.windows.com', 'push.apple.com'];

export function isPushServiceEndpoint(endpoint) {
  if (typeof endpoint !== 'string' || endpoint.length > 1024) return false;
  let url;
  try {
    url = new URL(endpoint);
  } catch {
    return false;
  }
  if (url.protocol !== 'https:' || url.port || url.username || url.password) return false;
  const host = url.hostname.toLowerCase();
  return PUSH_SERVICE_HOSTS.some((h) => host === h || host.endsWith(`.${h}`));
}

// The host only: an endpoint is a capability URL, so it's never logged whole.
function hostOf(endpoint) {
  try {
    return new URL(endpoint).host;
  } catch {
    return 'an invalid endpoint';
  }
}

// At most `limit` jobs at once, shared by everyone who calls run(), with at
// most `maxQueued` waiting. run(work) resolves once its own job is done:
// true, or false if the line was full and it never ran.
export function createLimiter(limit, maxQueued) {
  let active = 0;
  const waiting = [];
  const release = () => {
    const next = waiting.shift();
    if (next)
      next(); // the slot passes straight to the next in line
    else active -= 1;
  };
  return {
    async run(work) {
      if (active < limit) active += 1;
      else if (waiting.length >= maxQueued) return false;
      else await new Promise((resolve) => waiting.push(resolve));
      try {
        await work();
      } finally {
        release();
      }
      return true;
    }
  };
}

// A `web_push` notice from the website: { userIds, title, body, path }.
// Returns it cleaned, or null if it isn't one.
export function parseWebPushNotice(notice) {
  const { userIds, title, body, path } = notice || {};
  if (!Array.isArray(userIds) || !userIds.length || userIds.length > MAX_NOTICE_USERS) return null;
  if (!userIds.every((id) => typeof id === 'string' && id.length > 0 && id.length <= 64)) return null;
  if (typeof title !== 'string' || !title || typeof body !== 'string') return null;
  if (path !== undefined && path !== null && typeof path !== 'string') return null;
  return { userIds: [...new Set(userIds)], msg: { title, body, path: sitePath(path) } };
}

// send: web-push's sendNotification; tests pass a stub. Throws if the keys
// aren't valid VAPID keys.
export function createWebPusher({ store, publicKey, privateKey, subject, log = console, send = sendNotification, maxQueued = MAX_QUEUED }) {
  const vapidDetails = { subject, publicKey, privateKey };
  // One limit for every send this pusher makes: chat pushes and the website's
  // notices (which arrive back to back, unawaited) share the same ten.
  const limiter = createLimiter(CONCURRENCY, maxQueued);
  // Checks the keys and subject now rather than failing every send.
  getVapidHeaders('https://push.example.com', subject, publicKey, privateKey, 'aes128gcm');

  async function deliver(targets, { title, body, url, tag }, urgency) {
    const browsers = targets.filter((t) => t.kind === 'web');
    const web = browsers.filter((t) => isPushServiceEndpoint(t.endpoint));
    if (web.length < browsers.length) log.error('web push: skipped', browsers.length - web.length, 'endpoints that are not push services');
    if (!web.length) return;
    const payload = JSON.stringify({ title: cut(title, TITLE_MAX), body: cut(body, BODY_MAX), url, tag });
    const gone = [];
    const ran = await Promise.all(
      web.map((t) =>
        limiter.run(async () => {
          try {
            await send({ endpoint: t.endpoint, keys: { p256dh: t.p256dh, auth: t.auth } }, payload, { TTL, urgency, vapidDetails });
          } catch (error) {
            if (error?.statusCode === 404 || error?.statusCode === 410) gone.push(t.endpoint);
            else log.error('web push failed', hostOf(t.endpoint), error?.statusCode || error?.code || 'error');
          }
        })
      )
    );
    const dropped = ran.filter((ok) => !ok).length;
    if (dropped) log.error('web push: dropped', dropped, 'sends, too many waiting');
    if (gone.length) await store.deleteWebPushSubscriptions(gone);
  }

  return {
    // Chat messages, reactions and report alerts: the same targets as the
    // phones get (see store.pushTargets); only the browsers are used here.
    sendPush(targets, { title, body, data = {} }) {
      const roomId = typeof data?.roomId === 'string' && data.roomId ? data.roomId : null;
      // webPath: the website's page where it differs from the app's screen (data.path).
      const url = roomId ? `/chat?room=${encodeURIComponent(roomId)}` : sitePath(data?.webPath ?? data?.path);
      return deliver(targets, { title, body, url, tag: roomId ? `room-${roomId}` : undefined }, 'high');
    },
    // The website's sends (announcements, night reminders, admin alerts).
    async toUsers(userIds, { title, body, path }) {
      const targets = await store.webPushSubscriptions(userIds);
      return deliver(targets, { title, body, url: sitePath(path) }, 'normal');
    }
  };
}
