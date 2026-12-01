import prisma from '@/lib/prisma';
import { coverForEvent } from '@/lib/covers';
import { currentNight, nightSentence } from '@/lib/tonight';
import { REAL_NIGHT } from '@/lib/testNights';

const DAY = 86_400_000;

// The night the phone on the Get the app pages shows: the current one (as on
// the home page), its cover and its sentence. Null when there's no night to
// show or the database is unavailable.
export async function phoneNight(now = new Date()) {
  try {
    const events = await prisma.event.findMany({
      where: { published: true, ...REAL_NIGHT, startTime: { gte: new Date(now.getTime() - 5 * DAY) } },
      orderBy: { startTime: 'asc' },
      take: 12,
      select: {
        id: true,
        slug: true,
        title: true,
        location: true,
        startTime: true,
        createdAt: true,
        coverImageUrl: true,
        coverFocus: true,
        featuredPhotoIds: true
      }
    });
    const current = currentNight(events, now);
    if (!current) return null;
    const said = nightSentence(current.event, now);
    if (!said) return null;
    return {
      id: current.event.id,
      phase: current.phase,
      sentence: said.sentence,
      sub: said.sub,
      cover: await coverForEvent(current.event, { prisma })
    };
  } catch (error) {
    console.error('Failed to load the night for the Get the app page', error);
    return null;
  }
}
