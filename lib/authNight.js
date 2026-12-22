// The night beside the sign-in, join and password forms: the night of the
// moment (lib/tonight.js currentNight) with its cover and sentence. With no
// night in play, the cover of the most recent past night and no sentence (the
// page says something plain instead). Test nights never lead. Never throws: a database hiccup gives
// the night-time placeholder.
import prisma from '@/lib/prisma';
import { coverForEvent } from '@/lib/covers';
import { currentNight, nightSentence } from '@/lib/tonight';
import { REAL_NIGHT } from '@/lib/testNights';

const DAY = 86_400_000;

const EVENT_SELECT = {
  id: true,
  slug: true,
  title: true,
  location: true,
  startTime: true,
  createdAt: true,
  coverImageUrl: true,
  coverFocus: true,
  featuredPhotoIds: true
};

// { event, phase, cover, sentence } or, with no night in play,
// { event: null, phase: null, cover, sentence: null }.
export async function getAuthNight(now = new Date()) {
  try {
    // A night stays "after" for up to four days; nothing is announced much
    // more than a season ahead.
    const events = await prisma.event.findMany({
      where: {
        published: true,
        ...REAL_NIGHT,
        startTime: { gte: new Date(now.getTime() - 5 * DAY), lte: new Date(now.getTime() + 180 * DAY) }
      },
      orderBy: { startTime: 'asc' },
      take: 12,
      select: EVENT_SELECT
    });
    const night = currentNight(events, now);
    if (night) {
      const cover = await coverForEvent(night.event, { prisma });
      const said = nightSentence(night.event, now);
      return { event: night.event, phase: night.phase, cover, sentence: said?.sentence || null, seed: night.event.id };
    }

    const last = await prisma.event.findFirst({
      where: { published: true, ...REAL_NIGHT, startTime: { lt: now }, coverImageUrl: { not: null } },
      orderBy: { startTime: 'desc' },
      select: EVENT_SELECT
    });
    return { event: null, phase: null, cover: last ? await coverForEvent(last, { prisma }) : null, sentence: null, seed: last?.id };
  } catch (error) {
    console.error('Failed to load the night for the sign-in pages', error);
    return { event: null, phase: null, cover: null, sentence: null, seed: null };
  }
}

// The big sentence and the line under it, for each page.
//   page: 'login' | 'register' | 'password' | 'email'
export function authNightWords(night, page) {
  if (page === 'register') {
    return {
      sentence: 'Join the club.',
      sub: 'A quarterly suited social, with a chat for each night and the photos afterwards. Joining takes about three minutes.'
    };
  }
  if (page === 'email') {
    return { sentence: 'Nearly there.', sub: 'Confirm your email address, then come and say hello.' };
  }
  const phase = night?.sentence ? night.phase : null;
  if (page === 'password') {
    if (!phase) return { sentence: 'Back in a minute.', sub: 'Set a new password and you’re straight back to the nights and the chats.' };
    return {
      sentence: night.sentence,
      sub:
        phase === 'after'
          ? 'Sign back in to find yourself in the photos.'
          : phase === 'tonight'
            ? 'Set a new password and you’ll be back in before the doors open.'
            : 'Set a new password and you’re straight back in.'
    };
  }
  if (!phase) return { sentence: 'Good to see you again.', sub: 'Sign in to see what’s on and say hello in the chat.' };
  return {
    sentence: night.sentence,
    sub: phase === 'after' ? 'Sign back in to find yourself in the photos.' : 'Sign in to see who’s coming and say hello in the chat.'
  };
}
