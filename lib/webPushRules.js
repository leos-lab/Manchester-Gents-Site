// Browser notifications (Web Push): the pure rules, kept apart from Prisma so
// they can be unit tested (test/webPushRules.test.mjs). The website stores
// subscriptions and hands sends to the chat server (lib/webPushRelay.js),
// which holds the VAPID private key and does the sending.

const ENDPOINT_MAX = 1024;
export const TITLE_MAX = 120;
export const BODY_MAX = 240;
// pg_notify payloads must stay under 8000 bytes.
const NOTICE_MAX_BYTES = 7000;
const NOTICE_MAX_IDS = 150;

// The browsers' own push services. The chat server posts to the endpoint, so
// anything else (a member's own server, an address on the home network) is
// refused here and skipped there (chat-server/src/pushServices.js keeps the same list).
const PUSH_SERVICE_HOSTS = ['fcm.googleapis.com', 'android.googleapis.com', 'push.services.mozilla.com', 'notify.windows.com', 'push.apple.com'];

export function isPushServiceEndpoint(endpoint) {
  if (typeof endpoint !== 'string' || !endpoint || endpoint.length > ENDPOINT_MAX) return false;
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

// Unpadded base64url: a P-256 public key is 65 bytes starting 0x04 (87
// characters, the first "B"); the auth secret is 16 bytes (22 characters).
const P256DH = /^B[A-Za-z0-9_-]{86}$/;
const AUTH = /^[A-Za-z0-9_-]{22}$/;
const unpad = (value) => (typeof value === 'string' ? value.replace(/=+$/, '') : '');

// A browser's PushSubscription.toJSON(): { endpoint, keys: { p256dh, auth } }.
// Returns { subscription } ready to store, or { error }.
export function parseSubscription(body) {
  const { endpoint, keys } = body || {};
  if (!isPushServiceEndpoint(endpoint)) return { error: 'Invalid subscription endpoint.' };
  const p256dh = unpad(keys?.p256dh);
  const auth = unpad(keys?.auth);
  if (!P256DH.test(p256dh) || !AUTH.test(auth)) return { error: 'Invalid subscription keys.' };
  return { subscription: { endpoint, p256dh, auth } };
}

// Cut to `max` characters (whole code points, so no broken emoji), with an ellipsis.
export function cut(text, max) {
  const chars = [...String(text ?? '')];
  return chars.length <= max ? chars.join('') : `${chars.slice(0, max - 1).join('')}…`;
}

// The `web_push` notices for one send, each small enough for pg_notify.
export function webPushNotices(userIds, { title, body, path, urgent = false }) {
  const base = { type: 'web_push', userIds: [], title: cut(title, TITLE_MAX), body: cut(body, BODY_MAX), path: path || '/', ...(urgent ? { urgent: true } : {}) };
  const encoder = new TextEncoder();
  const size = (notice) => encoder.encode(JSON.stringify(notice)).length;
  const notices = [];
  let current = { ...base, userIds: [] };
  for (const id of [...new Set(userIds)]) {
    const next = { ...current, userIds: [...current.userIds, id] };
    if (current.userIds.length && (next.userIds.length > NOTICE_MAX_IDS || size(next) > NOTICE_MAX_BYTES)) {
      notices.push(current);
      current = { ...base, userIds: [id] };
    } else {
      current = next;
    }
  }
  if (current.userIds.length) notices.push(current);
  return notices;
}

// Which event a push is about: data.path "/event/<id>" (the app's screen) or data.eventId.
export function eventIdOf(data = {}) {
  const fromPath = typeof data?.path === 'string' ? data.path.match(/^\/event\/([^/?#]+)$/)?.[1] : null;
  return fromPath || (typeof data?.eventId === 'string' ? data.eventId : null);
}

// The admin page for one of the app's admin screens: /admin/reports and
// /admin/member/<id> have their own, and the rest open the overview.
export function adminPage(screen, id) {
  if (screen === 'reports') return '/admin/chat-reports';
  return screen === 'member' && id ? `/admin/members/${encodeURIComponent(id)}` : '/admin';
}

// The website page a notification opens. Callers pass the app's data (its
// paths are app screens, as in app/notifications/page.js); eventSlug is the
// slug of eventIdOf(data)'s event, if there is one. Never /chat without a chat.
export function webPushPath(data = {}, eventSlug = null) {
  if (typeof data?.roomId === 'string' && data.roomId) return `/chat?room=${encodeURIComponent(data.roomId)}`;
  const path = typeof data?.path === 'string' && data.path.startsWith('/') ? data.path : '';
  const [, kind, id] = path.split('/');
  if (kind === 'chat' && id) return `/chat?room=${encodeURIComponent(id)}`;
  if (kind === 'admin') return adminPage(id, path.split('/')[3]);
  if (kind === 'events' && id) return path;
  if (eventIdOf(data)) return eventSlug ? `/events/${encodeURIComponent(eventSlug)}` : '/';
  return '/';
}

// Members with a browser subscription whom an app push to `appUserIds`
// doesn't reach (pushToUsers already relays to those members' browsers).
// A browser subscription never counts as having the app.
export function browserOnlyIds(appUserIds = [], browserUserIds = []) {
  const onApp = new Set(appUserIds || []);
  return [...new Set(browserUserIds || [])].filter((id) => !onApp.has(id));
}
