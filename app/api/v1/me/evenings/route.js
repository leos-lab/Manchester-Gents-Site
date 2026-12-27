import prisma from '@/lib/prisma';
import { v1 } from '@/lib/apiV1';
import { PUBLIC_MEMBER_SELECT, toPublicMember } from '@/lib/publicProfile';
import { EVENT_CARD_SELECT, EVENT_PHOTO_FIELDS, toEventCard } from '@/lib/eventFields';
import { gentsMetCounts } from '@/lib/memberNights';
import { eveningPhotoCounts } from '@/lib/nightPhotos';
import { SEEN_BY_MEMBERS } from '@/lib/under18';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const MET_SHOWN = 24;
const NIGHTS_SHOWN = 200;

// "Your evenings", as the website's dashboard (app/dashboard/page.js):
//   GET /api/v1/me/evenings →
//   { gentsMet: [{ member, nights }], gentsMetCount,
//     nightsAttended: [event card + photoCount?], nightsAttendedCount }
// gentsMet: everyone who was at one of your past nights, most nights together
// first, then by name (at most 24; the members wall's filter=met has them
// all). nightsAttended: past nights you had a place at, newest first; the
// latest 12 carry photoCount when the gallery answers (2.5 s each, cached).
// Three database queries: the gents you've met and your nights (together),
// then those gents' public profiles.
export const GET = v1(
  async ({ user }) => {
    const now = new Date();
    const [met, nights] = await Promise.all([
      gentsMetCounts(user.id, { now }),
      // From the night's side (as pastNightsWhere): one query with the counts.
      prisma.event.findMany({
        where: { published: true, startTime: { lt: now }, attendees: { some: { userId: user.id, status: 'CONFIRMED' } } },
        orderBy: { startTime: 'desc' },
        take: NIGHTS_SHOWN,
        select: {
          ...EVENT_CARD_SELECT,
          ...EVENT_PHOTO_FIELDS,
          _count: { select: { attendees: { where: { status: 'CONFIRMED' } } } }
        }
      })
    ]);

    const [people, photos] = await Promise.all([
      met.size
        ? prisma.user.findMany({ where: { id: { in: [...met.keys()] }, ...SEEN_BY_MEMBERS }, select: PUBLIC_MEMBER_SELECT })
        : [],
      eveningPhotoCounts(nights)
    ]);
    const gentsMet = people
      .map((u) => ({ member: toPublicMember(u), nights: met.get(u.id) || 0 }))
      .sort((a, b) => b.nights - a.nights || a.member.name.localeCompare(b.member.name, 'en-GB', { sensitivity: 'base' }));

    return {
      gentsMet: gentsMet.slice(0, MET_SHOWN),
      gentsMetCount: gentsMet.length,
      nightsAttended: nights.map((e) => toEventCard(e, { myRsvp: 'CONFIRMED', photoCount: photos.get(e.id) })),
      nightsAttendedCount: nights.length
    };
  },
  { cacheSeconds: 60, emailCheck: true }
);
