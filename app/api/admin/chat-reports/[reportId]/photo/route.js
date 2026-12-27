import prisma from '@/lib/prisma';
import { requireAuth } from '@/lib/auth';
import { canLookAt, heldPhotoFor } from '@/lib/heldPhotos';
import { pinstripeRefId } from '@/lib/memberPhotoRef';
import { memberPhotoFileUrl } from '@/lib/pinstripeMedia';
import { isUnder18 } from '@/lib/reportReasons';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

// The photo in an open report, for an admin who has chosen to look (never
// loaded by itself). Who looked, and when, is kept. Refused for good once
// anyone has said someone in it may be under 18, a mistake or not.
export async function GET(request, props) {
  const params = await props.params;
  const session = await requireAuth('ADMIN');
  if (session instanceof Response) return session;

  const report = await prisma.chatReport.findUnique({
    where: { id: params.reportId },
    select: { status: true, message: { select: { imageUrl: true, reports: { select: { reason: true } } } } }
  });
  const photoId = report?.status === 'OPEN' ? pinstripeRefId(report.message.imageUrl) : null;
  if (!photoId) return new Response('Not found', { status: 404 });
  if (report.message.reports.some((r) => isUnder18(r.reason))) return new Response('Locked', { status: 403 });
  if (!(await canLookAt(report.message.imageUrl))) return new Response('Locked', { status: 403 });
  const held = await heldPhotoFor(report.message.imageUrl);
  if (held) await prisma.heldPhoto.update({ where: { id: held.id }, data: { viewedAt: new Date(), viewedById: session.user.id } });

  const upstream = await fetch(memberPhotoFileUrl(photoId, 'display', 60), { cache: 'no-store' });
  if (!upstream.ok) return new Response('Photo unavailable', { status: 502 });
  return new Response(upstream.body, {
    headers: {
      'Content-Type': upstream.headers.get('content-type') || 'image/jpeg',
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff'
    }
  });
}
