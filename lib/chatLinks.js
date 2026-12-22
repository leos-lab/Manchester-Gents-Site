// The website chat's link card (components/chat/LinkPreviewCard.js): where a
// tapped card goes, its picture and its accessible name. The app's rules are
// in mobile/src/lib/linkRoutes.js; the website opens its own pages itself.
// Plain functions, no React, so Node can test them (test/chatLinks.test.mjs).

// Pages a member can open on the site. A link to one of these on our own
// host stays on the site (next/link); any other path opens in a new tab.
const SITE_ROUTES = [
  /^\/$/,
  /^\/events$/,
  /^\/events\/[^/]+$/,
  /^\/events\/[^/]+\/photos$/,
  /^\/members$/,
  /^\/members\/[^/]+$/,
  /^\/(chat|profile|dashboard|notifications|guidelines|privacy|photo-notice|delete-account)$/,
  /^\/get-the-app(\/(ios|android))?$/
];

// The one picture a card may show: our own preview-picture route, relative
// (so same origin), with its 12-hex version. Anything else is no picture.
export const PREVIEW_IMAGE = /^\/api\/v1\/link-preview\/[A-Za-z0-9_-]+\/image\?v=[0-9a-f]{12}$/;

const bare = (host) =>
  String(host || '')
    .toLowerCase()
    .replace(/^www\./, '');

function parse(url) {
  if (typeof url !== 'string' || !url) return null;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:' ? parsed : null;
  } catch {
    return null;
  }
}

// Whether a path (no query) is one of the site's member pages. A trailing
// slash is the same page.
export function isSiteRoute(path) {
  if (typeof path !== 'string' || !path.startsWith('/') || path.startsWith('//')) return false;
  const trimmed = path.length > 1 ? path.replace(/\/+$/, '') || '/' : path;
  return SITE_ROUTES.some((route) => route.test(trimmed));
}

// Where a card goes, from the message's preview and the site's own host
// (window.location.host):
//   { type: 'internal', href: '/events/winter-ball' }   our page: next/link
//   { type: 'external', href: 'https://…' }             a new tab
//   null                                                not http(s): no link
// Always from the normalised URL, never the raw string.
export function cardLink(preview, siteHost) {
  const url = parse(preview?.url);
  if (!url) return null;
  const ownHost = typeof siteHost === 'string' ? siteHost.toLowerCase() : '';
  // The host with its port: another port on our name is another site.
  if (ownHost && bare(url.host) === bare(ownHost) && isSiteRoute(url.pathname)) {
    return { type: 'internal', href: `${url.pathname}${url.search}${url.hash}` };
  }
  return { type: 'external', href: url.href };
}

// The card's picture path, or null.
export function previewImage(imagePath) {
  return typeof imagePath === 'string' && PREVIEW_IMAGE.test(imagePath) ? imagePath : null;
}

// The site line: the site's name, else the link's host (without www.).
export function siteLabel(preview) {
  const name = typeof preview?.siteName === 'string' ? preview.siteName.trim() : '';
  if (name) return name;
  const url = parse(preview?.url);
  return url ? bare(url.hostname) : '';
}

export function cardLabel(preview) {
  return `Link: ${preview?.title || ''}, ${siteLabel(preview)}`;
}
