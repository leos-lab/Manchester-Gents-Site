// The links in our emails (the website's lib/emailLinks.js): https://…/go/…
// opens the app at the same thing, when the app is on the phone. (So does
// mcrgents://go/…, for trying them on a simulator.) Plain
// functions, no React, so Node can test them (test/emailLinks.test.mjs).
const LINK = /^(?:https?:\/\/[^/?#]+\/|[a-z][a-z0-9+.-]*:\/\/|\/)go(?:\/([^?#]*))?(\?[^#]*)?(?:#.*)?$/i;
const SLUG = /^[a-z0-9-]+$/i;

// The screens that answer a link by themselves, signed in or not. The "what's
// new" story waits until they're done.
export const LINK_SCREENS = ['/verify-email', '/reset-password', '/unsubscribe'];

// The screen a link is for; '/' for "Open Manchester Gents" and anything this
// version of the app doesn't know; null when it isn't one of these links.
export function emailLinkPath(link) {
  const match = String(link || '').match(LINK);
  if (!match) return null;
  const [name, slug, ...more] = (match[1] || '').replace(/\/$/, '').split('/');
  const query = match[2] || '';
  if (more.length) return '/';
  if (name === 'events') {
    if (slug === undefined) return '/events';
    return SLUG.test(slug) && slug !== 'latest' ? `/events/event/${slug}` : '/events';
  }
  if (slug === undefined && (name === 'reset-password' || name === 'unsubscribe')) return `/${name}${query}`;
  return '/';
}

// A link to something only members see, opened by someone who isn't signed in
// (or hasn't confirmed their email): kept while they do, then opened
// (app/_layout.js). One at a time, and for an hour at most. A saved sign-in
// can turn out to have run out just after the link opened (their password was
// reset elsewhere, say): then it's kept too.
const KEEP_MS = 60 * 60 * 1000;
const RAN_OUT_MS = 20 * 1000;
let open = false;
let kept = null; // { path, at, opened }: opened is when they got to see it

export function keepForSignIn(path, now = Date.now()) {
  if (path?.startsWith('/events')) kept = { path, at: now, opened: open ? now : null };
}

// Said whenever that changes. Turning true, it returns the link to open, once.
export function membersOpen(ready, now = Date.now()) {
  open = ready;
  if (kept && !ready && kept.opened !== null) {
    if (now - kept.opened < RAN_OUT_MS) kept.opened = null;
    else kept = null;
  }
  if (!ready || !kept || kept.opened !== null) return null;
  if (now - kept.at > KEEP_MS) {
    kept = null;
    return null;
  }
  kept.opened = now;
  return kept.path;
}
