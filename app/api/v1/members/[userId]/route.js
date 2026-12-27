import prisma from '@/lib/prisma';
import { v1, ApiError } from '@/lib/apiV1';
import { NO_BLOCKS, blocksBetween } from '@/lib/memberBlocks';
import { isOnApp } from '@/lib/onApp';
import { PUBLIC_MEMBER_SELECT, toPublicMember } from '@/lib/publicProfile';
import { EVENT_CARD_SELECT, toEventCard } from '@/lib/eventFields';
import { SEEN_BY_MEMBERS } from '@/lib/under18';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const PAST_SHOWN = 9;
const UPCOMING_SHOWN = 3;

// Member profile: name, avatar, bio, member since, events attended, an
// Instagram chip, and (as the website's profile) the nights you've shared:
//   nightsTogether       event cards: nights you're both going to (soonest
//                        first, at most 3), then nights you've both been to
//                        (newest first, at most 9); each has isPast
//   nightsTogetherCount  every past night you've both been to
//   bothGoingCount       every upcoming night you're both going to
//   onApp                they've come in to the new app or website; until then
//                        canMessage is false (lib/onApp.js)
// No posts. Four database queries, at once.
export const GET = v1(async ({ params, user }) => {
  const id = params.userId;
  const isMe = id === user.id;
  const now = new Date();
  const both = [
    { attendees: { some: { userId: id, status: 'CONFIRMED' } } },
    { attendees: { some: { userId: user.id, status: 'CONFIRMED' } } }
  ];
  const [member, blocks, onApp, shared] = await Promise.all([
    prisma.user.findFirst({
      where: { id, ...SEEN_BY_MEMBERS },
      select: {
        ...PUBLIC_MEMBER_SELECT,
        // Events attended, as eventsAttendedWhere (lib/publicProfile.js).
        _count: { select: { eventsSignedUp: { where: { status: 'CONFIRMED', event: { startTime: { lt: now } } } } } }
      }
    }),
    isMe ? NO_BLOCKS : blocksBetween(prisma, user.id, id),
    isMe || isOnApp(prisma, id),
    isMe
      ? []
      : prisma.event.findMany({
          where: { published: true, AND: both },
          orderBy: { startTime: 'desc' },
          take: 200,
          select: { ...EVENT_CARD_SELECT, _count: { select: { attendees: { where: { status: 'CONFIRMED' } } } } }
        })
  ]);
  if (!member) throw new ApiError('Member not found.', 404);

  const past = shared.filter((e) => e.startTime < now);
  const upcoming = shared.filter((e) => e.startTime >= now).reverse();
  const card = (e) => ({ ...toEventCard(e, { myRsvp: 'CONFIRMED' }), isPast: e.startTime < now });
  const { _count, ...profile } = member;

  return {
    member: toPublicMember(profile, {
      eventsAttended: _count.eventsSignedUp,
      isMe,
      blockedByMe: blocks.byMe,
      onApp,
      canMessage: !isMe && !blocks.any && onApp,
      nightsTogether: [...upcoming.slice(0, UPCOMING_SHOWN), ...past.slice(0, PAST_SHOWN)].map(card),
      nightsTogetherCount: past.length,
      bothGoingCount: upcoming.length
    })
  };
}, { emailCheck: true });
