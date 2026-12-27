// What happens when a member says they're under 18, and when an admin unblocks
// them. Nothing is deleted and no place is cancelled: who sees them, the door
// lists and the club's emails go by User.under18At (lib/under18.js), so they're
// back as they were once that's cleared.
import prisma from './prisma';
import { notifyAdmins } from './adminAlerts';
import { afterReply } from './analytics/afterReply';
import { notifyChat } from './chatNotify';
import { forgetMemberPreviews } from './linkPreview';
import { bumpUserSessionVersion } from './sessionVersion';
import { holdSupportSoon, releaseSupport } from './support/hold';
import { isNightOver, isPlaceHeld } from './under18';

// They're signed out everywhere, and signing in is refused from now on
// (lib/adultsOnly.js). Only the first answer counts: it's the one that's dated
// and that the admins hear about. No name goes out: it would be on their
// phones' lock screens.
export async function blockUnder18(userId, now = new Date()) {
  const { count } = await prisma.user.updateMany({ where: { id: userId, under18At: null }, data: { under18At: now } });
  if (count) {
    afterReply(() =>
      notifyAdmins({
        title: 'Someone needs checking',
        body: 'A member has told us they’re under 18, so their account is blocked. Open this to see what to do.',
        path: `/admin/member/${userId}`,
        from: userId,
        urgent: true
      })
    );
    afterReply(() => holdSupportSoon(userId));
    // The card a chat shows for a link to their profile has their name and photo.
    afterReply(() => forgetMemberPreviews(userId));
  }
  await bumpUserSessionVersion(userId);
}

// They can sign in again, and are asked again. A held place is theirs unless the
// night is over, or is full without them (an admin can go over the number): then
// they're on its waiting list. Null if there's no such member; otherwise `notice`
// has anything the admin should know.
export async function unblockUnder18(userId, now = new Date()) {
  const member = await prisma.user.findUnique({ where: { id: userId }, select: { under18At: true } });
  if (!member) return null;
  if (!member.under18At) return { notice: null };
  const { under18At } = member;

  const done = await prisma.$transaction(async (tx) => {
    const { count } = await tx.user.updateMany({ where: { id: userId, under18At }, data: { under18At: null } });
    if (!count) return false; // another admin has just done it
    const places = await tx.eventSignup.findMany({
      where: { userId, status: 'CONFIRMED' },
      select: { id: true, status: true, checkedInAt: true, event: { select: { id: true, startTime: true, endTime: true, capacity: true } } }
    });
    for (const place of places.filter((each) => isPlaceHeld(each, under18At))) {
      const { id: eventId, capacity } = place.event;
      const others = await tx.eventSignup.count({ where: { eventId, status: 'CONFIRMED', userId: { not: userId } } });
      if (isNightOver(place.event, now) || (capacity && others >= capacity)) await tx.eventSignup.update({ where: { id: place.id }, data: { status: 'WAITLISTED' } });
    }
    return true;
  });
  if (!done) return { notice: null };

  // Whoever has a chat open can message them again.
  await notifyChat({ type: 'user_changed', userId }).catch(() => {});
  const carriesOn = await releaseSupport(userId);
  return { notice: carriesOn ? null : 'They’re unblocked, but their support payment couldn’t be started again. They can do it on the Support the club page, until it ends.' };
}
