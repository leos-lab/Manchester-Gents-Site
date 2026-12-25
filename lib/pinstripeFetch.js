import { withoutLocked } from './heldPhotos';

// Gallery listings from Pinstripe (on the N100), kept for a few minutes.
// On Cloudflare Workers the Next data cache does nothing (no incremental
// cache is configured), so replies go in the colo's Cache API instead: every
// app screen and page view in that location shares them, and the N100 (and
// its per-IP limit at the proxy) sees one request per gallery per 5 minutes.
// A photo locked since then is left out of what's returned (lib/heldPhotos.js).
// Only successful replies are kept, by address: `pass` (lib/galleryPass.js) is
// sent but isn't part of the key. Returns the parsed JSON, or null.
const colocache = () => (typeof caches !== 'undefined' && caches.default ? caches.default : null);

export async function cachedGalleryJson(url, { pass = null, ttlSeconds = 300, timeoutMs = 2500 } = {}) {
  const cache = colocache();
  const key = cache ? new Request(url) : null;
  try {
    if (cache) {
      const hit = await cache.match(key);
      if (hit) return await leaveOutLocked(await hit.json());
    }
    const res = await fetch(url, {
      headers: pass ? { Authorization: `Bearer ${pass}` } : undefined,
      next: { revalidate: ttlSeconds },
      signal: AbortSignal.timeout(timeoutMs)
    });
    const json = await res.json().catch(() => null);
    if (!res.ok || !json?.success) return null;
    if (cache) {
      const put = cache.put(
        key,
        new Response(JSON.stringify(json), { headers: { 'Content-Type': 'application/json', 'Cache-Control': `max-age=${ttlSeconds}` } })
      );
      await put.catch(() => {});
    }
    return await leaveOutLocked(json);
  } catch {
    return null;
  }
}

async function leaveOutLocked(json) {
  const photos = json.data?.photos;
  if (!Array.isArray(photos)) return json;
  const left = await withoutLocked(photos);
  const gone = photos.length - left.length;
  if (!gone) return json;
  const total = Number(json.data.total);
  return { ...json, data: { ...json.data, photos: left, ...(Number.isFinite(total) ? { total: Math.max(0, total - gone) } : {}) } };
}
