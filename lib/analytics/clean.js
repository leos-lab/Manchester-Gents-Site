// Tidying what comes in with a visit, before anything is saved.

// Every page with a fixed address (a test compares this with the folders in
// app/). Admin pages aren't counted, nor is /adults-only: that would be a count
// of people who've told us they're under 18.
export const PAGES = [
  '/',
  '/chat',
  '/coming-soon',
  '/dashboard',
  '/delete-account',
  '/events',
  '/events/latest',
  '/forgot-password',
  '/get-the-app',
  '/get-the-app/android',
  '/get-the-app/ios',
  '/guidelines',
  '/guidelines/short',
  '/login',
  '/members',
  '/notifications',
  '/photo-notice',
  '/privacy',
  '/profile',
  '/register',
  '/reset-password',
  '/selected-beta-tester',
  '/support-the-club',
  '/support-the-club/terms',
  '/verify-email'
];
const SLUG = /^[a-z0-9-]{1,80}$/;
// The pages under a night's own address, which is public and kept.
const NIGHT_PAGES = [undefined, 'assets', 'consent', 'photos'];

// The page as it's saved: never a handle, a room or anything after "?". Null
// for what isn't counted at all.
export function pagePattern(pathname) {
  if (typeof pathname !== 'string' || !pathname.startsWith('/')) return null;
  const parts = pathname.split(/[?#]/)[0].split('/').filter(Boolean);
  const [first, second, third] = parts;
  if (first === 'admin' || first === 'adults-only' || first === 'api' || (first === 'events' && third === 'admin')) return null;
  const path = `/${parts.join('/')}`;
  if (PAGES.includes(path)) return path;
  if (parts.length === 2 && first === 'members') return '/members/[handle]';
  if (parts.length === 2 && first === 'chat') return '/chat/[room]';
  if (first === 'events' && parts.length <= 3 && SLUG.test(second) && NIGHT_PAGES.includes(third)) return path;
  return 'other';
}

// At most `most` characters, cut between them (`slice` would halve an emoji), and
// without what the database refuses.
export const cutText = (text, most) => Array.from(text.replaceAll('\0', '').toWellFormed()).slice(0, most).join('');

// A UTM tag. Only plain campaign text: links, paths, tokens and email addresses
// aren't campaigns, and we don't keep them. (\p{M}: the accents and vowel signs
// some languages write separately.)
const TAG = /^[\p{L}\p{M}\p{N} ._+-]+$/u;
export function cleanTag(value) {
  if (typeof value !== 'string') return null;
  const tag = value.trim().toLowerCase();
  // The whole value is checked before it's cut short.
  return TAG.test(tag) ? cutText(tag, 60).trim() : null;
}

// "www.", "l." and the like are the same site.
const siteName = (host) => host.toLowerCase().replace(/^(?:www|lm|l|m)\.(?=.+\.)/, '');

// Only the referring site's name, and nothing when it's our own.
export function referrerSite(url, ownHost) {
  let from;
  try {
    from = new URL(url);
  } catch {
    return null;
  }
  if (!['http:', 'https:', 'android-app:'].includes(from.protocol)) return null;
  const site = siteName(from.hostname);
  if (!/^[a-z0-9._-]{1,100}$/.test(site)) return null;
  return site === siteName(String(ownHost || '').split(':')[0]) ? null : site;
}

export function deviceFrom(userAgent) {
  const ua = String(userAgent || '');
  // An Android without "Mobile" is a tablet.
  if (/iPad|Tablet|Silk\/|PlayBook/i.test(ua) || (/Android/.test(ua) && !/Mobi/.test(ua))) return 'tablet';
  return /iPhone|iPod|Android|Mobi/.test(ua) ? 'phone' : 'computer';
}

// Crawlers, link previews, uptime checks, headless browsers and scripts. Not
// the browsers inside Instagram and Facebook: those are people. ("CUBOT" is a
// make of phone.)
const BOTS = new RegExp(
  [
    '(?<!cu)bot', 'crawl', 'spider', 'slurp', 'mediapartners', 'apis-google', 'googleother', 'google-inspectiontool', 'google-read-aloud',
    'chatgpt-user', 'claude-user', 'perplexity-user',
    'preview', 'facebookexternalhit', 'facebookcatalog', 'meta-external', '^whatsapp/', 'embedly', 'iframely', 'vkshare',
    'uptime', 'monitor', 'pingdom', 'statuscake',
    'headless', 'phantomjs', 'puppeteer', 'playwright', 'selenium', 'lighthouse', 'pagespeed',
    'curl/', 'wget', 'httpie', 'python', 'aiohttp', 'httpx', 'scrapy', 'go-http-client', 'okhttp', 'java/', 'libwww',
    // Anchored: a phone model can be "PHP110".
    '^php', 'php/', '^ruby',
    'axios', 'node-fetch', 'undici', '^node$', 'postman'
  ].join('|'),
  'i'
);
// A browser always says what it is, so saying nothing is a bot.
export const isBot = (userAgent) => !userAgent || BOTS.test(userAgent);

const UK_DAY = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/London', year: 'numeric', month: '2-digit', day: '2-digit' });
// 'YYYY-MM-DD' in the UK, in summer time too.
export const ukDay = (now = new Date()) => UK_DAY.format(now);
// The same day as a `@db.Date` column takes it.
export const dayDate = (day) => new Date(`${day}T00:00:00Z`);
