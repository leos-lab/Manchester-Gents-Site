import prisma from '@/lib/prisma';

// The photo beside the login / register / password forms: the cover of the
// most recent published event that has already happened. Null (the pinstripe
// "cloth" placeholder) if there isn't one or the database is unavailable.
export async function getAuthCoverPhoto() {
  try {
    const event = await prisma.event.findFirst({
      where: { published: true, startTime: { lt: new Date() }, coverImageUrl: { not: null } },
      orderBy: { startTime: 'desc' },
      select: { coverImageUrl: true, coverFocus: true }
    });
    if (!event?.coverImageUrl) return null;
    const focus = event.coverFocus;
    return {
      src: event.coverImageUrl,
      focus: focus && typeof focus.x === 'number' && typeof focus.y === 'number' ? focus : null
    };
  } catch (error) {
    console.error('Failed to load the sign-in cover photo', error);
    return null;
  }
}
