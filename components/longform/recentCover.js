import prisma from '@/lib/prisma';
import { coverForEvent } from '@/lib/covers';
import { REAL_NIGHT } from '@/lib/testNights';

// The cover band for a reading page: the most recent real night that has
// already happened and has a cover of its own (a past night never borrows one,
// lib/covers.js). Null (the night-time placeholder) when there isn't one or
// the database is down.
export async function recentNightCover() {
  try {
    const event = await prisma.event.findFirst({
      where: { published: true, ...REAL_NIGHT, startTime: { lt: new Date() }, coverImageUrl: { not: null } },
      orderBy: { startTime: 'desc' },
      select: { id: true, slug: true, title: true, location: true, startTime: true, coverImageUrl: true, coverFocus: true, featuredPhotoIds: true }
    });
    if (!event) return { cover: null, seed: 'reading' };
    return { cover: await coverForEvent(event, { prisma }), seed: event.id };
  } catch (error) {
    console.error('Failed to load a cover for a reading page', error);
    return { cover: null, seed: 'reading' };
  }
}
