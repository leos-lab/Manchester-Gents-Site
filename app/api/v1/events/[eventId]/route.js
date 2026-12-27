import prisma from '@/lib/prisma';
import { findEventByIdOrSlug } from '@/lib/findEventByIdOrSlug';
import { v1, ApiError } from '@/lib/apiV1';
import { PUBLIC_MEMBER_SELECT, toPublicMember } from '@/lib/publicProfile';
import { EVENT_CARD_SELECT } from '@/lib/eventFields';
import { shelfPhotoCounts } from '@/lib/nightPhotos';
import { SEEN_BY_MEMBERS } from '@/lib/under18';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

// Three database queries (the night, its signups, their members): the
// caller's own RSVP comes with the guest list. Past nights add photoCount
// when the gallery answers within 2.5 seconds (the same cached count as the
// What's on shelf).
export const GET = v1(async ({ params, user }) => {
  const event = await findEventByIdOrSlug(prisma, params.eventId, {
    ...EVENT_CARD_SELECT,
    description: true,
    chatEnabled: true,
    galleryUrl: true,
    featuredPhotoIds: true,
    // Every confirmed place, placeholders included: the same count as the
    // list (toEventCard) and as createRsvp's capacity check.
    _count: { select: { attendees: { where: { status: 'CONFIRMED' } } } },
    attendees: {
      where: {
        OR: [{ status: 'CONFIRMED', user: SEEN_BY_MEMBERS }, { userId: user.id }]
      },
      orderBy: { createdAt: 'asc' },
      select: {
        userId: true,
        status: true,
        specialRequests: true,
        user: { select: { ...PUBLIC_MEMBER_SELECT, isPlaceholder: true } }
      }
    }
  });
  if (!event) throw new ApiError('Event not found.', 404);
  const { attendees: signups, _count, galleryUrl, featuredPhotoIds, ...rest } = event;
  const going = _count?.attendees ?? 0;
  const mine = signups.find((a) => a.userId === user.id);
  const myRsvp = mine ? { status: mine.status, specialRequests: mine.specialRequests } : null;
  // Faces: real members only (placeholders count towards the places, above).
  const attendees = signups.filter((a) => a.status === 'CONFIRMED' && !a.user.isPlaceholder);
  // Going (or an admin), with a confirmed email.
  const inTheNight = user.emailVerified && (myRsvp?.status === 'CONFIRMED' || user.role === 'ADMIN');
  const now = new Date();
  const isPast = event.startTime < now;
  const photoCount = isPast ? (await shelfPhotoCounts([event], now)).get(event.id) : null;
  return {
    event: {
      ...rest,
      isPast,
      ...(Number.isInteger(photoCount) ? { photoCount } : {}),
      attendeeCount: going,
      spotsLeft: event.capacity ? Math.max(0, event.capacity - going) : null,
      // Who's going is visible to people who are going (and admins), matching the chat.
      attendees: inTheNight ? attendees.map((a) => toPublicMember(a.user)) : [],
      myRsvp,
      canChat: event.chatEnabled && inTheNight,
      hasGallery: isPast || Boolean(galleryUrl)
    }
  };
});
