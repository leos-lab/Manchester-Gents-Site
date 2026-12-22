import prisma from '@/lib/prisma';
import { v1, ApiError } from '@/lib/apiV1';
import { getDisplayName } from '@/lib/displayName';
import { getPinstripeAssetsSlug, getPinstripeEventSlug, PINSTRIPE_SITE_SLUG } from '@/lib/pinstripe';
import { ensureGallery } from '@/lib/pinstripeMedia';
import { galleryPass } from '@/lib/galleryPass';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

// Tells the app which Pinstripe gallery belongs to an event. The app then lists
// photos and uploads straight to Pinstripe, exactly as the website does.
// ?assets=1 (admins only): the event's private "Event assets" gallery instead.
// `pass` goes with each request to Pinstripe. It lasts about 12 hours: ask here
// again for a new one (mobile/src/lib/passFetch.js).
export const GET = v1(async ({ request, params, user }) => {
  const assets = new URL(request.url).searchParams.get('assets') === '1';
  if (assets && user.role !== 'ADMIN') throw new ApiError('Only admins can open event assets.', 403);
  const apiBase = (process.env.NEXT_PUBLIC_PINSTRIPE_API_URL || '').replace(/\/+$/, '');
  if (!apiBase) throw new ApiError('Photo gallery is not configured.', 503);
  const [event, me] = await Promise.all([
    prisma.event.findFirst({
      where: { id: params.eventId, published: true },
      select: { id: true, slug: true, title: true, startTime: true, galleryUrl: true }
    }),
    prisma.user.findUnique({
      where: { id: user.id },
      select: { firstName: true, lastName: true, preferredName: true, shareFirstName: true, name: true, instagramHandle: true }
    })
  ]);
  if (!event) throw new ApiError('Event not found.', 404);
  const eventSlug = assets ? getPinstripeAssetsSlug(event) : getPinstripeEventSlug(event);
  const eventTitle = assets ? `${event.title} promo photos` : event.title;
  await ensureGallery(eventSlug, { title: eventTitle, date: event.startTime });
  const handle = me?.instagramHandle ? ` @${me.instagramHandle}` : '';
  return {
    gallery: {
      apiBase,
      siteSlug: PINSTRIPE_SITE_SLUG,
      eventId: event.id,
      eventSlug,
      pass: galleryPass(eventSlug, { upload: true }),
      eventTitle,
      assets,
      eventDate: event.startTime.toISOString().slice(0, 10),
      // Pre-filled in the app instead of asking "who is uploading?" each time.
      uploaderName: `${getDisplayName(me || {})}${handle}`.trim(),
      canDelete: user.role === 'ADMIN'
    }
  };
}, { emailCheck: true });
