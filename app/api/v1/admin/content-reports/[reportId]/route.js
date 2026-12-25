import { z } from 'zod';
import prisma from '@/lib/prisma';
import { v1, ApiError } from '@/lib/apiV1';
import { lockPicture, takeReports } from '@/lib/lockedPictures';
import { fullName } from '@/lib/heldPhotos';
import { UNDER_18 } from '@/lib/reportReasons';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const schema = z.object({ action: z.enum(['resolve', 'dismiss', 'lock']) });

// An admin deals with a member, photo or group report: "resolve" (dealt
// with), "dismiss" (nothing to do), or "lock": someone in the photo, profile
// photo or group picture may be under 18, so it's hidden from everyone and kept
// (lib/lockedPictures.js). That can't be undone. The open reports about it go
// with it, until the authorities' reference is saved.
export const POST = v1(
  async ({ request, params, user }) => {
    const { action } = schema.parse(await request.json().catch(() => ({})));
    const about = await prisma.contentReport.findUnique({ where: { id: params.reportId }, select: { id: true, kind: true, targetId: true, eventId: true, reason: true, heldPhotoId: true, status: true, reporterId: true, createdAt: true } });
    if (!about) throw new ApiError('Report not found.', 404);
    if (action === 'lock') {
      const reporter = about.reporterId ? await prisma.user.findUnique({ where: { id: about.reporterId }, select: { firstName: true, lastName: true, name: true, instagramHandle: true } }) : null;
      const reason = `${UNDER_18} (an admin, after ${reporter ? fullName(reporter) : 'a removed member'} reported it${about.reason ? `: “${about.reason}”` : ''})`;
      const { held, why, finished } = await lockPicture({ kind: about.kind, targetId: about.targetId, eventId: about.eventId, by: user.id, reason, reportedAt: about.createdAt });
      if (!held) throw new ApiError(why, 409);
      await takeReports(held, about);
      await finished;
      return { report: { id: about.id, status: about.status }, locked: true };
    }
    if (about.heldPhotoId) throw new ApiError('This photo is locked, because someone in it may be under 18. See “Locked photos” for what to do.', 409);
    const report = await prisma.contentReport
      .update({
        where: { id: params.reportId },
        data: { status: action === 'resolve' ? 'ACTIONED' : 'DISMISSED', resolvedAt: new Date() },
        select: { id: true, status: true }
      })
      .catch(() => null);
    if (!report) throw new ApiError('Report not found.', 404);
    return { report };
  },
  { auth: 'admin' }
);
