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

// What a tapped card does, from { url, kind } (the message's preview):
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
  const external = { type: 'external', url: url.href };
  const own = parse(apiUrl);
  if (!own || bare(url.hostname) !== bare(own.hostname)) return external;

  const path = url.pathname.replace(/\/+$/, '') || '/';
  const kind = preview?.kind;
  const night = path.match(/^\/events\/([^/]+)(\/photos)?$/);
  if (night && night[1] !== 'latest' && (kind === 'night' || kind === 'site')) {
    const slug = decode(night[1]);
    if (!slug) return external;
    return night[2] ? { type: 'gallery', slug } : kind === 'night' ? { type: 'night', slug } : external;
  }
  const member = path.match(/^\/members\/([^/]+)$/);
  if (member && kind === 'member') {
    const id = decode(member[1]);
    return id ? { type: 'member', id } : external;
  }
  if (kind === 'site') {
    if (path === '/') return { type: 'screen', path: '/home' };
    if (path === '/events') return { type: 'screen', path: '/events' };
    if (path === '/members') return { type: 'screen', path: '/members' };
  }
  return external;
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

const IMAGE_PATH = '/api/v1/link-preview/';

// The card's picture: only our own preview-picture route, resolved against
// the API host. Anything else (another host, a path that climbs out) is no
// picture.
export function imageSource(imagePath, apiUrl) {
  if (typeof imagePath !== 'string' || !imagePath.startsWith(IMAGE_PATH) || imagePath.includes('..') || imagePath.includes('\\')) return null;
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
