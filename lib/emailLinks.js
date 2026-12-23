// The links in our emails open the app when it's on the phone, and the website
// otherwise. A phone decides by the address alone, so ours start with /go: the
// app claims those (lib/appLinks.js, mobile/app.config.js) and opens the right
// screen (mobile/src/lib/emailLinks.js), and without it middleware.js sends
// them on to the page itself. The same pages linked from anywhere else stay in
// the browser. Used in the middleware too, so nothing here may need Node.
const PREFIX = '/go';
const RENAMED = { '/': '/home', '/api/email/unsubscribe': '/unsubscribe' };
const SAME = /^\/(events(\/[a-z0-9-]+)?|reset-password)$/i;

// An address for an email. Other sites' are left alone, and so are pages of
// ours the app has no screen for. (/verify-email has been the app's from the
// start, without the prefix.)
export function appFirst(url, base) {
  if (!url) return url;
  let link;
  try {
    link = new URL(url);
    if (link.origin !== new URL(base).origin) return url;
  } catch {
    return url;
  }
  const path = Object.hasOwn(RENAMED, link.pathname) ? RENAMED[link.pathname] : SAME.test(link.pathname) ? link.pathname : null;
  return path ? `${link.origin}${PREFIX}${path}${link.search}` : url;
}

// The page a /go link is for, or null for any other address. One we don't
// know goes to the home page, so it can't send anyone somewhere unexpected.
export function emailLinkPage(pathname) {
  if (!/^\/go(\/|$)/.test(pathname)) return null;
  const path = pathname.slice(PREFIX.length).replace(/\/$/, '');
  const renamed = Object.entries(RENAMED).find(([, short]) => short === path);
  if (renamed) return renamed[0];
  return SAME.test(path) ? path : '/';
}

// Some mail apps open links in a browser of their own choosing, so the app on
// the phone never gets them. The middleware marks the pages it sends an email
// link on to with ?from=email, and components/OpenInApp.js then offers the app.
export const FROM_EMAIL = ['from', 'email'];

// What that offer opens, `link` going after the app's own scheme
// (lib/emailCheck.js appLink), or null for a page without one. Not a password
// reset: any app could claim our scheme, and the link's one-time code would go
// with it. That page does the whole job in the browser anyway.
export function openInApp(pathname) {
  if (pathname === '/') return { link: 'go/home', line: 'Carry on there.' };
  if (pathname === '/events') return { link: 'go/events', line: 'See what’s on there.' };
  if (/^\/events\/[a-z0-9-]+$/i.test(pathname)) return { link: `go${pathname}`, line: 'See this night there.' };
  return null;
}
