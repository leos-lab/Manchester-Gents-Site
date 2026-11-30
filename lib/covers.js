// A night's cover (server-side). In order:
//   1. the night's own cover (Event.coverImageUrl, cropped around coverFocus)
//   2. its first featured photo (Event.featuredPhotoIds), only when the caller
//      already has the gallery photos or asks for them (a Pinstripe request)
//   3. the cover of the last earlier night at the same venue
//   4. null: the Cover component draws the night-time placeholder.
//
// coverFocus JSON: { x, y } percentages for wide crops, plus an optional
// mobile: { x, y } for tall (phone) crops. No migration needed.
//
// Result: { url, srcSet?, focus: { x, y }, mobileFocus: { x, y } | null, credit | null,
//           source: 'own' | 'featured' | 'venue', from: { id, slug, title, startTime } | null }
import { venueShortName } from './tonight.js';

const CENTRE = { x: 50, y: 50 };

function point(value) {
  if (!value || typeof value !== 'object') return null;
  const x = Number(value.x);
  const y = Number(value.y);
  if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
  const clamp = (n) => Math.min(100, Math.max(0, n));
  return { x: clamp(x), y: clamp(y) };
}

// { focus, mobileFocus } from an Event.coverFocus value.
export function parseCoverFocus(coverFocus) {
  let value = coverFocus;
  if (typeof value === 'string') {
    try {
      value = JSON.parse(value);
    } catch {
      value = null;
    }
  }
  return { focus: point(value) || CENTRE, mobileFocus: point(value?.mobile) };
}

// Venue names compared loosely: "The Lodge,  Spinningfields" = "the lodge, spinningfields".
export function normaliseLocation(location) {
  if (!location || typeof location !== 'string') return '';
  return location
    .toLowerCase()
    .replace(/[’‘]/g, "'")
    .replace(/\s*,\s*/g, ', ')
    .replace(/\s+/g, ' ')
    .replace(/[.,\s]+$/, '')
    .trim();
}

const time = (value) => (value ? new Date(value).getTime() : NaN);

function ownCover(event) {
  if (!event?.coverImageUrl) return null;
  return { url: event.coverImageUrl, ...parseCoverFocus(event.coverFocus), credit: null, source: 'own', from: null };
}

function featuredCover(event, photos) {
  const ids = event?.featuredPhotoIds || [];
  if (!ids.length || !photos?.length) return null;
  const byId = new Map(photos.map((p) => [String(p.id), p]));
  for (const id of ids) {
    const photo = byId.get(String(id));
    if (photo?.src) return { url: photo.src, srcSet: photo.srcSet || null, focus: CENTRE, mobileFocus: null, credit: null, source: 'featured', from: null };
  }
  return null;
}

// The last night before `event` at the same venue with a cover, from a list
// of candidates (published events with coverImageUrl set).
function venueCover(event, candidates) {
  const venue = normaliseLocation(event?.location);
  const start = time(event?.startTime);
  if (!venue || Number.isNaN(start)) return null;
  const earlier = candidates
    .filter((c) => c.id !== event.id && c.coverImageUrl && time(c.startTime) < start && normaliseLocation(c.location) === venue)
    .sort((a, b) => time(b.startTime) - time(a.startTime))[0];
  if (!earlier) return null;
  const short = venueShortName(earlier.location);
  return {
    url: earlier.coverImageUrl,
    ...parseCoverFocus(earlier.coverFocus),
    credit: `Cover: ${earlier.title}${short ? ` at ${short}` : ''}`,
    source: 'venue',
    from: { id: earlier.id, slug: earlier.slug, title: earlier.title, startTime: earlier.startTime }
  };
}

const CANDIDATE_SELECT = { id: true, slug: true, title: true, location: true, startTime: true, coverImageUrl: true, coverFocus: true };

async function db(prisma) {
  if (prisma) return prisma;
  return (await import('./prisma.js')).default;
}

// One night's cover. `event` needs id, location, startTime, coverImageUrl,
// coverFocus and featuredPhotoIds (and galleryUrl/slug if fetchFeatured).
// Options:
//   prisma         the client (defaults to lib/prisma)
//   photos         gallery photos the page already loaded ({ id, src }, e.g.
//                  from getGalleryHighlights): used for the featured step
//   fetchFeatured  true to load them here (one Pinstripe request, cached 5 min)
// Costs one database query at most (only when steps 1 and 2 find nothing).
export async function coverForEvent(event, { prisma, photos, fetchFeatured = false } = {}) {
  if (!event) return null;
  const own = ownCover(event);
  if (own) return own;

  if (event.featuredPhotoIds?.length) {
    let gallery = photos || null;
    if (!gallery && fetchFeatured) {
      const { getGalleryHighlights } = await import('./galleryHighlights.js');
      gallery = await getGalleryHighlights(event, 1).catch(() => []);
    }
    const featured = featuredCover(event, gallery);
    if (featured) return featured;
  }

  const short = venueShortName(event.location);
  if (!short || !event.startTime) return null;
  try {
    const client = await db(prisma);
    const candidates = await client.event.findMany({
      where: {
        published: true,
        id: event.id ? { not: event.id } : undefined,
        startTime: { lt: new Date(event.startTime) },
        coverImageUrl: { not: null },
        location: { startsWith: short, mode: 'insensitive' }
      },
      orderBy: { startTime: 'desc' },
      take: 12,
      select: CANDIDATE_SELECT
    });
    return venueCover(event, candidates);
  } catch (error) {
    console.error('Failed to look up an earlier cover for the venue', error);
    return null;
  }
}

// Covers for many nights at once (a shelf, a list of strips): one query for
// every published night with a cover, then steps 1 to 3 in memory. Featured
// photos only come from `photosByEvent` ({ [eventId]: photos }), if given.
// Returns a Map of event id -> cover (or null).
export async function coversForEvents(events, { prisma, photosByEvent } = {}) {
  const result = new Map();
  const list = (events || []).filter(Boolean);
  if (!list.length) return result;
  let candidates = [];
  const needsVenue = list.some((e) => !e.coverImageUrl && venueShortName(e.location));
  if (needsVenue) {
    try {
      const client = await db(prisma);
      candidates = await client.event.findMany({
        where: { published: true, coverImageUrl: { not: null }, location: { not: null } },
        orderBy: { startTime: 'desc' },
        select: CANDIDATE_SELECT
      });
    } catch (error) {
      console.error('Failed to load covers for the venue fallback', error);
    }
  }
  for (const event of list) {
    result.set(
      event.id,
      ownCover(event) || featuredCover(event, photosByEvent?.[event.id]) || venueCover(event, candidates) || null
    );
  }
  return result;
}
