// What the "what's new" story shows that's the member's own, on the website
// (components/story/WhatsNew.js) and in the app (GET /api/v1/me/whats-new).
// The app gets this as it is, so nothing here is ever about supporting the
// club. Each part is worked out alone: if one fails, the story shows a
// stand-in for it.
import prisma from './prisma';
import { initialOf } from '@/components/ui/Avatar';
import { galleryPhotos } from '@/app/events/_lib/nights';
import { getDisplayName } from './displayName';
import { gentsMetCounts } from './memberNights';
import { PUBLIC_MEMBER_SELECT, toPublicMember } from './publicProfile';
import { REAL_NIGHT } from './testNights';
import { currentNight, nightSentence } from './tonight';

// They joined on this site: they said they were 18 or over as they signed up.
// The old site never asked, so its members say so the first time they come in
// (the story, storyDue in lib/sessionVersion.js), long after they joined.
const SIGNING_UP_MS = 3_600_000;
export const isNewMember = (user) => Boolean(user?.ageConfirmedAt) && user.ageConfirmedAt - user.createdAt < SIGNING_UP_MS;

const DAY = 86_400_000;
const FACES = 8;
const PHOTOS = 5;
const PHOTOS_WAIT_MS = 3000;

const orElse = (fallback) => (error) => {
  console.error('What’s new: a part couldn’t be loaded', error?.code || error?.message || error);
  return fallback;
};

// The next night, as the site's covers put it, or null if none is announced.
async function nextNight(firstName, now) {
  const events = await prisma.event.findMany({
    where: { published: true, ...REAL_NIGHT, startTime: { gte: now, lte: new Date(now.getTime() + 180 * DAY) } },
    orderBy: { startTime: 'asc' },
    take: 6,
    select: { id: true, title: true, location: true, startTime: true, createdAt: true }
  });
  const night = currentNight(events, now);
  const said = night && nightSentence(night.event, now, { firstName });
  return said ? { sentence: said.sentence, sub: said.sub } : null;
}

// The people they've shared most nights with.
async function facesMet(userId, now) {
  const met = await gentsMetCounts(userId, { now });
  const ids = [...met.entries()].sort((a, b) => b[1] - a[1]).slice(0, FACES).map(([id]) => id);
  if (!ids.length) return [];
  const users = await prisma.user.findMany({ where: { id: { in: ids } }, select: PUBLIC_MEMBER_SELECT });
  const byId = new Map(users.map((user) => [user.id, toPublicMember(user)]));
  return ids
    .map((id) => byId.get(id))
    .filter(Boolean)
    .map(({ name, avatarUrl }) => ({ initial: initialOf(name), avatarUrl: avatarUrl || null }));
}

// Five photos from the newest night that has them, or none.
async function latestPhotos(now) {
  const nights = await prisma.event.findMany({
    where: { published: true, ...REAL_NIGHT, startTime: { lt: now } },
    orderBy: { startTime: 'desc' },
    take: 3,
    select: { id: true, slug: true, title: true, startTime: true, featuredPhotoIds: true }
  });
  const galleries = await Promise.all(nights.map((night) => galleryPhotos(night, PHOTOS)));
  const full = galleries.find(({ photos }) => photos.length === PHOTOS);
  return full ? full.photos.map((photo) => photo.src) : [];
}

function within(promise, ms, fallback) {
  let timer;
  const late = new Promise((resolve) => {
    timer = setTimeout(() => resolve(fallback), ms);
  });
  return Promise.race([promise, late]).finally(() => clearTimeout(timer));
}

// { firstName, initial, night: { sentence, sub } | null,
//   met: [{ initial, avatarUrl }], photos: [url] }
//   firstName  what the story calls them: their preferred name, else their first
//   initial    the letter members see for them until they add a photo
export async function whatsNewStory(userId, now = new Date()) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { firstName: true, lastName: true, preferredName: true, shareFirstName: true, name: true, instagramHandle: true }
  });
  const firstName = user?.preferredName?.trim() || user?.firstName?.trim() || null;
  const [night, met, photos] = await Promise.all([
    nextNight(firstName, now).catch(orElse(null)),
    facesMet(userId, now).catch(orElse([])),
    within(latestPhotos(now).catch(orElse([])), PHOTOS_WAIT_MS, [])
  ]);
  return { firstName, initial: initialOf(getDisplayName(user)), night, met, photos };
}
