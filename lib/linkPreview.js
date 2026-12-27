// Link previews for chat messages (the card under a message with a link).
//
// The chat server never fetches a member's link itself: it asks the website
// (POST /api/internal/link-preview), and the website fetches the page here,
// keeps the result in LinkPreview for 7 days and serves its picture through
// GET /api/v1/link-preview/<id>/image. So phones and browsers never contact
// the other site, and nothing a member posts makes the N100 fetch anything.
//
// The fetch limits: http and https only, on the default ports, with no
// user:password@; never a local or private address (checked on the link, on
// every redirect and on the picture); at most 3 redirects; 5 seconds; the
// first 512 KB of HTML; pictures up to 5 MB, and never SVG (it can carry
// script). There's no DNS check (Workers can't do one reliably): a public
// name that points at a private address is stopped by the platform (Workers
// fetch only public addresses; Vercel's functions aren't on our network).
//
// Our own pages (a night, a member, everything else) are built from the
// database instead, with only what that page's share card shows.
//
// Pure apart from the store and own-page lookups, which are passed in (tests)
// or loaded from Prisma when first needed (the routes).
import { createHash, timingSafeEqual } from 'node:crypto';
import { CLUB_LINE } from './og.js';
import { londonParts, nightDateLabel } from './tonight.js';

export const KEEP_DAYS = 7;
const KEEP_MS = KEEP_DAYS * 24 * 60 * 60 * 1000;
const TIMEOUT_MS = 5000;
const MAX_REDIRECTS = 3;
const MAX_HTML_BYTES = 512 * 1024;
const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const MAX_URL_LENGTH = 2048;
const TITLE_MAX = 200;
const DESCRIPTION_MAX = 300;
const SITE_NAME_MAX = 100;
const MAX_FIELD = 4096; // characters kept from any one tag value before cleaning

const SITE_NAME = 'Manchester Gents';
const USER_AGENT = 'Mozilla/5.0 (compatible; ManchesterGentsLinkPreview/1.0; +https://manchestergents.com)';
const OWN_HOSTS = new Set(['manchestergents.com', 'www.manchestergents.com', 'dev.manchestergents.com', 'uat.manchestergents.com']);

// ---------- Links ----------

const TRACKING_PARAMS = new Set(['fbclid', 'igshid']);

// The key a preview is kept under: lower-case host, no #fragment, no
// tracking parameters (utm_*, fbclid, igshid). Null if it isn't http(s).
export function normaliseUrl(raw) {
  if (typeof raw !== 'string') return null;
  const text = raw.trim();
  if (!text || text.length > MAX_URL_LENGTH) return null;
  let url;
  try {
    url = new URL(text);
  } catch {
    return null;
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
  url.hash = '';
  // Only touch the query when something goes, so the rest stays as written.
  const drop = [...url.searchParams.keys()].filter((key) => /^utm_/i.test(key) || TRACKING_PARAMS.has(key.toLowerCase()));
  for (const key of new Set(drop)) url.searchParams.delete(key);
  return url.href;
}

// A URL we may fetch, or null: http(s), port 80 or 443 (or none), no
// user:password@, and a host that isn't local or private.
export function safeUrl(raw) {
  let url;
  try {
    url = new URL(raw instanceof URL ? raw.href : String(raw));
  } catch {
    return null;
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
  if (url.username || url.password) return null;
  if (url.port && url.port !== '80' && url.port !== '443') return null;
  if (isBlockedHost(url.hostname)) return null;
  return url;
}

export function isOwnHost(hostname) {
  return OWN_HOSTS.has(String(hostname || '').toLowerCase().replace(/\.+$/, ''));
}

// ---------- The host guard ----------

const BLOCKED_SUFFIXES = ['localhost', 'local', 'internal', 'lan', 'home.arpa', 'localdomain', 'intranet', 'home', 'corp'];

// [first address, prefix length]
const BLOCKED_V4 = [
  ['0.0.0.0', 8], // "this network"
  ['10.0.0.0', 8], // private
  ['100.64.0.0', 10], // CGNAT
  ['127.0.0.0', 8], // loopback
  ['169.254.0.0', 16], // link-local (and cloud metadata)
  ['172.16.0.0', 12], // private
  ['192.0.0.0', 24], // IETF protocol assignments
  ['192.0.2.0', 24], // documentation
  ['192.88.99.0', 24], // 6to4 relay
  ['192.168.0.0', 16], // private
  ['198.18.0.0', 15], // benchmarking
  ['198.51.100.0', 24], // documentation
  ['203.0.113.0', 24], // documentation
  ['224.0.0.0', 4], // multicast
  ['240.0.0.0', 4] // reserved, and 255.255.255.255
].map(([base, bits]) => [dottedToNumber(base), bits]);

function dottedToNumber(text) {
  return text.split('.').reduce((n, part) => n * 256 + Number(part), 0);
}

function v4Blocked(ip) {
  return BLOCKED_V4.some(([base, bits]) => Math.floor(ip / 2 ** (32 - bits)) === Math.floor(base / 2 ** (32 - bits)));
}

// One IPv4 part as URLs read it: 0x.. is hex, a leading 0 is octal.
function v4Part(part) {
  if (/^0x[0-9a-f]*$/i.test(part)) return part.length === 2 ? 0 : parseInt(part.slice(2), 16);
  if (/^0[0-7]+$/.test(part)) return parseInt(part, 8);
  if (/^(0|[1-9][0-9]*)$/.test(part)) return Number(part);
  return NaN;
}

// "3232235777", "0xC0A80001", "0300.0250.0.1", "127.1" and "192.168.1.1" are
// all one address to a browser: the number, or NaN if it isn't a valid one.
function parseV4(host) {
  const parts = host.split('.');
  if (parts.length > 4) return NaN;
  const numbers = parts.map(v4Part);
  if (numbers.some((n) => !Number.isFinite(n))) return NaN;
  const last = numbers.pop();
  if (numbers.some((n) => n > 255)) return NaN;
  if (last >= 256 ** (4 - numbers.length)) return NaN;
  return numbers.reduce((ip, n, i) => ip + n * 256 ** (3 - i), last);
}

// Eight 16-bit groups, or null if it isn't an IPv6 address.
function parseV6(text) {
  let host = text;
  const lastColon = host.lastIndexOf(':');
  const tail = host.slice(lastColon + 1);
  if (tail.includes('.')) {
    if (!/^\d{1,3}(\.\d{1,3}){3}$/.test(tail)) return null;
    const parts = tail.split('.').map(Number);
    if (parts.some((n) => n > 255)) return null;
    const ip = dottedToNumber(tail);
    host = `${host.slice(0, lastColon + 1)}${Math.floor(ip / 65536).toString(16)}:${(ip % 65536).toString(16)}`;
  }
  const halves = host.split('::');
  if (halves.length > 2) return null;
  const groups = (half) => (half ? half.split(':') : []);
  const left = groups(halves[0]);
  const right = halves.length === 2 ? groups(halves[1]) : [];
  if (![...left, ...right].every((g) => /^[0-9a-f]{1,4}$/i.test(g))) return null;
  const missing = 8 - left.length - right.length;
  if (halves.length === 2 ? missing < 1 : missing !== 0) return null;
  return [...left, ...Array(missing).fill('0'), ...right].map((g) => parseInt(g, 16));
}

function v6Blocked(g) {
  const zero = (from, to) => g.slice(from, to).every((n) => n === 0);
  const v4At = (i) => g[i] * 65536 + g[i + 1];
  if (zero(0, 6)) return v4Blocked(v4At(6)); // ::, ::1 and ::a.b.c.d
  if (zero(0, 5) && g[5] === 0xffff) return v4Blocked(v4At(6)); // ::ffff:a.b.c.d
  if (zero(0, 4) && g[4] === 0xffff && g[5] === 0) return v4Blocked(v4At(6)); // ::ffff:0:a.b.c.d
  if (g[0] === 0x64 && g[1] === 0xff9b) return zero(2, 6) ? v4Blocked(v4At(6)) : true; // NAT64
  if (g[0] === 0x2002) return v4Blocked(v4At(1)); // 6to4
  if (g[0] === 0x2001 && g[1] === 0) return true; // Teredo
  if (g[0] === 0x2001 && g[1] === 0xdb8) return true; // documentation
  if (g[0] === 0x100 && zero(1, 4)) return true; // discard
  if ((g[0] & 0xfe00) === 0xfc00) return true; // unique local
  if ((g[0] & 0xffc0) === 0xfe80 || (g[0] & 0xffc0) === 0xfec0) return true; // link-local, site-local
  if ((g[0] & 0xff00) === 0xff00) return true; // multicast
  return false;
}

// True for names and addresses we never fetch: localhost and local names,
// single-label names, and loopback, private, link-local, CGNAT, unique-local,
// multicast and reserved IPv4 and IPv6 addresses, in any spelling.
export function isBlockedHost(hostname) {
  if (typeof hostname !== 'string') return true;
  let host = hostname.trim().toLowerCase();
  if (host.startsWith('[') && host.endsWith(']')) host = host.slice(1, -1);
  host = host.replace(/\.+$/, '');
  if (!host) return true;

  if (host.includes(':')) {
    if (host.includes('%')) return true; // a zone id: always local
    const groups = parseV6(host);
    return !groups || v6Blocked(groups);
  }

  // A browser reads a host whose last part is a number as an IPv4 address.
  const lastPart = host.slice(host.lastIndexOf('.') + 1);
  if (/^(0x[0-9a-f]*|\d+)$/i.test(lastPart)) {
    const ip = parseV4(host);
    return !Number.isFinite(ip) || v4Blocked(ip);
  }

  if (!host.includes('.')) return true;
  return BLOCKED_SUFFIXES.some((suffix) => host === suffix || host.endsWith(`.${suffix}`));
}

// ---------- Reading a page ----------

const NAMED_ENTITIES = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', ndash: '–', mdash: '—', hellip: '…',
  lsquo: '‘', rsquo: '’', sbquo: '‚', ldquo: '“', rdquo: '”', bdquo: '„', laquo: '«', raquo: '»',
  bull: '•', middot: '·', copy: '©', reg: '®', trade: '™', pound: '£', euro: '€', cent: '¢', yen: '¥',
  deg: '°', times: '×', divide: '÷', para: '¶', sect: '§', iexcl: '¡', iquest: '¿', shy: '',
  zwj: '', zwnj: '', lrm: '', rlm: '', thinsp: ' ', ensp: ' ', emsp: ' ',
  agrave: 'à', aacute: 'á', acirc: 'â', atilde: 'ã', auml: 'ä', aring: 'å', aelig: 'æ', ccedil: 'ç',
  egrave: 'è', eacute: 'é', ecirc: 'ê', euml: 'ë', igrave: 'ì', iacute: 'í', icirc: 'î', iuml: 'ï',
  ntilde: 'ñ', ograve: 'ò', oacute: 'ó', ocirc: 'ô', otilde: 'õ', ouml: 'ö', oslash: 'ø', ugrave: 'ù',
  uacute: 'ú', ucirc: 'û', uuml: 'ü', yacute: 'ý', yuml: 'ÿ', szlig: 'ß',
  Agrave: 'À', Aacute: 'Á', Acirc: 'Â', Auml: 'Ä', Aring: 'Å', AElig: 'Æ', Ccedil: 'Ç', Egrave: 'È',
  Eacute: 'É', Ecirc: 'Ê', Iacute: 'Í', Ntilde: 'Ñ', Oacute: 'Ó', Ouml: 'Ö', Oslash: 'Ø', Uacute: 'Ú', Uuml: 'Ü'
};

export function decodeEntities(text) {
  return String(text).replace(/&(#x[0-9a-f]+|#[0-9]+|[a-z][a-z0-9]*);/gi, (match, body) => {
    if (body[0] === '#') {
      const code = body[1] === 'x' || body[1] === 'X' ? parseInt(body.slice(2), 16) : parseInt(body.slice(1), 10);
      if (!Number.isFinite(code) || code <= 0 || code > 0x10ffff || (code >= 0xd800 && code <= 0xdfff)) return '\uFFFD';
      return String.fromCodePoint(code);
    }
    return Object.prototype.hasOwnProperty.call(NAMED_ENTITIES, body) ? NAMED_ENTITIES[body] : match;
  });
}

// Text for a card: entities decoded, tags and control characters out,
// whitespace collapsed. Each regex here is linear, and the text is at most
// MAX_FIELD characters anyway.
function cleanText(value) {
  if (value == null) return '';
  return decodeEntities(String(value).slice(0, MAX_FIELD))
    .replace(/<\/?[a-z][^<>]*>/gi, '')
    .replace(/[\u0000-\u001f\u007f-\u009f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

// At most `max` characters, cut at a word where one is near, with "…".
function clip(text, max) {
  const chars = Array.from(text);
  if (chars.length <= max) return text;
  let cut = chars.slice(0, max - 1).join('');
  const space = cut.lastIndexOf(' ');
  if (space > max * 0.6) cut = cut.slice(0, space);
  return `${cut.replace(/[\s,;:.–—-]+$/, '')}…`;
}

// ---------- A linear scan of the page ----------
//
// No backtracking regexes over the page: a hostile page (thousands of
// unclosed "<meta" or "<script") would make one take a minute of CPU, and
// parsing runs after the fetch's timeout can stop it. Instead one pass with
// indexOf, always moving forward; a construct that never closes (a comment,
// a script, a tag, a quote) ends the scan, as it would in a browser.

const SKIPPED = ['script', 'style', 'template'];
const isSpace = (c) => c === ' ' || c === '\n' || c === '\t' || c === '\r' || c === '\f';

// ASCII lower case, same length (so indexes line up with the original).
const asciiLower = (text) => text.replace(/[A-Z]+/g, (run) => run.toLowerCase());

// Whether `<name` starts at `at` as a whole tag name ("<meta", not "<metadata").
function tagAt(lower, at, name) {
  if (!lower.startsWith(name, at + 1)) return false;
  const next = lower[at + 1 + name.length];
  return next === undefined || next === '>' || next === '/' || isSpace(next);
}

// The index of the ">" that ends the tag starting at `from`, skipping quoted
// attribute values; -1 if it never ends. Each character is looked at once.
function tagEnd(html, from) {
  for (let i = from; i < html.length; i += 1) {
    const c = html[i];
    if (c === '>') return i;
    if (c !== '=') continue;
    let k = i + 1;
    while (k < html.length && isSpace(html[k])) k += 1;
    if (html[k] === '"' || html[k] === "'") {
      const close = html.indexOf(html[k], k + 1);
      if (close < 0) return -1;
      i = close;
    } else {
      i = k - 1;
    }
  }
  return -1;
}

// { name: value } from a tag's inside (`<meta ...>` without the brackets).
function attributes(text) {
  const out = {};
  const n = text.length;
  let i = 0;
  while (i < n) {
    while (i < n && (isSpace(text[i]) || text[i] === '/')) i += 1;
    const nameStart = i;
    while (i < n && !isSpace(text[i]) && text[i] !== '=' && text[i] !== '/' && text[i] !== '>') i += 1;
    const name = text.slice(nameStart, i).toLowerCase();
    while (i < n && isSpace(text[i])) i += 1;
    let value = '';
    if (text[i] === '=') {
      i += 1;
      while (i < n && isSpace(text[i])) i += 1;
      const quote = text[i];
      if (quote === '"' || quote === "'") {
        const close = text.indexOf(quote, i + 1);
        const stop = close < 0 ? n : close;
        value = text.slice(i + 1, stop);
        i = stop + 1;
      } else {
        const valueStart = i;
        while (i < n && !isSpace(text[i]) && text[i] !== '>') i += 1;
        value = text.slice(valueStart, i);
      }
    }
    if (!name) {
      if (i === nameStart) i += 1; // a stray "=": move on
      continue;
    }
    if (!(name in out)) out[name] = value.slice(0, MAX_FIELD);
  }
  return out;
}

// { tags: { 'og:title': '…', description: '…', … }, title } from the whole
// page: the first of each meta tag and the first <title> outside an <svg>.
// Not only the <head>: Next.js streams a page's metadata into the body for
// visitors it doesn't think are bots (us). The head comes first, so its tags
// win.
function scanTags(html) {
  const lower = asciiLower(html);
  const tags = {};
  let title = null;
  let svgDepth = 0;
  let i = 0;
  for (;;) {
    const lt = lower.indexOf('<', i);
    if (lt < 0) break;
    if (lower.startsWith('<!--', lt)) {
      const end = lower.indexOf('-->', lt + 4);
      if (end < 0) break;
      i = end + 3;
      continue;
    }
    const skipped = SKIPPED.find((name) => tagAt(lower, lt, name));
    if (skipped) {
      const close = lower.indexOf(`</${skipped}`, lt + 1);
      if (close < 0) break;
      const end = lower.indexOf('>', close);
      if (end < 0) break;
      i = end + 1;
      continue;
    }
    if (tagAt(lower, lt, 'svg')) svgDepth += 1;
    else if (tagAt(lower, lt, '/svg')) svgDepth = Math.max(0, svgDepth - 1);
    else if (tagAt(lower, lt, 'meta')) {
      const end = tagEnd(html, lt + 5);
      if (end < 0) break;
      const attrs = attributes(html.slice(lt + 5, end));
      const key = (attrs.property || attrs.name || attrs.itemprop || '').trim().toLowerCase();
      if (key && attrs.content != null && !(key in tags)) tags[key] = attrs.content;
      i = end + 1;
      continue;
    } else if (title === null && svgDepth === 0 && tagAt(lower, lt, 'title')) {
      const open = tagEnd(html, lt + 6);
      if (open < 0) break;
      const close = lower.indexOf('</title', open + 1);
      if (close < 0) break;
      title = html.slice(open + 1, Math.min(close, open + 1 + MAX_FIELD));
      i = close + 1;
      continue;
    }
    i = lt + 1;
  }
  return { tags, title };
}

function firstOf(tags, keys) {
  for (const key of keys) {
    const text = cleanText(tags[key]);
    if (text) return text;
  }
  return '';
}

function imageFrom(tags, pageUrl) {
  for (const key of ['og:image', 'og:image:url', 'og:image:secure_url', 'twitter:image', 'twitter:image:src']) {
    const raw = decodeEntities(tags[key] || '').trim();
    if (!raw || raw.length > MAX_URL_LENGTH) continue;
    try {
      const url = safeUrl(new URL(raw, pageUrl));
      if (url) return url.href;
    } catch {
      // Not a URL: try the next tag.
    }
  }
  return null;
}

// { title, description, siteName, imageUrl } from a page's Open Graph tags,
// then its Twitter card tags, then its <title>. Null with no title.
export function parsePreview(html, pageUrl) {
  if (typeof html !== 'string' || !html) return null;
  const { tags, title: titleTag } = scanTags(html);
  const title = firstOf(tags, ['og:title', 'twitter:title']) || cleanText(titleTag);
  if (!title) return null;
  const description = firstOf(tags, ['og:description', 'twitter:description', 'description']);
  let host = '';
  try {
    host = new URL(pageUrl).hostname.replace(/^www\./, '');
  } catch {
    // No page URL: no fallback name.
  }
  const siteName = firstOf(tags, ['og:site_name', 'application-name']) || host;
  return {
    title: clip(title, TITLE_MAX),
    description: description ? clip(description, DESCRIPTION_MAX) : null,
    siteName: siteName ? clip(siteName, SITE_NAME_MAX) : null,
    imageUrl: imageFrom(tags, pageUrl)
  };
}

// ---------- Fetching ----------

const REDIRECTS = new Set([301, 302, 303, 307, 308]);

const mediaType = (header) => String(header || '').split(';')[0].trim().toLowerCase();

function discard(res) {
  try {
    res?.body?.cancel().catch(() => {});
  } catch {
    // Already read or locked: nothing to free.
  }
}

// GET with `redirect: 'manual'`, checking every hop against the guard: the
// final response and its URL, or null (a blocked hop, or a 4th redirect).
async function guardedFetch(start, { fetch, signal, accept }) {
  let current = start;
  for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
    const target = safeUrl(current);
    if (!target) return null;
    const res = await fetch(target.href, {
      method: 'GET',
      redirect: 'manual',
      signal,
      headers: { 'User-Agent': USER_AGENT, Accept: accept, 'Accept-Language': 'en-GB,en;q=0.8' }
    });
    if (!REDIRECTS.has(res.status)) return { res, url: target };
    const location = res.headers.get('location');
    discard(res);
    if (!location) return null;
    try {
      current = new URL(location, target).href;
    } catch {
      return null;
    }
  }
  return null;
}

// The body, up to `max` bytes. With `truncate` it stops at the limit and
// keeps what it has; without, it gives up (null). Either way it stops reading.
async function readBody(res, max, { truncate, signal }) {
  const reader = res.body?.getReader();
  if (!reader) return new Uint8Array(0);
  const aborted = new Promise((_, reject) => {
    if (signal.aborted) reject(signal.reason);
    signal.addEventListener('abort', () => reject(signal.reason), { once: true });
  });
  aborted.catch(() => {});
  const stop = () => reader.cancel().catch(() => {});
  const chunks = [];
  let total = 0;
  try {
    for (;;) {
      const { done, value } = await Promise.race([reader.read(), aborted]);
      if (done) break;
      if (total + value.byteLength > max) {
        stop();
        if (!truncate) return null;
        chunks.push(value.subarray(0, max - total));
        total = max;
        break;
      }
      chunks.push(value);
      total += value.byteLength;
      if (truncate && total >= max) {
        stop();
        break;
      }
    }
  } catch (error) {
    stop();
    throw error;
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return bytes;
}

function decodeHtml(bytes, contentType) {
  const declared = /charset\s*=\s*["']?([\w.:-]+)/i.exec(contentType || '')?.[1];
  const sniffed = declared || /<meta[^>]+charset\s*=\s*["']?([\w.:-]+)/i.exec(new TextDecoder().decode(bytes.subarray(0, 2048)))?.[1];
  try {
    return new TextDecoder(sniffed || 'utf-8').decode(bytes);
  } catch {
    return new TextDecoder().decode(bytes);
  }
}

// An abort signal for the whole fetch (every hop and the body). Not
// AbortSignal.timeout(): its timer doesn't hold the event loop open, so a
// fetch could be left hanging rather than given up.
function deadline(ms) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(new DOMException('Link preview timed out', 'TimeoutError')), ms);
  return { signal: controller.signal, done: () => clearTimeout(timer) };
}

const HTML_TYPES = new Set(['text/html', 'application/xhtml+xml']);

// A page's preview over the network, or null for any failure.
async function fetchPagePreview(url, { fetch, timeoutMs = TIMEOUT_MS, maxBytes = MAX_HTML_BYTES }) {
  const { signal, done } = deadline(timeoutMs);
  try {
    const hit = await guardedFetch(url, { fetch, signal, accept: 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.1' });
    if (!hit) return null;
    const { res, url: finalUrl } = hit;
    const contentType = res.headers.get('content-type');
    if (!res.ok || !HTML_TYPES.has(mediaType(contentType))) {
      discard(res);
      return null;
    }
    const bytes = await readBody(res, maxBytes, { truncate: true, signal });
    return parsePreview(decodeHtml(bytes, contentType), finalUrl.href);
  } catch {
    return null;
  } finally {
    done();
  }
}

const IMAGE_TYPE = /^image\/[a-z0-9][a-z0-9.+-]*$/;

// A preview's picture: { bytes, contentType }, or null (blocked, too big, not
// an image, SVG, or failed).
export async function fetchPreviewImage(url, { fetch = (...args) => globalThis.fetch(...args), timeoutMs = TIMEOUT_MS, maxBytes = MAX_IMAGE_BYTES } = {}) {
  const { signal, done } = deadline(timeoutMs);
  try {
    const hit = await guardedFetch(url, { fetch, signal, accept: 'image/avif,image/webp,image/png,image/jpeg,image/gif,image/*;q=0.8' });
    if (!hit) return null;
    const { res } = hit;
    const contentType = mediaType(res.headers.get('content-type'));
    const declared = Number(res.headers.get('content-length'));
    if (!res.ok || !IMAGE_TYPE.test(contentType) || contentType.includes('svg') || declared > maxBytes) {
      discard(res);
      return null;
    }
    const bytes = await readBody(res, maxBytes, { truncate: false, signal });
    if (!bytes || bytes.byteLength === 0) return null;
    return { bytes, contentType };
  } catch {
    return null;
  } finally {
    done();
  }
}

// ---------- Our own pages ----------

const OWN_NIGHT_SELECT = {
  id: true,
  slug: true,
  title: true,
  startTime: true,
  location: true,
  galleryUrl: true,
  coverImageUrl: true,
  coverFocus: true,
  featuredPhotoIds: true,
  isTest: true,
  published: true
};

// The lookups, from Prisma unless the caller passes its own (tests).
async function ownPageDeps(deps) {
  if (deps.findEvent && deps.findMember && deps.coverFor) return { now: new Date(), ...deps };
  const [{ default: prisma }, { coverForEvent }, { PUBLIC_MEMBER_SELECT, toPublicMember }, { SEEN_BY_MEMBERS }] = await Promise.all([
    import('./prisma.js'),
    import('./covers.js'),
    import('./publicProfile.js'),
    import('./under18.js')
  ]);
  return {
    now: new Date(),
    findEvent: (slug) => prisma.event.findUnique({ where: { slug }, select: OWN_NIGHT_SELECT }),
    // Only public fields (lib/publicProfile.js), as the member's page.
    findMember: async (id) => {
      const user = await prisma.user.findFirst({ where: { id, ...SEEN_BY_MEMBERS }, select: PUBLIC_MEMBER_SELECT });
      return user ? toPublicMember(user) : null;
    },
    // The night's own cover only, as on its share card.
    coverFor: (event) => coverForEvent(event, { prisma, fetchFeatured: true, borrow: false }),
    ...deps
  };
}

function absoluteUrl(value, base) {
  if (!value) return null;
  try {
    const url = new URL(value, base.origin);
    return url.protocol === 'http:' || url.protocol === 'https:' ? url.href : null;
  } catch {
    return null;
  }
}

function pathSegment(text) {
  try {
    return decodeURIComponent(text).trim();
  } catch {
    return '';
  }
}

// The club's own card: the home page's share card.
function siteCard(url) {
  return { kind: 'site', title: SITE_NAME, description: CLUB_LINE, siteName: SITE_NAME, imageUrl: `${url.origin}/opengraph-image` };
}

// A preview of one of our pages, from the database: a night (its name, date
// and cover), a member (their name and photo), or the club's card for the
// home page, the gallery and anything else. Null if the night or member
// isn't there.
export async function ownPagePreview(url, deps = {}) {
  const path = url.pathname.replace(/\/+$/, '') || '/';

  const night = path.match(/^\/events\/([^/]+)(?:\/photos)?$/);
  if (night && night[1] !== 'latest') {
    const slug = pathSegment(night[1]);
    if (!slug || slug.length > 200) return null;
    const { findEvent, coverFor, now } = await ownPageDeps(deps);
    const event = await findEvent(slug);
    if (!event || !event.published) return null;
    // A test night's share card is the club's (app/events/[slug]/opengraph-image.js).
    if (event.isTest) return siteCard(url);
    const cover = await Promise.resolve(coverFor(event)).catch(() => null);
    const otherYear = londonParts(event.startTime)?.year !== londonParts(now)?.year;
    const title = cleanText(event.title);
    return {
      kind: 'night',
      title: title ? clip(title, TITLE_MAX) : SITE_NAME,
      // Its photos say so, or the two cards look the same.
      description: [path.endsWith('/photos') ? 'Photos' : null, nightDateLabel(event, { year: otherYear })].filter(Boolean).join(' · ') || null,
      siteName: SITE_NAME,
      imageUrl: absoluteUrl(cover?.url, url)
    };
  }

  const member = path.match(/^\/members\/([^/]+)$/);
  if (member) {
    const id = pathSegment(member[1]);
    if (!id || id.length > 64) return null;
    const { findMember } = await ownPageDeps(deps);
    const found = await findMember(id);
    if (!found) return null;
    return {
      kind: 'member',
      title: clip(cleanText(found.name) || SITE_NAME, TITLE_MAX),
      description: null,
      siteName: SITE_NAME,
      imageUrl: absoluteUrl(found.avatarUrl, url)
    };
  }

  return siteCard(url);
}

// ---------- Getting a preview ----------

async function prismaStore() {
  const { default: prisma } = await import('./prisma.js');
  return {
    find: (url) => prisma.linkPreview.findUnique({ where: { url } }),
    save: async (url, data) => {
      try {
        return await prisma.linkPreview.upsert({ where: { url }, create: { url, ...data }, update: data });
      } catch (error) {
        // Two messages with the same link at once: the other one saved it.
        if (error?.code === 'P2002') return prisma.linkPreview.findUnique({ where: { url } });
        throw error;
      }
    },
    // Messages that used it keep their text; their linkPreviewId goes null.
    remove: (url) => prisma.linkPreview.deleteMany({ where: { url } }),
    memberCandidates: (fragment) =>
      prisma.linkPreview.findMany({ where: { kind: 'member', url: { contains: fragment } }, select: { id: true, url: true, kind: true } }),
    removeIds: (ids) => prisma.linkPreview.deleteMany({ where: { id: { in: ids } } })
  };
}

// Whether a stored preview's URL is this member's page on one of our hosts,
// in any form getPreview keys it (http or https, a trailing slash, a query).
export function isMemberPreviewUrl(url, memberId) {
  if (!memberId) return false;
  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    return false;
  }
  if (!isOwnHost(parsed.hostname)) return false;
  const match = (parsed.pathname.replace(/\/+$/, '') || '/').match(/^\/members\/([^/]+)$/);
  return Boolean(match) && pathSegment(match[1]) === String(memberId);
}

// A member's account is gone (deleted, or made a placeholder): drop the cards
// for their page now, so older messages stop showing their name and photo
// (and the picture route answers 404). Returns how many went.
export async function forgetMemberPreviews(memberId, { store } = {}) {
  if (!memberId) return 0;
  const db = store || (await prismaStore());
  const candidates = await db.memberCandidates(`/members/${memberId}`);
  const ids = candidates.filter((row) => row.kind === 'member' && isMemberPreviewUrl(row.url, memberId)).map((row) => row.id);
  if (ids.length) await db.removeIds(ids);
  return ids.length;
}

// The LinkPreview row for a link: for other sites the stored one while it's
// under 7 days old, else fetched again and saved; for our own pages built
// from the database each time and saved.
// Null when there's no card; a failure stores nothing, so a page that's
// fixed later gets a card next time someone posts it.
export async function getPreview(
  url,
  { fetch = (...args) => globalThis.fetch(...args), store, ownPage = (target) => ownPagePreview(target), now = new Date(), timeoutMs, maxBytes } = {}
) {
  const key = normaliseUrl(url);
  if (!key) return null;
  const target = safeUrl(key);
  if (!target) return null;

  const db = store || (await prismaStore());
  // Our own pages are rebuilt every time (cheap, and a rename, a new photo, a
  // deleted account or an unpublished night shows at once); the row is still
  // saved so the picture route has its id. Other sites are kept for 7 days.
  const own = isOwnHost(target.hostname);
  if (!own) {
    const stored = await db.find(key);
    if (stored && now.getTime() - new Date(stored.fetchedAt).getTime() < KEEP_MS) return stored;
  }

  let preview;
  if (own) {
    let failed = false;
    preview = await Promise.resolve(ownPage(target)).catch((error) => {
      console.warn('Link preview: own page failed', error?.code || error?.name);
      failed = true;
      return null;
    });
    // The night or member has gone (unpublished, deleted, never there): drop
    // any stored card, so older messages stop showing a deleted member's name
    // and photo, and the picture route answers 404. A failed lookup isn't
    // "gone": that row stays.
    if (!preview && !failed) {
      await db.remove?.(key);
      return null;
    }
  } else {
    const page = await fetchPagePreview(target.href, { fetch, timeoutMs, maxBytes });
    preview = page && { kind: 'web', ...page };
  }
  if (!preview?.title) return null;

  return db.save(key, {
    kind: preview.kind,
    title: preview.title,
    description: preview.description || null,
    siteName: preview.siteName || null,
    imageUrl: preview.imageUrl || null,
    fetchedAt: now
  });
}

// What the chat server gets back (POST /api/internal/link-preview). The
// picture's own URL stays here: clients load
// /api/v1/link-preview/<id>/image?v=<imageVersion>.
export function previewForClient(row) {
  if (!row) return null;
  return {
    id: row.id,
    url: row.url,
    kind: row.kind,
    title: row.title,
    description: row.description ?? null,
    siteName: row.siteName ?? null,
    hasImage: Boolean(row.imageUrl),
    imageVersion: imageVersion(row.imageUrl)
  };
}

// A short, stable hash of a preview's picture URL: clients add it to the
// picture's address (?v=…), so a new picture isn't hidden behind the old
// one's 7-day immutable cache. Null without a picture.
export function imageVersion(imageUrl) {
  if (!imageUrl) return null;
  return createHash('sha256').update(String(imageUrl)).digest('hex').slice(0, 12);
}

// "Authorization: Bearer <secret>", compared in constant time (both sides
// hashed first, so their lengths match). No secret set: nobody gets in.
export function secretMatches(header, secret) {
  if (typeof secret !== 'string' || !secret) return false;
  if (typeof header !== 'string' || !header.startsWith('Bearer ')) return false;
  const given = header.slice('Bearer '.length);
  if (!given) return false;
  const a = createHash('sha256').update(given).digest();
  const b = createHash('sha256').update(secret).digest();
  return timingSafeEqual(a, b);
}
