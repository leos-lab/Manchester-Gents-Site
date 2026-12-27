// Nights from a member's point of view (server-side, read-only): the gents
// they've met (everyone who was at one of the same past nights) and how many
// photos a night has. Used by the members wall, profiles and "Your evenings".
import prisma from './prisma';
import { cachedGalleryJson } from './pinstripeFetch';
import { galleryPass } from './galleryPass';
import { getPinstripeEventSlug, PINSTRIPE_SITE_SLUG } from './pinstripe';
import { SEEN_BY_MEMBERS } from './under18';

// Past nights a member went to: published, started, place confirmed.
export function pastNightsWhere(userId, now = new Date()) {
  return { userId, status: 'CONFIRMED', event: { published: true, startTime: { lt: now } } };
}

// Map of member id -> number of past nights shared with `userId`. One query
// (a grouped count over the nights `userId` went to), whatever the size of
// the club.
export async function gentsMetCounts(userId, { now = new Date(), client = prisma } = {}) {
  if (!userId) return new Map();
  const rows = await client.eventSignup.groupBy({
    by: ['userId'],
    where: {
      status: 'CONFIRMED',
      userId: { not: userId },
      user: SEEN_BY_MEMBERS,
      event: { published: true, startTime: { lt: now }, attendees: { some: { userId, status: 'CONFIRMED' } } }
    },
    _count: { _all: true }
  });
  return new Map(rows.map((row) => [row.userId, row._count._all]));
}

// For a User select: `_count: { select: pastNightsCount(now) }` gives each
// member's past nights in the same query (as nightsAttendedCounts counts them).
export function pastNightsCount(now = new Date()) {
  return { eventsSignedUp: { where: { status: 'CONFIRMED', event: { published: true, startTime: { lt: now } } } } };
}

// How many past nights each of `userIds` has been to.
export async function nightsAttendedCounts(userIds, { now = new Date(), client = prisma } = {}) {
  if (!userIds?.length) return new Map();
  const rows = await client.eventSignup.groupBy({
    by: ['userId'],
    where: { userId: { in: userIds }, status: 'CONFIRMED', event: { published: true, startTime: { lt: now } } },
    _count: { _all: true }
  });
  return new Map(rows.map((row) => [row.userId, row._count._all]));
}

// The number of photos in a night's gallery, or null if Pinstripe doesn't say
// (one small request, cached for five minutes, given up after 2.5 seconds).
export async function nightPhotoCount(event) {
  const apiBase = (process.env.NEXT_PUBLIC_PINSTRIPE_API_URL || '').replace(/\/+$/, '');
  if (!apiBase || !event) return null;
  const slug = getPinstripeEventSlug(event);
  const params = new URLSearchParams({ status: 'uploaded', page: '1', limit: '1' });
  try {
    const json = await cachedGalleryJson(
      `${apiBase}/api/sites/${encodeURIComponent(PINSTRIPE_SITE_SLUG)}/events/${encodeURIComponent(slug)}/photos?${params}`,
      { pass: galleryPass(slug) }
    );
    if (!json) return null;
    const total = Number(json.data?.total);
    return Number.isInteger(total) && total >= 0 ? total : null;
  } catch {
    return null;
  }
}
