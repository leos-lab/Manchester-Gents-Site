import { z } from 'zod';
import prisma from '@/lib/prisma';
import { v1, ApiError } from '@/lib/apiV1';
import { holdPicture, putPictureBack, takeReports } from '@/lib/heldPictures';
import { fullName } from '@/lib/heldPhotos';
import { UNDER_18 } from '@/lib/reportReasons';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const schema = z.object({ action: z.enum(['resolve', 'dismiss', 'remove', 'lock']) });

// An admin deals with a member, photo or group report. If the picture it's
// about is hidden (lib/heldPictures.js), nobody needs to look at it for any of
// these:
//   resolve  dealt with. A hidden picture stays hidden.
//   dismiss  nothing wrong. A hidden picture is put back.
//   remove   the picture is hidden for good, also if it had been put back.
//   lock     someone in it may be under 18, so it's hidden and kept, and nobody
//            can open it. That can't be undone. Its reports stay with it until
//            the authorities' reference is saved.
// Every open report about the same picture is dealt with together.
export const POST = v1(
  async ({ request, params, user }) => {
    const { action } = schema.parse(await request.json().catch(() => ({})));
    const about = await prisma.contentReport.findUnique({ where: { id: params.reportId }, select: { id: true, kind: true, targetId: true, eventId: true, reason: true, heldPhotoId: true, status: true, reporterId: true, createdAt: true } });
    if (!about) throw new ApiError('Report not found.', 404);
    const held = about.heldPhotoId ? await prisma.heldPhoto.findUnique({ where: { id: about.heldPhotoId } }) : null;
    const picture = { kind: about.kind, targetId: about.targetId, eventId: about.eventId, reportedAt: about.createdAt, about: held };
    if (action === 'lock') {
      const reporter = about.reporterId ? await prisma.user.findUnique({ where: { id: about.reporterId }, select: { firstName: true, lastName: true, name: true, instagramHandle: true } }) : null;
      const reason = `${UNDER_18} (an admin, after ${reporter ? fullName(reporter) : 'a removed member'} reported it${about.reason ? `: “${about.reason}”` : ''})`;
      const { held: locked, why, finished } = await holdPicture({ ...picture, by: user.id, reason, lock: true });
      if (!locked) throw new ApiError(why, 409);
      await takeReports(locked, about);
      await finished;
      return { report: { id: about.id, status: about.status }, locked: true };
    }
    if (held?.lockedAt) throw new ApiError('This photo is locked, because someone in it may be under 18. See “Locked photos” for what to do.', 409);
    if (action === 'dismiss' && held) {
      const why = await putPictureBack(held).catch((error) => {
        console.error(`Couldn’t put picture ${held.id} back`, error?.message || error);
        throw new ApiError('We couldn’t put it back just now, so it’s still hidden. Try again in a few minutes.', 502);
      });
      if (why) throw new ApiError(why, 409);
    }
    if (action === 'remove') {
      if (!held) throw new ApiError('There’s no hidden photo with this report.', 409);
      const { hidden, why, finished } = await holdPicture({ ...picture, by: about.reporterId, reason: about.reason, again: true });
      if (!hidden) throw new ApiError(why, 409);
      await finished;
    }
    const status = action === 'dismiss' ? 'DISMISSED' : 'ACTIONED';
    await prisma.contentReport.updateMany({ where: held ? { heldPhotoId: held.id, status: 'OPEN' } : { id: about.id }, data: { status, resolvedAt: new Date() } });
    return { report: { id: about.id, status } };
  },
  { auth: 'admin' }
);
