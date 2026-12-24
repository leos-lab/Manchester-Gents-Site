// The browser's side of counting visits: whether this one may be counted, and
// what's said about it. The switch on the privacy page is the only thing kept
// on the visitor's device. Reading `window.localStorage` can itself throw (some
// in-app browsers), so it's only ever touched inside a `try`.
import { pagePattern } from './analytics/clean';

export const NO_VISITS_KEY = 'mg-no-visits';

// Storage that can't be read holds no choice, so the visit still counts.
export function visitsAllowed(browser) {
  if (browser.navigator?.globalPrivacyControl === true) return false;
  try {
    return browser.storage.getItem(NO_VISITS_KEY) !== '1';
  } catch {
    return true;
  }
}

// False when the browser wouldn't save it.
export function setVisitsAllowed(storage, allowed) {
  try {
    if (allowed) storage.removeItem(NO_VISITS_KEY);
    else storage.setItem(NO_VISITS_KEY, '1');
    return true;
  } catch {
    return false;
  }
}

// A member's handle or a chat room never leaves the browser: the site only
// keeps the pattern anyway (lib/analytics/clean.js).
const PRIVATE = [
  [/^\/members\/[^/]+\/?$/, '/members/[handle]'],
  [/^\/chat\/[^/]+\/?$/, '/chat/[room]']
];

// Only the referring site's name: never its path or anything after it.
function siteOf(referrer) {
  try {
    const { protocol, host } = new URL(referrer);
    return host ? `${protocol}//${host}` : null;
  } catch {
    return null;
  }
}

// What brought the visitor is said once, with the first page.
export function visitBody({ pathname, search, referrer, first }) {
  const page = PRIVATE.find(([address]) => address.test(pathname))?.[1] || pathname;
  if (!first) return { page };
  const query = new URLSearchParams(search);
  const tags = ['source', 'medium', 'campaign', 'content'].map((name) => [name, query.get(`utm_${name}`)]).filter(([, value]) => value);
  const site = siteOf(referrer);
  return { page, ...(site && { referrer: site }), ...(tags.length && { utm: Object.fromEntries(tags) }) };
}

// One for each time the site is loaded in a tab. Given the window each time the
// path changes, it sends each page once in a row (React runs effects twice in
// development) and never complains.
export function createVisitCounter() {
  let last = null;
  return (win) => {
    const { pathname, search } = win.location;
    if (pathname === last) return;
    // Used up even if this page isn't counted.
    const first = last === null;
    last = pathname;
    // Such as an admin page: the site wouldn't count it, so nothing is sent.
    if (pagePattern(pathname) === null) return;
    const browser = {
      navigator: win.navigator,
      get storage() {
        return win.localStorage;
      }
    };
    if (!visitsAllowed(browser)) return;
    const body = JSON.stringify(visitBody({ pathname, search, referrer: win.document.referrer, first }));
    try {
      win.fetch('/api/visit', { method: 'POST', keepalive: true, headers: { 'Content-Type': 'application/json' }, body }).catch(() => {});
    } catch {
      // Not counted: nothing for the visitor to hear about.
    }
  };
}
