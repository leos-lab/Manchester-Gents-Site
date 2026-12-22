// A night's cover (server-side). In order:
//   1. the night's own cover (Event.coverImageUrl, cropped around coverFocus)
//   2. its first featured photo (Event.featuredPhotoIds), only when the caller
//      already has the gallery photos or asks for them (a Pinstripe request)
//   3. for a night still to come: the cover of the last earlier night at the
//      same venue (a night that has happened keeps its own look, so two past
//      nights never share a cover)
//   4. for a night still to come: the club's own cover (the photo admins
//      chose for the home page, GlobalSetting "homeContent".heroPhoto)
//   5. null: the Cover component draws the night-time placeholder.
// Test nights (Event.isTest) never lend their cover to another night.
// mobile/src/lib/cover.js follows the same rules.
// Every page (and the app API) resolves a night's cover through here, so the
// same night has the same cover everywhere. `credit` is the line the cover
// shows in its top corner ("Cover: December Social at The Lodge").
//
// coverFocus JSON: { x, y } percentages for wide crops, plus an optional
// mobile: { x, y } for tall (phone) crops. No migration needed.
//
// Result: { url, srcSet?, focus: { x, y }, mobileFocus: { x, y } | null, credit | null,
//           source: 'own' | 'featured' | 'venue' | 'club', from: { id, slug, title, startTime } | null }
import { venueShortName } from './tonight.js';
import { cdnPhoto, cdnPhotoUrl } from './photoUrls.js';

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

const titleOf = (event) => String(event?.title || '').trim() || null;

function ownCover(event) {
  if (!event?.coverImageUrl) return null;
  const title = titleOf(event);
  return { url: cdnPhotoUrl(event.coverImageUrl), ...parseCoverFocus(event.coverFocus), credit: title ? `Cover: ${title}` : null, source: 'own', from: null };
}

function featuredCover(event, photos) {
  const ids = event?.featuredPhotoIds || [];
  if (!ids.length || !photos?.length) return null;
  const byId = new Map(photos.map((p) => [String(p.id), p]));
  for (const id of ids) {
    const photo = byId.get(String(id));
    if (photo?.src) {
      const title = titleOf(event);
      return {
        url: photo.src,
        srcSet: photo.srcSet || null,
        focus: CENTRE,
        mobileFocus: null,
        credit: title ? `Cover: ${title}, from the night’s photos` : null,
        source: 'featured',
        from: null
      };
    }
  }
  return null;
}

// The last night before `event` at the same venue with a cover, from a list
// of candidates (published events with coverImageUrl set). Test nights don't count.
function venueCover(event, candidates) {
  const venue = normaliseLocation(event?.location);
  const start = time(event?.startTime);
  if (!venue || Number.isNaN(start)) return null;
  const earlier = candidates
    .filter((c) => c.id !== event.id && !c.isTest && c.coverImageUrl && time(c.startTime) < start && normaliseLocation(c.location) === venue)
    .sort((a, b) => time(b.startTime) - time(a.startTime))[0];
  if (!earlier) return null;
  const short = venueShortName(earlier.location);
  return {
    url: cdnPhotoUrl(earlier.coverImageUrl),
    ...parseCoverFocus(earlier.coverFocus),
    credit: `Cover: ${earlier.title}${short ? ` at ${short}` : ''}`,
    source: 'venue',
    from: { id: earlier.id, slug: earlier.slug, title: earlier.title, startTime: earlier.startTime }
  };
}

// Step 4: the club's own cover, from the home page settings, as a cover.
export function clubCoverFrom(homeContent) {
  const photo = cdnPhoto(homeContent?.heroPhoto);
  if (!photo?.src) return null;
  const caption = String(homeContent.heroCaption || '').trim();
  return {
    url: photo.src,
    srcSet: photo.srcSet || null,
    focus: point(photo.focus) || CENTRE,
    mobileFocus: null,
    credit: caption ? `Cover: ${caption.replace(/^cover:\s*/i, '')}` : 'Cover: from a recent night',
    source: 'club',
    from: null
  };
}

const isUpcoming = (event, now) => time(event?.startTime) >= now.getTime();

// Loads the club cover (one small query). Null when the client can't (a test
// stand-in) or there isn't one.
async function loadClubCover(client) {
  if (!client?.globalSetting?.findUnique) return null;
  try {
    const row = await client.globalSetting.findUnique({ where: { key: 'homeContent' } });
    return clubCoverFrom(row?.value ? JSON.parse(row.value) : null);
  } catch (error) {
    console.error('Failed to load the club cover', error);
    return null;
  }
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
//   borrow         false to stop after the night's own (steps 1 and 2): the
//                  share card never shows another night's photo
//   fetchFeatured  true to load them here (one Pinstripe request, cached 5 min)
// Costs one database query at most (only when steps 1 and 2 find nothing for
// a night still to come).
export async function coverForEvent(event, { prisma, photos, fetchFeatured = false, borrow = true, now = new Date() } = {}) {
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

  // A night that has happened: its own cover or featured photo, else the placeholder.
  if (!borrow || !isUpcoming(event, now)) return null;
  const short = venueShortName(event.location);
  const client = await db(prisma).catch(() => null);
  const club = () => loadClubCover(client);
  if (!short) return club();
  try {
    const candidates = await client.event.findMany({
      where: {
        published: true,
        isTest: false,
        id: event.id ? { not: event.id } : undefined,
        startTime: { lt: new Date(event.startTime) },
        coverImageUrl: { not: null },
        location: { startsWith: short, mode: 'insensitive' }
      },
      orderBy: { startTime: 'desc' },
      take: 12,
      select: CANDIDATE_SELECT
    });
    return venueCover(event, candidates) || (await club());
  } catch (error) {
    console.error('Failed to look up an earlier cover for the venue', error);
    return null;
  }
}

// Covers for many nights at once (a shelf, a list of strips): one query for
// every published real night with a cover, then steps 1 to 3 in memory. Featured
// photos only come from `photosByEvent` ({ [eventId]: photos }), if given.
// Returns a Map of event id -> cover (or null).
export async function coversForEvents(events, { prisma, photosByEvent, now = new Date() } = {}) {
  const result = new Map();
  const list = (events || []).filter(Boolean);
  if (!list.length) return result;
  let candidates = [];
  // Only nights still to come borrow a cover (steps 3 and 4).
  const borrowing = list.filter((e) => !e.coverImageUrl && isUpcoming(e, now));
  const needsVenue = borrowing.some((e) => venueShortName(e.location));
  const client = borrowing.length ? await db(prisma).catch(() => null) : null;
  if (needsVenue && client) {
    try {
      candidates = await client.event.findMany({
        where: { published: true, isTest: false, coverImageUrl: { not: null }, location: { not: null } },
        orderBy: { startTime: 'desc' },
        select: CANDIDATE_SELECT
      });
    } catch (error) {
      console.error('Failed to load covers for the venue fallback', error);
    }
  }
  for (const event of list) {
    const venue = isUpcoming(event, now) ? venueCover(event, candidates) : null;
    result.set(event.id, ownCover(event) || featuredCover(event, photosByEvent?.[event.id]) || venue || null);
  }
  // Step 4, for nights still to come with nothing else.
  const bare = list.filter((e) => !result.get(e.id) && isUpcoming(e, now));
  if (bare.length) {
    const club = await loadClubCover(client);
    if (club) for (const event of bare) result.set(event.id, club);
  }
  return result;
}
