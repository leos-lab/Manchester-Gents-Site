// Nights for the photo pages: which galleries to curate and which nights a
// photo can become the cover of. For admins only: each night comes with a pass
// to its gallery.
import prisma from './prisma';
import { coversForEvents } from './covers';
import { getPinstripeEventSlug } from './pinstripe';
import { galleryPass } from './galleryPass';

const SELECT = {
  id: true,
  slug: true,
  title: true,
  location: true,
  startTime: true,
  published: true,
  galleryUrl: true,
  coverImageUrl: true,
  coverFocus: true,
  featuredPhotoIds: true
};

export async function photoNights({ now = new Date() } = {}) {
  const [upcoming, past] = await Promise.all([
    prisma.event.findMany({ where: { startTime: { gte: now } }, orderBy: { startTime: 'asc' }, take: 4, select: SELECT }),
    prisma.event.findMany({ where: { startTime: { lt: now } }, orderBy: { startTime: 'desc' }, select: SELECT })
  ]);
  const covers = await coversForEvents([...upcoming, ...past]);
  const shape = (e) => ({
    id: e.id,
    slug: e.slug,
    title: e.title,
    startTime: e.startTime.toISOString(),
    gallerySlug: getPinstripeEventSlug(e),
    galleryPass: galleryPass(getPinstripeEventSlug(e)),
    featuredPhotoIds: e.featuredPhotoIds || [],
    coverImageUrl: e.coverImageUrl || null,
    cover: covers.get(e.id) || null
  });
  return {
    // Past nights first (that's where the photos are), then what's coming.
    nights: [...past.map(shape), ...upcoming.slice(0, 2).map(shape)],
    coverTargets: [...upcoming, ...past.slice(0, 6)].map((e) => ({
      id: e.id,
      title: e.title,
      startTime: e.startTime.toISOString(),
      coverImageUrl: e.coverImageUrl || null
    }))
  };
}
