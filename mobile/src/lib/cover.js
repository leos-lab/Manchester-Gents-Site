// A night's cover, worked out the way the website's lib/covers.js does it, so
// a night shows the same cover in the app as on the website. In order:
//   1. the night's own cover (coverImageUrl, cropped around coverFocus)
//   2. its first featured photo, when the caller has the gallery photos
//   3. for a night still to come: the cover of the last earlier night at the
//      same venue (from the nights the app has loaded). A night that has
//      happened keeps its own look, so two past nights never share a cover.
//   4. for a night still to come: the club's own cover (the website's home
//      page photo, from /api/v1/content `hero`)
//   5. null: CoverImage draws the night-time placeholder.
// Test nights (isTest) never lend their cover to another night.
// `credit` is the line a cover shows in its corner ("Cover: December Social at The Lodge").
// A cover the API sends with a night (`event.cover`, e.g. /me/chat-nights)
// wins over all of these. Pure functions: test/cover.test.mjs runs them
// against lib/covers.js.
//
// Result: { url, srcSet?, focus: { x, y }, mobileFocus: { x, y } | null, credit | null,
//           source: 'own' | 'featured' | 'venue' | 'club', from: { id, slug, title, startTime } | null }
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

const titleOf = (event) => String(event?.title || '').trim() || null;

function ownCover(event) {
  if (!event?.coverImageUrl) return null;
  const title = titleOf(event);
  return { url: event.coverImageUrl, ...parseCoverFocus(event.coverFocus), credit: title ? `Cover: ${title}` : null, source: 'own', from: null };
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

function venueCover(event, candidates) {
  const venue = normaliseLocation(event?.location);
  const start = time(event?.startTime);
  if (!venue || Number.isNaN(start)) return null;
  const earlier = (candidates || [])
    .filter((c) => c && c.id !== event.id && !c.isTest && c.coverImageUrl && time(c.startTime) < start && normaliseLocation(c.location) === venue)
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

// Step 4, from the website's home page settings ({ heroPhoto, heroCaption }).
export function clubCoverFrom(homeContent) {
  const photo = homeContent?.heroPhoto;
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

// The same, from /api/v1/content's `hero` ({ src, focus, caption }).
export function clubCoverFromHero(hero) {
  return hero?.src ? clubCoverFrom({ heroPhoto: { src: hero.src, focus: hero.focus }, heroCaption: hero.caption }) : null;
}

const isUpcoming = (event, now) => time(event?.startTime) >= now.getTime();

// One night's cover.
//   candidates  other nights the app has (only ones with a cover count)
//   photos      its gallery photos, if loaded
//   club        clubCoverFromHero(content.hero), for nights still to come
export function coverFor(event, { candidates = [], photos, club = null, now = new Date() } = {}) {
  if (!event) return null;
  const own = ownCover(event) || featuredCover(event, photos);
  if (own) return own;
  // A night that has happened: its own cover or featured photo, else the placeholder.
  if (!isUpcoming(event, now)) return null;
  return venueCover(event, candidates) || club || null;
}

// Covers for many nights at once: Map of event id -> cover (or null).
export function coversFor(events, { candidates, photosByEvent, club = null, now = new Date() } = {}) {
  const list = (events || []).filter(Boolean);
  const pool = candidates || list;
  return new Map(list.map((e) => [e.id, coverFor(e, { candidates: pool, photos: photosByEvent?.[e.id], club, now })]));
}

// The same nights with `cover` set on each. A cover the API sent is kept.
export function withCovers(events, { candidates, club = null, now = new Date() } = {}) {
  const list = events || [];
  const covers = coversFor(list, { candidates: candidates || list, club, now });
  return list.map((e) => (e.cover?.url ? e : { ...e, cover: covers.get(e.id) }));
}

// expo-image contentPosition for an event's own cover, cropped around its
// focus point ({ x, y } percentages, set when the cover is chosen).
export function coverPosition(event) {
  const f = event?.coverFocus;
  return f && typeof f.x === 'number' && typeof f.y === 'number' ? { left: `${f.x}%`, top: `${f.y}%` } : 'center';
}
