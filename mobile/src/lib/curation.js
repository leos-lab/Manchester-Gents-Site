// Featured photos for a night: the gallery photos members see first (home
// page mosaic and the event page), in the order they were featured. Plain
// functions so test/curation.test.mjs can run them in Node.

export const MAX_FEATURED = 30; // the website's limit

export function toggleFeatured(ids = [], photoId) {
  if (ids.includes(photoId)) return ids.filter((id) => id !== photoId);
  if (ids.length >= MAX_FEATURED) return ids;
  return [...ids, photoId];
}

// The loaded photos that are featured, in featured order.
export function featuredPhotos(photos = [], ids = []) {
  const byId = new Map(photos.map((p) => [p.id, p]));
  return ids.map((id) => byId.get(id)).filter(Boolean);
}

// "★ 2": a featured photo's place in the order (1-based), or 0.
export function featuredRank(ids = [], photoId) {
  return ids.indexOf(photoId) + 1;
}

// Share card text: what's saved, or null for "use the default".
export function shareCardPayload(form) {
  const clean = (v) => (typeof v === 'string' && v.trim() ? v.trim() : null);
  return {
    photosOgTitle: clean(form.photosOgTitle),
    photosOgSubtitle: clean(form.photosOgSubtitle),
    photosOgDetail: clean(form.photosOgDetail)
  };
}

// The website's limits (app/api/events/[eventId]/og/route.js).
export const SHARE_CARD_LIMITS = { photosOgTitle: 90, photosOgSubtitle: 160, photosOgDetail: 120 };
