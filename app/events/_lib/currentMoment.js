// Loads what the cover needs for the night a page leads with (currentNight),
// for this viewer, and works out its moment. Shared by the home page and
// What's on.
import prisma from '@/lib/prisma';
import { currentNight } from '@/lib/tonight';
import { realNights } from '@/lib/testNights';
import { nightMoment } from './moment';
import {
  NIGHT_SELECT,
  bookingClosed,
  calendarFilename,
  calendarHref,
  canSeeGuests,
  chatHref,
  directionsHref,
  galleryPhotos,
  goingCount,
  guestList,
  isFull,
  nightHref,
  photosHref,
  placesLeft,
  rsvpStatuses,
  waitlistCount
} from './nights';

// Published nights from five days ago on, soonest first: enough for
// currentNight() (a night stays "after" for three days) and the season ahead.
export async function recentAndUpcomingNights(now = new Date()) {
  const since = new Date(now.getTime() - 5 * 24 * 60 * 60 * 1000);
  return prisma.event.findMany({
    where: { published: true, startTime: { gte: since } },
    orderBy: { startTime: 'asc' },
    take: 16,
    select: NIGHT_SELECT
  });
}

// session: the NextAuth session (or null). Test nights never lead (lib/testNights.js).
// Returns { night: { event, phase } | null, statuses, guests, waiting, photos, photoTotal, viewer, links }
// photos are the night's gallery photos, only for signed-in viewers and only
// once the night has happened.
export async function loadCurrentNight(events, session, now = new Date()) {
  const night = currentNight(realNights(events), now);
  const user = session?.user || null;
  const statuses = await rsvpStatuses(user?.id, events.map((e) => e.id)).catch(() => new Map());
  if (!night) return { night: null, statuses, guests: null, waiting: 0, photos: [], photoTotal: null, viewer: null };

  const { event, phase } = night;
  const status = statuses.get(event.id) || null;
  const viewer = {
    signedIn: Boolean(user),
    id: user?.id || null,
    firstName: user?.preferredName || (user?.shareFirstName === false ? null : user?.firstName) || null,
    status,
    isAdmin: user?.role === 'ADMIN'
  };
  const allowed = Boolean(user) && canSeeGuests(status, user?.role);
  const [guests, waiting, gallery] = await Promise.all([
    allowed ? guestList(event.id).catch(() => null) : null,
    status === 'CONFIRMED' ? waitlistCount(event.id).catch(() => 0) : 0,
    phase === 'after' ? galleryPhotos(event, user ? 12 : 0) : { photos: [], total: null }
  ]);
  return {
    night,
    statuses,
    guests,
    waiting,
    photos: user ? gallery.photos : [],
    photoTotal: gallery.total,
    viewer
  };
}

export function momentFor({ night, viewer, guests, waiting, photoTotal }, cover, now = new Date()) {
  const { event, phase } = night;
  const next = encodeURIComponent(photosHref(event));
  return nightMoment({
    event,
    phase,
    now,
    viewer,
    going: goingCount(event),
    waiting,
    placesLeft: placesLeft(event),
    bookable: !bookingClosed(event, now) && !isFull(event),
    guests,
    photoCount: photoTotal,
    coverSource: cover?.source || null,
    links: {
      night: nightHref(event),
      book: `${nightHref(event)}#rsvp`,
      photos: photosHref(event),
      chat: chatHref(event),
      calendar: calendarHref(event),
      calendarFile: calendarFilename(event),
      directions: directionsHref(event.location),
      met: '/dashboard',
      signIn: `/login?redirect=${next}`,
      join: '/register'
    }
  });
}
