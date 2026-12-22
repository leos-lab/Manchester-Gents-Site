import prisma from '@/lib/prisma';
import { v1, ApiError } from '@/lib/apiV1';
import { getPinstripeAssetsSlug, getPinstripeEventSlug } from '@/lib/pinstripe';
import { galleryPass } from '@/lib/galleryPass';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

// A new pass for a night's gallery (drafts too), for admin pages and screens
// left open until theirs ran out. ?assets=1: its promo gallery, the only one
// they upload to.
export const GET = v1(
  async ({ request, params, user }) => {
    const assets = new URL(request.url).searchParams.get('assets') === '1';
    const event = await prisma.event.findUnique({ where: { id: params.eventId }, select: { slug: true, galleryUrl: true } });
    if (!event) throw new ApiError('Event not found.', 404);
    const eventSlug = assets ? getPinstripeAssetsSlug(event) : getPinstripeEventSlug(event);
    return { gallery: { eventSlug, pass: galleryPass(eventSlug, { upload: assets && user.emailVerified }) } };
  },
  { auth: 'admin' }
);
