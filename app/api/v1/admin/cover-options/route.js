import prisma from '@/lib/prisma';
import { v1 } from '@/lib/apiV1';
import { normaliseLocation } from '@/lib/covers';
import { venueShortName } from '@/lib/tonight';
import { getPinstripeEventSlug, getPinstripeAssetsSlug, PINSTRIPE_SITE_SLUG } from '@/lib/pinstripe';
import { ensureGallery } from '@/lib/pinstripeMedia';
import { galleryPass } from '@/lib/galleryPass';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

// Where a night's cover can come from (the night editor's cover picker):
//   thisNight   the night's own gallery and its promo (assets) gallery
//   venueNights earlier nights at the same venue (venue compared loosely, as
//               lib/covers.js does), newest first, with their galleries
// Each gallery comes with its pass (lib/galleryPass.js); cover photos are
// uploaded to the promo gallery only.
// GET ?eventId=…&location=…&before=ISO (location and before default to the night's).
export const GET = v1(
  async ({ request, user }) => {
    const params = new URL(request.url).searchParams;
    const eventId = params.get('eventId') || null;
    const event = eventId
      ? await prisma.event.findUnique({
          where: { id: eventId },
          select: { id: true, slug: true, title: true, galleryUrl: true, location: true, startTime: true }
        })
      : null;
    const location = params.get('location') ?? event?.location ?? '';
    const beforeParam = params.get('before');
    const before = beforeParam && !Number.isNaN(Date.parse(beforeParam)) ? new Date(beforeParam) : event?.startTime || new Date();

    const venue = normaliseLocation(location);
    const short = venueShortName(location);
    let venueNights = [];
    if (venue && short) {
      const candidates = await prisma.event.findMany({
        where: {
          id: event ? { not: event.id } : undefined,
          startTime: { lt: before },
          location: { startsWith: short, mode: 'insensitive' }
        },
        orderBy: { startTime: 'desc' },
        take: 20,
        select: { id: true, slug: true, title: true, galleryUrl: true, location: true, startTime: true, coverImageUrl: true }
      });
      venueNights = candidates
        .filter((c) => normaliseLocation(c.location) === venue)
        .slice(0, 6)
        .map((c) => ({
          id: c.id,
          title: c.title,
          startTime: c.startTime,
          coverImageUrl: c.coverImageUrl,
          gallerySlug: getPinstripeEventSlug(c),
          galleryPass: galleryPass(getPinstripeEventSlug(c))
        }));
    }
    // Cover photos are uploaded to the promo gallery.
    if (event) await ensureGallery(getPinstripeAssetsSlug(event), { title: `${event.title} promo photos`, date: event.startTime });
    return {
      // Where to load the galleries from (drafts have no public gallery route yet).
      apiBase: (process.env.NEXT_PUBLIC_PINSTRIPE_API_URL || '').replace(/\/+$/, '') || null,
      siteSlug: PINSTRIPE_SITE_SLUG || null,
      thisNight: event
        ? {
            id: event.id,
            title: event.title,
            gallerySlug: getPinstripeEventSlug(event),
            galleryPass: galleryPass(getPinstripeEventSlug(event)),
            assetsSlug: getPinstripeAssetsSlug(event),
            assetsPass: galleryPass(getPinstripeAssetsSlug(event), { upload: user.emailVerified })
          }
        : null,
      venueNights
    };
  },
  { auth: 'admin' }
);
