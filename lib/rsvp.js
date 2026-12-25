import prisma from './prisma';
import { getDisplayName } from './displayName';
import { sendMakeWebhook, buildEventSignupPayload } from './makeWebhook';
import { notifyAdmins } from './adminAlerts';
import { EMAIL_UNVERIFIED, EMAIL_UNVERIFIED_MESSAGE } from './emailCheck';
import { agreedToGuidelines } from './guidelinesVersion';

export class RsvpError extends Error {
  constructor(message, status = 400, code = undefined) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

// Shared by the website and the app. Confirming an RSVP is what puts a member
// in the event's group chat (the chat server reads EventSignup directly).
export async function createRsvp({ userId, eventId, specialRequests = null }) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      emailVerifiedAt: true,
      termsAgreed: true,
      guidelinesVersion: true,
      instagramHandle: true,
      firstName: true,
      lastName: true,
      preferredName: true,
      shareFirstName: true,
      name: true
    }
  });
  // A place needs a real address (the email check at sign-up).
  if (user && !user.emailVerifiedAt) throw new RsvpError(EMAIL_UNVERIFIED_MESSAGE, 403, EMAIL_UNVERIFIED);
  const event = await prisma.event.findUnique({
    where: { id: eventId },
    select: {
      id: true,
      slug: true,
      title: true,
      published: true,
      signupDeadline: true,
      capacity: true,
      isTest: true,
      attendees: { where: { status: 'CONFIRMED' }, select: { userId: true } }
    }
  });
  if (!event || !event.published) throw new RsvpError('We couldn’t find that night.', 404);
  if (event.signupDeadline && new Date(event.signupDeadline) < new Date()) {
    throw new RsvpError('Places for this night have closed.');
  }
  if (event.attendees.some((a) => a.userId === userId)) {
    throw new RsvpError('You’re already going to this night.');
  }
  // Only a new place needs this: one they already have is theirs.
  if (!agreedToGuidelines(user)) {
    throw new RsvpError('Read and agree to the latest community guidelines on your profile, then count yourself in.');
  }
  if (event.capacity && event.attendees.length >= event.capacity) {
    throw new RsvpError('This night is full.');
  }

  // Upsert so a member who cancelled (or was waitlisted) can book again. The
  // night's row is locked while the places are counted, so two people booking
  // the last place at the same moment can't both get it.
  const signup = await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "Event" WHERE id = ${eventId} FOR UPDATE`;
    if (event.capacity) {
      const taken = await tx.eventSignup.count({ where: { eventId, status: 'CONFIRMED' } });
      if (taken >= event.capacity) throw new RsvpError('This night is full.');
    }
    return tx.eventSignup.upsert({
      where: { eventId_userId: { eventId, userId } },
      update: { status: 'CONFIRMED', specialRequests },
      create: { eventId, userId, specialRequests }
    });
  });

  // Test nights (the e2e night, nights the team tries things on) don't alert
  // the admins or Make: every e2e run would push to every admin's phone.
  if (event.isTest) return signup;

  // Admin notification via Make.com (unchanged); no Instagram group-chat calls.
  await sendMakeWebhook(
    buildEventSignupPayload({
      action: 'event-sign-up',
      memberId: userId,
      memberSlug: user.instagramHandle || userId,
      memberName: getDisplayName(user),
      instagramHandle: user.instagramHandle || null,
      eventSignupId: signup.id,
      eventSlug: event.slug,
      eventName: event.title,
      groupChatLink: null,
      specialRequests,
      actionRequiredMessageId: null
    })
  );

  const left = event.capacity ? event.capacity - event.attendees.length - 1 : null;
  const spots = left === null ? '' : `, ${left} ${left === 1 ? 'place' : 'places'} left`;
  await notifyAdmins({
    title: `Going to ${event.title}`,
    body: `${getDisplayName(user)} is going${spots}.${specialRequests ? ` Note: ${specialRequests}` : ''}`,
    path: `/admin/event/${event.id}`,
    from: userId
  });

  return signup;
}

export async function cancelRsvp({ userId, eventId }) {
  const signup = await prisma.eventSignup.findUnique({
    where: { eventId_userId: { eventId, userId } },
    select: { user: true, event: { select: { id: true, title: true, startTime: true, isTest: true } } }
  });
  // Past nights stay as they were (they're the club's history, door list included).
  if (signup?.event?.startTime && new Date(signup.event.startTime) < new Date()) {
    throw new RsvpError('This night has already happened.');
  }
  const deleted = await prisma.eventSignup.deleteMany({ where: { eventId, userId } });
  if (deleted.count === 0) throw new RsvpError('You weren’t on the list for this night.', 404);
  if (signup.event.isTest) return;
  await notifyAdmins({
    title: `Cancelled: ${signup.event.title}`,
    body: `${getDisplayName(signup.user)} can no longer make it.`,
    path: `/admin/event/${signup.event.id}`,
    from: signup.user
  });
}
