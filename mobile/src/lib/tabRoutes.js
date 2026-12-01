// Routes that open inside the tab you're in, so the tab bar (and the side
// rail on a folded iPhone Duo) stays (N10). Each tab's stack re-exports these
// screens (app/(tabs)/<tab>/member/[id].js and so on); a path for one of them
// becomes /<tab>/…, anything else stays where it is. Outside the tabs (a
// sheet, a notification) paths are left alone. Plain functions, no React.
export const TAB_ROUTES = {
  home: ['event', 'gallery', 'member', 'members', 'chat', 'notifications'],
  events: ['event', 'gallery', 'member', 'chat', 'notifications'],
  chats: ['member', 'chat', 'notifications'],
  profile: ['event', 'gallery', 'member', 'members', 'chat', 'notifications'],
  admin: ['notifications']
};

const firstSegment = (path) => String(path || '').split(/[/?#]/)[1] || '';

function inTab(path, tab) {
  if (!tab || typeof path !== 'string' || !path.startsWith('/')) return path;
  return TAB_ROUTES[tab]?.includes(firstSegment(path)) ? `/${tab}${path}` : path;
}

// '/member/12' in the Home tab -> '/home/member/12'. Takes a string or an
// { pathname, params } href.
export function tabHref(href, tab) {
  if (href && typeof href === 'object') return { ...href, pathname: inTab(href.pathname, tab) };
  return inTab(href, tab);
}
