import prisma from './prisma';
import { getPinstripeEventSlug } from './pinstripe';
import { galleryPass } from './galleryPass';

// Past events whose galleries admins pick photos from, newest first.
// For admins only: each comes with a pass to its gallery.
export async function galleryEvents() {
  const events = await prisma.event.findMany({
    where: { startTime: { lt: new Date() } },
    orderBy: { startTime: 'desc' },
    select: { id: true, slug: true, title: true, galleryUrl: true, featuredPhotoIds: true }
  });
  return events.map((e) => {
    const gallerySlug = getPinstripeEventSlug(e);
    return { id: e.id, title: e.title, gallerySlug, galleryPass: galleryPass(gallerySlug), featuredPhotoIds: e.featuredPhotoIds };
  });
}
