// Where a link preview card goes when tapped. Our own links (this build's
// API host, with or without "www.") open inside the app; everything else goes
// to the browser, and only http and https ever open. Plain functions, no
// React, so Node can test them (test/linkRoutes.test.mjs).

const bare = (host) =>
  String(host || '')
    .toLowerCase()
    .replace(/^www\./, '');

function parse(url) {
  try {
    const parsed = new URL(String(url));
    return parsed.protocol === 'http:' || parsed.protocol === 'https:' ? parsed : null;
  } catch {
    return null;
  }
}

function decode(segment) {
  try {
    return decodeURIComponent(segment).trim();
  } catch {
    return '';
  }
}

// What a decoded segment may be before it goes into one of the app's
// routes: a night's slug, or a member's id (the site's cuids). Anything
// else ("..%2F", other characters) opens in the browser instead.
const SLUG = /^[a-z0-9-]+$/i;
const MEMBER_ID = /^c[a-z0-9]{24}$/;

// What a tapped card does, from { url, kind } (the message's preview). Each
// target also has `url`, the link as parsed: the browser opens that, never
// the preview's own string.
//   { type: 'night', slug }     a night (the website's /events/<slug>)
//   { type: 'gallery', slug }   a night's photos (/events/<slug>/photos)
//   { type: 'member', id }      /members/<id>
//   { type: 'screen', path }    home, the nights list, the members list
//   { type: 'external', url }   open in the browser
//   null                        not an http(s) link: do nothing
// A night or member link needs its `kind` to agree with the path, so a card
// never opens a screen it wasn't built for.
export function linkTarget(preview, { apiUrl } = {}) {
  const url = parse(preview?.url);
  if (!url) return null;
  const href = url.href;
  const external = { type: 'external', url: href };
  const own = parse(apiUrl);
  if (!own || bare(url.hostname) !== bare(own.hostname)) return external;

  const path = url.pathname.replace(/\/+$/, '') || '/';
  const kind = preview?.kind;
  const night = path.match(/^\/events\/([^/]+)(\/photos)?$/);
  if (night && night[1] !== 'latest' && (kind === 'night' || kind === 'site')) {
    const slug = decode(night[1]);
    if (!SLUG.test(slug)) return external;
    return night[2] ? { type: 'gallery', slug, url: href } : kind === 'night' ? { type: 'night', slug, url: href } : external;
  }
  const member = path.match(/^\/members\/([^/]+)$/);
  if (member && kind === 'member') {
    const id = decode(member[1]);
    return MEMBER_ID.test(id) ? { type: 'member', id, url: href } : external;
  }
  if (kind === 'site') {
    if (path === '/') return { type: 'screen', path: '/home', url: href };
    if (path === '/events') return { type: 'screen', path: '/events', url: href };
    if (path === '/members') return { type: 'screen', path: '/members', url: href };
  }
  return external;
}

// One of our own pages, whether or not the app has a screen for it: those the
// app doesn't have open over the chat, not in another app.
export function isOwnLink(url, apiUrl) {
  const link = parse(url);
  const own = parse(apiUrl);
  return Boolean(link && own && bare(link.hostname) === bare(own.hostname));
}

// The night's id from its slug: the app's screens take ids, the website's
// links carry slugs. The night route accepts a slug (so does an updated
// server); an older server answers 404, so then the upcoming nights, then the
// past ones, are searched. Null when it isn't there (or the lookups fail), and
// the caller opens the browser. The fallback can go once production has the
// route.
export async function findNightId(slug, api) {
  try {
    const { event } = await api.event(slug);
    if (event?.id) return event.id;
  } catch {
    // An older server, or a night this member can't see: search the lists.
  }
  for (const scope of ['upcoming', 'past']) {
    try {
      const { events } = await api.events(scope);
      const found = events?.find((e) => e.slug === slug);
      if (found) return found.id;
    } catch {
      return null;
    }
  }
  return null;
}

// The card's picture: only our own preview-picture route, exactly as the
// website checks it (lib/chatLinks.js PREVIEW_IMAGE), resolved against the
// API host. Anything else (another host, a path that climbs out) is no
// picture.
const IMAGE_PATH = /^\/api\/v1\/link-preview\/[A-Za-z0-9_-]+\/image\?v=[0-9a-f]{12}$/;

export function imageSource(imagePath, apiUrl) {
  if (typeof imagePath !== 'string' || !IMAGE_PATH.test(imagePath)) return null;
  return { uri: `${String(apiUrl).replace(/\/+$/, '')}${imagePath}` };
}

// The site line: the site's name, else the link's host.
export function siteLabel(preview) {
  const name = typeof preview?.siteName === 'string' ? preview.siteName.trim() : '';
  if (name) return name;
  const url = parse(preview?.url);
  return url ? bare(url.hostname) : '';
}

export function cardLabel(preview) {
  return `Link: ${preview?.title || ''}, ${siteLabel(preview)}`;
}
