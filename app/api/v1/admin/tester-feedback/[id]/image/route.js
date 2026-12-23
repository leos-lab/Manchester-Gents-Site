import prisma from '@/lib/prisma';
import { v1 } from '@/lib/apiV1';
import { pinstripeRefId } from '@/lib/memberPhotoRef';
import { memberPhotoFileUrl } from '@/lib/pinstripeMedia';
import { requireTestSite } from '@/lib/testers';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

// The screenshot sent with a piece of tester feedback. Admins only.
export const GET = v1(
  async ({ request, params }) => {
    requireTestSite(request);
    const feedback = await prisma.betaFeedback.findUnique({ where: { id: params.id }, select: { screenshotRef: true } });
    const photoId = pinstripeRefId(feedback?.screenshotRef);
    if (!photoId) return new Response('Not found', { status: 404 });
    const upstream = await fetch(memberPhotoFileUrl(photoId, 'display', 60), { cache: 'no-store' });
    if (!upstream.ok) return new Response('Screenshot unavailable', { status: 502 });
    return new Response(upstream.body, {
      headers: { 'Content-Type': upstream.headers.get('content-type') || 'image/jpeg', 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' }
    });
  },
  { auth: 'admin' }
);
