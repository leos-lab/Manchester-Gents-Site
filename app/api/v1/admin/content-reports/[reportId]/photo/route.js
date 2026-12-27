import prisma from '@/lib/prisma';
import { requireAuth } from '@/lib/auth';
import { wasLocked } from '@/lib/heldPhotos';
import { pinstripeRefId } from '@/lib/memberPhotoRef';
import { memberPhotoFileUrl } from '@/lib/pinstripeMedia';
import { isUnder18 } from '@/lib/reportReasons';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

// The hidden picture an open report is about, for an admin who has chosen to
// look (never loaded by itself), as for a chat photo
// (app/api/admin/chat-reports/[reportId]/photo). Who looked, and when, is kept.
// Refused for good once anyone has said someone in it may be under 18, a mistake
// or not.
export async function GET(request, props) {
  const params = await props.params;
  const session = await requireAuth('ADMIN');
  if (session instanceof Response) return session;

  const report = await prisma.contentReport.findUnique({ where: { id: params.reportId }, select: { kind: true, targetId: true, status: true, heldPhotoId: true } });
  const held = report?.status === 'OPEN' && report.heldPhotoId ? await prisma.heldPhoto.findUnique({ where: { id: report.heldPhotoId } }) : null;
  if (!held || held.releasedAt) return new Response('Not found', { status: 404 });
  const reports = await prisma.contentReport.findMany({ where: { OR: [{ heldPhotoId: held.id }, { kind: report.kind, targetId: report.targetId, heldPhotoId: null }] }, select: { reason: true } });
  if ((await wasLocked(held)) || reports.some((r) => isUnder18(r.reason))) return new Response('Locked', { status: 403 });
  const photoId = pinstripeRefId(held.keptRef);
  if (!photoId) return new Response('Not found', { status: 404 });
  await prisma.heldPhoto.update({ where: { id: held.id }, data: { viewedAt: new Date(), viewedById: session.user.id } });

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
