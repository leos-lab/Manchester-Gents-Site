// Server-side helpers shared by the home page, What's on, a night's page and
// its photos (the "Tonight + the cover" pages). Plain functions: the pages
// decide what to load; these keep the counting and wording in one place.
import prisma from '@/lib/prisma';
import { cachedGalleryJson } from '@/lib/pinstripeFetch';
import { galleryPass } from '@/lib/galleryPass';
import { getPinstripeEventSlug, PINSTRIPE_SITE_SLUG } from '@/lib/pinstripe';
import { photoForHome } from '@/lib/homeContent';
import { clockTime, londonParts, nightDateLabel, venueShortName } from '@/lib/tonight';
import { SEEN_BY_MEMBERS } from '@/lib/under18';

// What a night needs for its cover, sentence and status. `_count.attendees`
// is the number of confirmed places taken (placeholders included: they hold a
// place, as createRsvp counts them).
export const NIGHT_SELECT = {
  id: true,
  slug: true,
  title: true,
  subtitle: true,
  description: true,
  location: true,
  startTime: true,
  endTime: true,
  signupDeadline: true,
  capacity: true,
  coverImageUrl: true,
  coverFocus: true,
  featuredPhotoIds: true,
  galleryUrl: true,
  chatEnabled: true,
  published: true,
  isTest: true,
  createdAt: true,
  _count: { select: { attendees: { where: { status: 'CONFIRMED' } } } }
};

export const nightHref = (event) => `/events/${event.slug}`;
export const photosHref = (event) => `/events/${event.slug}/photos`;
export const chatHref = (event) => `/chat?event=${encodeURIComponent(event.id)}`;

export function goingCount(event) {
  return event?._count?.attendees ?? 0;
}

export function placesLeft(event) {
  if (!event?.capacity) return null;
  return Math.max(0, event.capacity - goingCount(event));
}

export function isFull(event) {
  return placesLeft(event) === 0;
}

// "6 places left", "1 place left", "No places left"; null without a capacity.
export function placesLine(event) {
  const left = placesLeft(event);
  if (left === null) return null;
  if (left === 0) return 'No places left';
  return `${left} ${left === 1 ? 'place' : 'places'} left`;
}

export function hasStarted(event, now = new Date()) {
  return event?.startTime ? new Date(event.startTime) <= now : false;
}

// No more bookings: the night has started or its signup deadline has passed.
export function bookingClosed(event, now = new Date()) {
  if (hasStarted(event, now)) return true;
  return event?.signupDeadline ? new Date(event.signupDeadline) < now : false;
}

// "Friday 24 January at Albert's Schloss" (the year too when it isn't this year).
export function nightWhere(event, now = new Date()) {
  const p = londonParts(event?.startTime);
  const year = p && p.year !== londonParts(now)?.year;
  const date = nightDateLabel(event, { time: false, year });
  const venue = venueShortName(event?.location);
  return venue ? `${date} at ${venue}` : date;
}

// "Friday 24 January at Albert's Schloss, from 7.30pm"
export function nightWhen(event, now = new Date()) {
  const p = londonParts(event?.startTime);
  const year = p && p.year !== londonParts(now)?.year;
  const date = nightDateLabel(event, { time: false, year });
  const from = clockTime(event?.startTime);
  const venue = venueShortName(event?.location);
  return `${date}${venue ? ` at ${venue}` : ''}${from ? `, from ${from}` : ''}`;
}

// A member's RSVP status for each night: Map of eventId -> 'CONFIRMED' | 'WAITLISTED'.
// Cancelled signups count as none (the member can book again).
export async function rsvpStatuses(userId, eventIds) {
  const result = new Map();
  if (!userId || !eventIds?.length) return result;
  const rows = await prisma.eventSignup.findMany({
    where: { userId, eventId: { in: eventIds }, status: { in: ['CONFIRMED', 'WAITLISTED'] } },
    select: { eventId: true, status: true }
  });
  for (const row of rows) result.set(row.eventId, row.status);
  return result;
}

export async function waitlistCount(eventId) {
  if (!eventId) return 0;
  return prisma.eventSignup.count({ where: { eventId, status: 'WAITLISTED' } });
}

// Who's going is visible to people who are going, and to admins (as in the
// app API and the chat).
export function canSeeGuests(status, role) {
  return status === 'CONFIRMED' || role === 'ADMIN';
}

// The name a guest goes by on a guest list: preferred name, else first name
// (unless they chose not to share it), else their Instagram handle.
export function guestName(user) {
  const preferred = user?.preferredName?.trim();
  const first = user?.firstName?.trim();
  const handle = user?.instagramHandle?.trim();
  const handleLabel = handle && !handle.startsWith('noinsta_') ? `@${handle.replace(/^@/, '')}` : null;
  if (user?.shareFirstName === false) return preferred || handleLabel || 'Member';
  return preferred || first || handleLabel || 'Member';
}

// A night's confirmed guests, those members may see (lib/under18.js), admins first, then in
// the order they booked, as Faces people. Only call this for viewers allowed
// to see them (canSeeGuests).
export async function guestList(eventId) {
  if (!eventId) return [];
  const rows = await prisma.eventSignup.findMany({
    where: { eventId, status: 'CONFIRMED', user: SEEN_BY_MEMBERS },
    orderBy: { createdAt: 'asc' },
    select: {
      userId: true,
      user: {
        select: {
          id: true,
          firstName: true,
          preferredName: true,
          shareFirstName: true,
          instagramHandle: true,
          avatarUrl: true,
          role: true
        }
      }
    }
  });
  return rows
    .map((row, index) => ({ row, index }))
    .sort((a, b) => (b.row.user.role === 'ADMIN') - (a.row.user.role === 'ADMIN') || a.index - b.index)
    .map(({ row }) => ({
      id: row.userId,
      name: guestName(row.user),
      avatarUrl: row.user.avatarUrl || null,
      href: `/members/${row.userId}`
    }));
}

function pinstripeApiBase() {
  return (process.env.NEXT_PUBLIC_PINSTRIPE_API_URL || '').replace(/\/+$/, '');
}

// A night's gallery photos and how many there are in all (members-only: only
// pass the photos to signed-in pages). Featured photos first, as in
// lib/galleryHighlights.js. { photos: [{ id, src, srcSet }], total } or
// { photos: [], total: null } when the gallery can't be reached.
export async function galleryPhotos(event, limit = 8) {
  const apiBase = pinstripeApiBase();
  if (!apiBase || !event) return { photos: [], total: null };
  const slug = getPinstripeEventSlug(event);
  const featured = event.featuredPhotoIds || [];
  const params = new URLSearchParams({ status: 'uploaded', page: '1', limit: String(featured.length ? 100 : Math.max(limit, 1)) });
  try {
    const json = await cachedGalleryJson(
      `${apiBase}/api/sites/${encodeURIComponent(PINSTRIPE_SITE_SLUG)}/events/${encodeURIComponent(slug)}/photos?${params}`,
      { pass: galleryPass(slug), timeoutMs: 6000 }
    );
    if (!json) return { photos: [], total: null };
    const all = (json.data?.photos || []).map(photoForHome).filter((p) => p.src);
    const rank = (p) => {
      const i = featured.indexOf(p.id);
      return i === -1 ? featured.length : i;
    };
    const total = Number(json.data?.total);
    return {
      photos: limit > 0 ? all.sort((a, b) => rank(a) - rank(b)).slice(0, limit) : [],
      total: Number.isFinite(total) ? total : all.length
    };
  } catch {
    return { photos: [], total: null };
  }
}

// Photo totals for several nights (one small request each, cached 5 minutes):
// Map of eventId -> number (or null when unknown).
export async function galleryTotals(events) {
  const list = (events || []).filter(Boolean);
  const totals = await Promise.all(list.map((event) => galleryPhotos(event, 1).then((r) => r.total)));
  return new Map(list.map((event, i) => [event.id, totals[i]]));
}

export function photosLine(total) {
  if (!Number.isInteger(total) || total <= 0) return null;
  return `${total} ${total === 1 ? 'photo' : 'photos'}`;
}

// The night as a calendar file, for "Add to calendar" (a data: link, so no
// route is needed). Three hours long when the night has no end time.
export function calendarHref(event) {
  if (!event?.startTime) return null;
  const start = new Date(event.startTime);
  const end = event.endTime ? new Date(event.endTime) : new Date(start.getTime() + 3 * 60 * 60 * 1000);
  const stamp = (d) => d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  const text = (value) => String(value || '').replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/([,;])/g, '\\$1');
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Manchester Gents//Nights//EN',
    'BEGIN:VEVENT',
    `UID:${event.id}@manchestergents.com`,
    `DTSTAMP:${stamp(new Date())}`,
    `DTSTART:${stamp(start)}`,
    `DTEND:${stamp(end)}`,
    `SUMMARY:${text(`Manchester Gents: ${event.title}`)}`,
    event.location ? `LOCATION:${text(event.location)}` : null,
    'END:VEVENT',
    'END:VCALENDAR'
  ].filter(Boolean);
  return `data:text/calendar;charset=utf-8,${encodeURIComponent(lines.join('\r\n'))}`;
}

export function calendarFilename(event) {
  return `${(event?.slug || 'manchester-gents').replace(/[^\w-]+/g, '-')}.ics`;
}

// Directions to the venue in the visitor's maps app.
export function directionsHref(location) {
  if (!location) return null;
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(location)}`;
}
