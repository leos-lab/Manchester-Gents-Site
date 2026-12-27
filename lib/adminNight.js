// One night for its admin pages (guest list, details, sharing, photos, door).
import prisma from './prisma';
import { personFor, PERSON_SELECT, signupCounts } from './adminData';
import { getPinstripeEventSlug, getPinstripeAssetsSlug } from './pinstripe';
import { guestStatus } from './under18';

export async function loadNight(slug) {
  const event = await prisma.event.findUnique({ where: { slug } });
  if (!event) return null;
  const signups = await prisma.eventSignup.findMany({
    where: { eventId: event.id },
    orderBy: { createdAt: 'asc' },
    select: {
      status: true,
      specialRequests: true,
      createdAt: true,
      checkedInAt: true,
      user: {
        select: {
          ...PERSON_SELECT,
          isPlaceholder: true,
          isTest: true,
          under18At: true,
          // Nights he was going to before this one.
          _count: {
            select: { eventsSignedUp: { where: { status: 'CONFIRMED', event: { startTime: { lt: event.startTime } } } } }
          }
        }
      }
    }
  });
  const rows = signups.map((s) => {
    const person = personFor(s.user);
    return {
      ...person,
      userId: s.user.id,
      isPlaceholder: s.user.isPlaceholder,
      isTest: s.user.isTest,
      status: guestStatus({ ...s, event }, s.user.under18At),
      signedUpAt: s.createdAt.toISOString(),
      checkedInAt: s.checkedInAt ? s.checkedInAt.toISOString() : null,
      specialRequests: s.specialRequests || null,
      nightsBefore: s.user._count.eventsSignedUp
    };
  });
  return {
    event,
    rows,
    counts: signupCounts(signups),
    gallerySlug: getPinstripeEventSlug(event),
    assetsSlug: getPinstripeAssetsSlug(event)
  };
}

// The event with dates as ISO strings, for client components.
export function serialiseNight(event) {
  const iso = (d) => (d ? new Date(d).toISOString() : null);
  return {
    ...event,
    startTime: iso(event.startTime),
    endTime: iso(event.endTime),
    signupDeadline: iso(event.signupDeadline),
    chatLockedAt: iso(event.chatLockedAt),
    createdAt: iso(event.createdAt),
    updatedAt: iso(event.updatedAt)
  };
}

// Members and placeholders an admin can add to a guest list: nobody who's blocked
// (lib/under18.js).
export async function addableMembers() {
  const users = await prisma.user.findMany({
    where: { under18At: null },
    orderBy: [{ isPlaceholder: 'asc' }, { createdAt: 'desc' }],
    select: { ...PERSON_SELECT, isPlaceholder: true }
  });
  return users.map((u) => ({ ...personFor(u), isPlaceholder: u.isPlaceholder }));
}
