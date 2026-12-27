// The addresses of gallery photos on the photo service (Pinstripe-API):
//   direct  https://api.pinstripehq.com/api/photos/<id>/file?v=medium&f=webp
//   CDN     https://cdn.pinstripehq.com/photos/<id>/medium.webp
// Photo lists already come with CDN addresses. Covers and home page photos are
// saved as the address they had when they were chosen, so older ones are direct:
// cdnPhotoUrl moves those to the CDN when they're read. Safe on the client.
import { avatarIdOf } from './memberPhotoRef.js';

const DIRECT = /^\/api\/photos\/([A-Za-z0-9_-]+)\/file$/;
const ON_CDN = /^\/photos\/([A-Za-z0-9_-]+)\/(?:thumb|medium|display)\.webp$/;
const SIZES = ['thumb', 'medium', 'display'];

function parse(url) {
  try {
    return new URL(url);
  } catch {
    return null;
  }
}

// The photo's id, from either kind of address; null for anything else.
export function photoIdOf(url) {
  const path = url ? parse(url)?.pathname : null;
  return path?.match(DIRECT)?.[1] || path?.match(ON_CDN)?.[1] || null;
}

// A gallery photo, a profile photo or a chat's picture, by its address.
export const isOurPhoto = (url) => Boolean(photoIdOf(url) || avatarIdOf(url));

// The same photo, whatever its size or address.
export function samePhoto(a, b) {
  if (!a || !b) return false;
  const id = photoIdOf(a);
  return a === b || (id !== null && id === photoIdOf(b));
}

// A direct address on the CDN instead, at the same size (an original becomes
// the 2048px one: it's for showing, not downloading). Anything else, or with no
// CDN set, comes back as it was.
export function cdnPhotoUrl(
  url,
  { cdn = process.env.NEXT_PUBLIC_PINSTRIPE_CDN_URL, api = process.env.NEXT_PUBLIC_PINSTRIPE_API_URL } = {}
) {
  const parsed = url && cdn ? parse(url) : null;
  const id = parsed?.pathname.match(DIRECT)?.[1];
  if (!id || parsed.origin !== parse(api)?.origin) return url;
  const asked = parsed.searchParams.get('v');
  return `${cdn.replace(/\/+$/, '')}/photos/${id}/${SIZES.includes(asked) ? asked : 'display'}.webp`;
}

// The small version of the same photo, from either kind of address.
export function thumbPhotoUrl(url) {
  const parsed = url ? parse(url) : null;
  if (parsed && DIRECT.test(parsed.pathname)) parsed.searchParams.set('v', 'thumb');
  else if (parsed && ON_CDN.test(parsed.pathname)) parsed.pathname = parsed.pathname.replace(/[^/]+$/, 'thumb.webp');
  else return url;
  return parsed.toString();
}

// cdnPhotoUrl for a saved photo ({ src, srcSet, … }).
export function cdnPhoto(photo, options) {
  if (!photo?.src) return photo;
  const srcSet = photo.srcSet
    ?.split(/,\s+/)
    .map((part) => {
      const [url, ...size] = part.trim().split(/\s+/);
      return [cdnPhotoUrl(url, options), ...size].join(' ');
    })
    .join(', ');
  return { ...photo, src: cdnPhotoUrl(photo.src, options), ...(srcSet && { srcSet }) };
}
