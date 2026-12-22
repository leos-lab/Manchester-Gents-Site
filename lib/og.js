import fs from 'fs';
import path from 'path';

// The club in one line: the share cards, the page description and the web app
// manifest. Style and a good night out, not tailoring.
export const CLUB_LINE = 'A quarterly suited social in Manchester: good drinks, good company and a bit of style.';

const DEFAULT_PRIMARY_URL = 'https://manchestergents.com';
const LOCAL_FALLBACK_URL = 'http://localhost:3000';

function parseAppUrlList(raw) {
  const entries = (raw || '')
    .split(',')
    .map((url) => url.trim())
    .filter(Boolean);
  if (entries.length === 0) return [LOCAL_FALLBACK_URL];

  const validOrigins = [];
  for (const entry of entries) {
    try {
      validOrigins.push(new URL(entry).origin);
    } catch (err) {
      console.warn(`Ignoring invalid NEXT_PUBLIC_APP_URL entry: ${entry}`, err);
    }
  }
  return validOrigins.length ? validOrigins : [LOCAL_FALLBACK_URL];
}

function pickPrimaryAppUrl(urls) {
  const preferred = urls.find((url) => {
    try {
      const host = new URL(url).hostname.replace(/^www\./, '');
      return host === 'manchestergents.com';
    } catch {
      return false;
    }
  });
  const candidate = preferred || urls[0] || DEFAULT_PRIMARY_URL;
  try {
    return new URL(candidate).origin;
  } catch {
    return DEFAULT_PRIMARY_URL;
  }
}

const appUrlList = parseAppUrlList(process.env.NEXT_PUBLIC_APP_URL);
const validAppUrl = pickPrimaryAppUrl(appUrlList);

const PUBLIC_LOGO_URL = `${validAppUrl}/images/Horizontal%20Logo.svg`;
const LOGO_PATH = path.join(process.cwd(), 'public/images/Horizontal Logo.svg');
let cachedLogoDataUrl;

export function getOgLogoDataUrl() {
  if (cachedLogoDataUrl) return cachedLogoDataUrl;

  try {
    const logo = fs.readFileSync(LOGO_PATH);
    cachedLogoDataUrl = `data:image/svg+xml;base64,${logo.toString('base64')}`;
    return cachedLogoDataUrl;
  } catch (err) {
    console.warn('OG logo embed failed, falling back to public logo URL.', err);
  }

  return PUBLIC_LOGO_URL;
}

// The same logo in another colour (it's all one gold), for a share card whose
// background gold doesn't show on.
export async function getOgLogoInColour(colour) {
  const src = getOgLogoDataUrl();
  try {
    const svg = src.startsWith('data:') ? Buffer.from(src.split(',')[1], 'base64').toString('utf8') : await (await fetch(src)).text();
    return `data:image/svg+xml;base64,${Buffer.from(svg.replace(/#FFD460/gi, colour)).toString('base64')}`;
  } catch (err) {
    console.warn('OG logo could not be recoloured.', err);
    return src;
  }
}

// By the file's first bytes, not its Content-Type (which can be wrong).
export function isPngOrJpeg(buffer) {
  const b = new Uint8Array(buffer || new ArrayBuffer(0), 0, Math.min(8, buffer?.byteLength || 0));
  const png = b.length >= 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47;
  const jpeg = b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff;
  return png || jpeg;
}

export async function fetchOgImageArrayBuffer(imageUrl) {
  if (!imageUrl) return null;

  let url;
  try {
    url = new URL(imageUrl);
  } catch (err) {
    console.warn('Ignoring invalid OG image URL.', err);
    return null;
  }

  if (!['http:', 'https:'].includes(url.protocol)) {
    return null;
  }

  // Satori (ImageResponse) only decodes PNG and JPEG; a WebP fails while the
  // card is drawn, after any try/catch here (a 500). Pinstripe serves its
  // sized variants (thumb, medium, display) as WebP whatever `f` asks for
  // (checked 2 December 2026); only the original upload keeps its own format,
  // usually JPEG. So: try the URL as given, then the original.
  for (const candidate of ogImageCandidates(url)) {
    const buffer = await fetchImage(candidate);
    if (buffer) return buffer;
  }
  console.warn('OG cover has no PNG or JPEG version; leaving it out.', { url: url.origin });
  return null;
}

const MAX_OG_IMAGE_BYTES = 6 * 1024 * 1024;

// The URLs to try for a share-card cover, best first.
export function ogImageCandidates(url) {
  const list = [url.toString()];
  if (/\/api\/photos\/[^/]+\/file$/.test(url.pathname)) {
    const original = new URL(url.toString());
    original.searchParams.delete('f');
    original.searchParams.set('v', 'original');
    if (original.toString() !== list[0]) list.push(original.toString());
  }
  // The same photo on the CDN (lib/photoUrls.js).
  if (/^\/photos\/[^/]+\/(thumb|medium|display)\.webp$/.test(url.pathname)) {
    list.push(new URL('original', url).toString());
  }
  return list;
}

async function fetchImage(href) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 6000);
  try {
    const res = await fetch(href, {
      cache: 'no-store',
      headers: { Accept: 'image/jpeg, image/png' },
      signal: controller.signal
    });
    if (!res.ok) {
      console.warn('OG image fetch failed:', { status: res.status, url: new URL(href).origin });
      return null;
    }
    if (Number(res.headers.get('content-length')) > MAX_OG_IMAGE_BYTES) return null;
    const buffer = await res.arrayBuffer();
    if (buffer.byteLength > MAX_OG_IMAGE_BYTES || !isPngOrJpeg(buffer)) return null;
    return buffer;
  } catch (err) {
    console.warn('OG image buffer fetch failed:', err?.name || err);
    return null;
  } finally {
    clearTimeout(timeout);
  }
}

// The club's type for share cards (ImageResponse `fonts`): Thelorin for the
// night's name, the 2027 poster's serif for the line under it, Inter for
// everything else, as on the site. Read from public/fonts, or fetched from the
// site when the file system isn't there (Workers). WOFF or OTF only (Satori
// can't read WOFF2): PlayfairDisplay-Medium.woff is
// app/coming-soon/fonts/PlayfairDisplay-latin.woff2 at weight 500, with its
// lining figures as the ordinary ones (Satori has no font-variant-numeric).
const OG_FONT_FILES = [
  { name: 'Thelorin', file: 'Thelorin.otf', weight: 400 },
  { name: 'Playfair Display', file: 'PlayfairDisplay-Medium.woff', weight: 500 },
  { name: 'Inter', file: 'Inter-Regular.woff', weight: 400 },
  { name: 'Inter', file: 'Inter-SemiBold.woff', weight: 600 }
];
let cachedFonts;

async function readFontFile(file) {
  try {
    const data = fs.readFileSync(path.join(process.cwd(), 'public/fonts', file));
    return data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength);
  } catch {
    // Workers: no files on disk; the same file is a static asset.
  }
  try {
    const res = await fetch(`${validAppUrl}/fonts/${file}`);
    return res.ok ? await res.arrayBuffer() : null;
  } catch (err) {
    console.warn('OG font fetch failed:', file, err);
    return null;
  }
}

export async function getOgFonts() {
  if (cachedFonts) return cachedFonts;
  const loaded = await Promise.all(
    OG_FONT_FILES.map(async (font) => {
      const data = await readFontFile(font.file);
      return data ? { name: font.name, data, weight: font.weight, style: 'normal' } : null;
    })
  );
  const fonts = loaded.filter(Boolean);
  if (fonts.length === OG_FONT_FILES.length) cachedFonts = fonts;
  return fonts;
}
