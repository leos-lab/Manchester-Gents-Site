import prisma from '@/lib/prisma';
import { v1 } from '@/lib/apiV1';
import { getDisplayName } from '@/lib/displayName';
import { photoSrc } from '@/lib/memberPhotoRef';
import { notRepliedWhere } from '@/lib/memberCounts';
import { REAL_NIGHT } from '@/lib/testNights';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

// Members who haven't RSVPed for the next published event (as on
// /admin/rsvp-reminders). Test nights are never the next night (lib/testNights.js). Remind one with POST /api/admin/rsvp-reminders/send,
// which pushes to the app if they have it and emails them otherwise.
export const GET = v1(
  async () => {
    const event = await prisma.event.findFirst({
      where: { startTime: { gte: new Date() }, published: true, ...REAL_NIGHT },
      orderBy: { startTime: 'asc' },
      select: { id: true, title: true, startTime: true, isTest: true }
    });
    if (!event) return { event: null, members: [] };
    const members = await prisma.user.findMany({
      // Haven't replied (lib/memberCounts.js), as on the website.
      where: notRepliedWhere(event.id),
      orderBy: { createdAt: 'asc' },
      select: {
        id: true,
        instagramHandle: true,
        firstName: true,
        lastName: true,
        preferredName: true,
        shareFirstName: true,
        name: true,
        avatarUrl: true,
        profilePhotoUrl: true,
        createdAt: true,
        _count: { select: { eventsSignedUp: true, pushTokens: true } }
      }
    });
    return {
      event,
      members: members.map((m) => ({
        id: m.id,
        name: getDisplayName(m),
        avatarUrl: m.avatarUrl || null,
        referenceThumbUrl: photoSrc(m.profilePhotoUrl, 'thumb'),
        memberSince: m.createdAt,
        eventsSignedUp: m._count.eventsSignedUp,
        hasApp: m._count.pushTokens > 0
      }))
    };
  },
  { auth: 'admin' }
);
