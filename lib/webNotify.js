// Browser notifications on the website: the pure rules (no window, no
// network), tested in test/webNotify.test.mjs.
//   - bannerView: whether chat's banner (components/chat/
//     NotificationsBanner.js) shows, and which one.
//   - isAppleMobile / isStandalone: iPhone and iPad only allow notifications
//     for a site opened from the Home Screen.
//   - keyBytes / keyChanged: the VAPID public key a subscription needs, and
//     whether a subscription was made with an older one.
//   - openTarget: where a tapped notification may take an open chat tab.
// public/sw.js has its own copy of the link rule (a service worker can't
// import this file); test/serviceWorker.test.mjs checks the same cases.

export const DISMISSED_KEY = 'mg.notify.dismissed';
// Which member this browser's notifications are for (their user id), set when
// they turn them on. A shared computer never sends one member's to another.
export const OWNER_KEY = 'mg.notify.owner';
export const TURN_ON_TEXT = 'Turn on notifications';
export const HOME_SCREEN_TEXT = 'Add Manchester Gents to your Home Screen to get notifications';

// iPhone, iPod or iPad. iPadOS 13 and later asks for desktop sites, so it
// says it's a Mac; a Mac has no touch screen, an iPad has several points.
export function isAppleMobile({ userAgent = '', platform = '', maxTouchPoints = 0 } = {}) {
  if (/iPhone|iPad|iPod/.test(userAgent)) return true;
  const mac = /Macintosh/.test(userAgent) || platform === 'MacIntel';
  return mac && maxTouchPoints > 1;
}

// Opened from the Home Screen: Safari's navigator.standalone, or the
// (display-mode: standalone) media query everyone else uses.
export function isStandalone({ navigatorStandalone, displayModeStandalone } = {}) {
  return navigatorStandalone === true || displayModeStandalone === true;
}

// 'turnOn', 'homeScreen' or 'hidden'.
//   supported     the browser has service workers, PushManager and Notification
//   permission    Notification.permission (undefined when there's none)
//   dismissed     "Not now" was chosen (localStorage DISMISSED_KEY)
//   publicKey     the VAPID key from GET /api/v1/web-push (null while off)
//   waiting       something else is first: the read receipts note, another
//                 dialog or a menu
//   appleMobile, standalone   see above
//   failed        the tap granted permission, but subscribing or saving failed
//   closed        hidden for this visit (the browser's prompt was closed
//                 without an answer)
//   subscribed    false when notifications are allowed in this browser but
//                 aren't this member's (OWNER_KEY is someone else's, or
//                 unknown): offered again, and a tap needs no new prompt
export function bannerView({ supported, permission, dismissed, publicKey, waiting, appleMobile, standalone, failed, closed, subscribed } = {}) {
  if (waiting || dismissed || closed || !publicKey) return 'hidden';
  if (appleMobile && !standalone) return 'homeScreen';
  if (!supported) return 'hidden';
  if (permission === 'denied') return 'hidden';
  if (failed) return 'turnOn';
  if (permission === 'granted' && subscribed === false) return 'turnOn';
  return permission === 'default' ? 'turnOn' : 'hidden';
}

// What a page load does about this browser's subscription:
//   'resave'   this member's own: saved again, or made again if it's gone
//   'release'  allowed here, but someone else's (or nobody's known): removed
//              from the server and the browser, and the banner offers this
//              member their own
//   'forget'   signed out: the subscription (and who it was for) goes
//   'none'     nothing to do
//   status           the session: 'authenticated', 'unauthenticated', 'loading'
//   userId, owner    the member signed in, and OWNER_KEY (null when none is
//                    kept; undefined when storage is blocked, so it can't
//                    be known: nothing is removed)
//   permission       Notification.permission
//   hasSubscription  the browser has a push subscription
export function subscriptionAction({ status, userId, owner, permission, hasSubscription } = {}) {
  if (status === 'unauthenticated') return hasSubscription || owner ? 'forget' : 'none';
  if (status !== 'authenticated' || !userId || permission !== 'granted') return 'none';
  if (owner === userId) return 'resave';
  return hasSubscription && owner !== undefined ? 'release' : 'none';
}

// base64url (padded or not) to bytes, for pushManager.subscribe.
export function keyBytes(base64url) {
  const clean = String(base64url).replace(/=+$/, '');
  const base64 = clean.replace(/-/g, '+').replace(/_/g, '/');
  const padded = base64 + '='.repeat((4 - (base64.length % 4)) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

// The subscription's applicationServerKey (an ArrayBuffer, or a view on
// one) differs from the current key. Unknown (null) counts as the same, so a
// browser that doesn't say is left alone rather than resubscribed every load.
export function keyChanged(applicationServerKey, publicKey) {
  if (!applicationServerKey || !publicKey) return false;
  const had = ArrayBuffer.isView(applicationServerKey)
    ? new Uint8Array(applicationServerKey.buffer, applicationServerKey.byteOffset, applicationServerKey.byteLength)
    : new Uint8Array(applicationServerKey);
  const now = keyBytes(publicKey);
  if (had.length !== now.length) return true;
  for (let i = 0; i < had.length; i += 1) if (had[i] !== now[i]) return true;
  return false;
}

// A link from a notification, checked: { href, path, roomId } on this site
// (roomId for /chat?room=…), or null. Control characters and backslashes
// are refused outright (the URL parser would quietly drop or turn them into
// slashes), then the result must be on this very origin.
// eslint-disable-next-line no-control-regex
const ODD = /[\u0000-\u001f\u007f\\]/;
export function openTarget(raw, origin) {
  if (typeof raw !== 'string' || !raw || ODD.test(raw)) return null;
  let url;
  try {
    url = new URL(raw, origin);
  } catch {
    return null;
  }
  if (url.origin !== origin) return null;
  const roomId = url.pathname === '/chat' ? url.searchParams.get('room') || null : null;
  return { href: url.href, path: url.pathname, roomId };
}
