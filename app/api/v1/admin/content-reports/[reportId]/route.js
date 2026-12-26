import { z } from 'zod';
import prisma from '@/lib/prisma';
import { v1, ApiError } from '@/lib/apiV1';
import { LOCKED, holdPicture, putPictureBack, takeReports } from '@/lib/heldPictures';
import { evenIfTheyLeave } from '@/lib/analytics/afterReply';
import { dismissReports, fullName } from '@/lib/heldPhotos';
import { BY_AN_ADMIN, hidesPicture } from '@/lib/reportReasons';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const schema = z.object({ action: z.enum(['resolve', 'dismiss', 'remove', 'lock']) });

// An admin deals with a member, photo or group report. If the picture it's
// about is hidden (lib/heldPictures.js), nobody needs to look at it for any of
// these:
//   resolve  dealt with. A hidden picture stays hidden for good.
//   dismiss  nothing wrong. A hidden picture is put back.
//   remove   the picture is hidden for good, also if it had been put back.
//   lock     someone in it may be under 18, so it's hidden and kept, and nobody
//            can open it. Its reports stay with it until the authorities'
//            reference is saved, or it's put back because that was a mistake
//            (app/api/admin/held-photos/[id]).
// Every open report about the same picture is dealt with together.
export const POST = v1(
  async ({ request, params, user }) => {
    const { action } = schema.parse(await request.json().catch(() => ({})));
    return evenIfTheyLeave(() => deal({ action, reportId: params.reportId, user }));
  },
  { auth: 'admin' }
);

async function deal({ action, reportId, user }) {
  const about = await prisma.contentReport.findUnique({ where: { id: reportId }, select: { id: true, kind: true, targetId: true, eventId: true, reason: true, heldPhotoId: true, status: true, reporterId: true, againById: true, createdAt: true } });
  if (!about) throw new ApiError('Report not found.', 404);
  const reporterId = about.reporterId || about.againById;
  const held = about.heldPhotoId ? await prisma.heldPhoto.findUnique({ where: { id: about.heldPhotoId } }) : null;
  const picture = { kind: about.kind, targetId: about.targetId, eventId: about.eventId, reportedAt: about.createdAt, about: held };
  if (action === 'lock') {
    const reporter = reporterId ? await prisma.user.findUnique({ where: { id: reporterId }, select: { firstName: true, lastName: true, name: true, instagramHandle: true } }) : null;
    const reason = `${BY_AN_ADMIN}, after ${reporter ? fullName(reporter) : 'a removed member'} reported it${about.reason ? `: “${about.reason}”` : ''})`;
    const { held: locked, why, finished } = await holdPicture({ ...picture, by: user.id, reason, lock: true });
    if (!locked) throw new ApiError(why, 409);
    // One about how they behave is still to be dealt with.
    if (hidesPicture(about.kind, about.reason)) await takeReports(locked, about);
    await finished;
    return { report: { id: about.id, status: about.status }, locked: true };
  }
  if (held?.lockedAt) throw new ApiError(LOCKED, 409);
  if (action === 'dismiss' && held) {
    const decided = await prisma.contentReport.findMany({ where: { heldPhotoId: held.id, status: 'OPEN' }, select: { id: true, reason: true } });
    const why = await putPictureBack(held).catch((error) => {
      console.error(`Couldn’t put picture ${held.id} back`, error?.message || error);
      throw new ApiError('We couldn’t put it back just now, so it’s still hidden. Try again in a few minutes.', 502);
    });
    if (why) throw new ApiError(why, 409);
    await dismissReports(prisma.contentReport, decided);
    return { report: { id: about.id, status: 'DISMISSED' } };
  }
  if (action === 'remove' && !held) throw new ApiError('There’s no hidden photo with this report.', 409);
  // Dealt with, and it's hidden: that's decided too.
  if (action === 'remove' || (action === 'resolve' && held && !held.releasedAt)) {
    const { held: now, why, finished } = await holdPicture({ ...picture, by: reporterId, reason: about.reason, forGood: true });
    if (!now) throw new ApiError(why, 409);
    if (now.lockedAt) throw new ApiError(LOCKED, 409); // at this very moment: its reports stay
    await finished;
  }
  const status = action === 'dismiss' ? 'DISMISSED' : 'ACTIONED';
  await prisma.contentReport.updateMany({ where: held ? { heldPhotoId: held.id, status: 'OPEN' } : { id: about.id }, data: { status, resolvedAt: new Date() } });
  return { report: { id: about.id, status } };
}
