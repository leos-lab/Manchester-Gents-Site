import prisma from '@/lib/prisma';
import { v1 } from '@/lib/apiV1';
import { EVENT_CARD_SELECT, EVENT_PHOTO_FIELDS, toEventCard } from '@/lib/eventFields';
import { shelfPhotoCounts } from '@/lib/nightPhotos';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

// GET /api/v1/events?scope=upcoming|past
// Cards (lib/eventFields.js) with attendeeCount, spotsLeft, myRsvp and
// createdAt; past cards also carry photoCount for the latest 12 nights when
// the gallery answers in time. One database query.
export const GET = v1(async ({ request, user }) => {
  const scope = new URL(request.url).searchParams.get('scope') === 'past' ? 'past' : 'upcoming';
  const now = new Date();
  const events = await prisma.event.findMany({
    where: { published: true, startTime: scope === 'past' ? { lt: now } : { gte: now } },
    orderBy: { startTime: scope === 'past' ? 'desc' : 'asc' },
    take: 50,
    select: {
      ...EVENT_CARD_SELECT,
      ...(scope === 'past' ? EVENT_PHOTO_FIELDS : {}),
      _count: { select: { attendees: { where: { status: 'CONFIRMED' } } } },
      attendees: { where: { userId: user.id }, select: { status: true } }
    }
  });
  const photos = scope === 'past' ? await shelfPhotoCounts(events, now) : new Map();
  return {
    events: events.map((e) => toEventCard(e, { myRsvp: e.attendees[0]?.status || null, photoCount: photos.get(e.id) }))
  };
});
