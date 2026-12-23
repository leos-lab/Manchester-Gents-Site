// Routes that open inside the tab you're in, so the tab bar (and the side
// rail on a folded iPhone Duo) stays (N10). Each tab's stack re-exports these
// screens (app/(tabs)/<tab>/member/[id].js and so on); a path for one of them
// becomes /<tab>/…, anything else stays where it is. Outside the tabs (a
// sheet, a notification) paths are left alone. Plain functions, no React.
export const TAB_ROUTES = {
  home: ['event', 'gallery', 'member', 'chat', 'notifications'],
  events: ['event', 'gallery', 'member', 'chat', 'notifications'],
  members: ['event', 'gallery', 'member', 'chat', 'notifications'],
  chats: ['member', 'chat', 'notifications'],
  profile: ['event', 'gallery', 'member', 'members', 'chat', 'notifications']
};

const firstSegment = (path) => String(path || '').split(/[/?#]/)[1] || '';

// Admin's screens are in Home's stack. The website and the chat server call
// them /admin/…, as do notifications sent while Admin was a tab.
const isAdminPath = (path) => /^\/admin(?=[/?#]|$)/.test(String(path || ''));

function inTab(path, tab) {
  if (isAdminPath(path)) return `/home${path}`;
  if (!tab || typeof path !== 'string' || !path.startsWith('/')) return path;
  return TAB_ROUTES[tab]?.includes(firstSegment(path)) ? `/${tab}${path}` : path;
}

// '/member/12' in the Home tab -> '/home/member/12'. Takes a string or an
// { pathname, params } href.
export function tabHref(href, tab) {
  if (href && typeof href === 'object') return { ...href, pathname: inTab(href.pathname, tab) };
  return inTab(href, tab);
}

// A link from outside the app (mcrgents://gallery/12, a share) to a night or
// its photos opens in the What's on tab, as the same screens do from inside
// the app: on the root stack the gallery had no tab bar and a shorter cover
// band (L15). Other links are left alone. Used by app/+native-intent.js.
//
// `initial`: the link that opened the app. There's nothing behind its screen,
// so a chat, a member or the inbox had no way back; in a tab, the tab's own
// first screen is behind it (`anchor` in the tab's _layout.js). With the app
// already open they go over the screen you're on, as before.
const OPENS_IN = { chat: 'chats', member: 'home', notifications: 'home' };

export function deepLinkPath(path, { initial = false } = {}) {
  if (typeof path !== 'string') return path;
  const inApp = `/${path.replace(/^[a-z][a-z0-9+.-]*:\/\//i, '').replace(/^\//, '')}`;
  if (isAdminPath(inApp)) return inTab(inApp);
  const [, screen, rest] = path.match(/^(?:[a-z][a-z0-9+.-]*:\/\/)?\/?([a-z]+)(\/[^/?#]+(?:[?#].*)?|\/?(?:[?#].*)?)$/i) || [];
  if (!screen) return path;
  const name = screen.toLowerCase();
  const id = /^\/[^/?#]/.test(rest);
  if (name === 'gallery' || name === 'event') return id ? `/events/${name}${rest}` : path;
  const tab = initial && Object.hasOwn(OPENS_IN, name) ? OPENS_IN[name] : null;
  if (!tab || id !== (name !== 'notifications')) return path;
  return `/${tab}/${name}${rest}`;
}

// mcrgents:// with nothing after it: "Open the app" on the website's "Email
// confirmed" page (the website's lib/emailCheck.js appLink).
export const isOpenAppLink = (path) => /^[a-z][a-z0-9+.-]*:\/\/\/?$/i.test(String(path || ''));
