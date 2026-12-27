import { z } from 'zod';
import prisma from '@/lib/prisma';
import { v1, ApiError } from '@/lib/apiV1';
import { ADMIN_MEMBER_SELECT, toAdminMember } from '@/lib/adminMembers';
import { profileLockedAt } from '@/lib/heldPhotos';
import { agreedToGuidelines } from '@/lib/guidelinesVersion';
import { personFor } from '@/lib/adminData';
import { PAYMENT_SELECT, boxFor, isPlaceHeld } from '@/lib/under18';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

// One member for admins, with every event they've signed up to. Edit names
// and contact details with PATCH /api/admin/members/:id; the role and app
// access with PATCH here; ban or unban from chat with POST / DELETE …/chat-ban.
export const GET = v1(
  async ({ params }) => {
    const user = await prisma.user.findUnique({
      where: { id: params.userId },
      select: {
        ...ADMIN_MEMBER_SELECT,
        bio: true,
        termsAgreed: true,
        termsSignedAt: true,
        guidelinesVersion: true,
        guidelinesAgreedAt: true,
        photoNoticeAgreedAt: true,
        supporter: PAYMENT_SELECT,
        eventsSignedUp: {
          orderBy: { event: { startTime: 'desc' } },
          select: {
            status: true,
            checkedInAt: true,
            specialRequests: true,
            event: { select: { id: true, title: true, startTime: true, endTime: true } }
          }
        }
      }
    });
    if (!user) throw new ApiError('Member not found.', 404);
    return {
      member: toAdminMember(user, {
        bio: user.bio || null,
        // To the community guidelines as they are now; then the first time they
        // ever agreed, and when they agreed to the latest version.
        termsAgreed: agreedToGuidelines(user),
        termsSignedAt: user.termsSignedAt,
        guidelinesAgreedAt: user.guidelinesAgreedAt,
        photoNoticeAgreedAt: user.photoNoticeAgreedAt,
        // Their profile photo was locked (lib/heldPictures.js): a reference
        // photo from before then shows blank.
        photoLockedAt: await profileLockedAt(user.id),
        // They've said they're under 18: what the app's page shows, in words.
        under18: boxFor(user, personFor(user).firstName)
      }),
      events: user.eventsSignedUp.map(({ checkedInAt, event: { endTime, ...event }, ...s }) => ({
        ...event,
        ...s,
        held: isPlaceHeld({ ...s, checkedInAt, event: { ...event, endTime } }, user.under18At)
      }))
    };
  },
  { auth: 'admin' }
);

const patchSchema = z
  .object({
    // Make a member an admin, or an admin a member again.
    role: z.enum(['ADMIN', 'MEMBER']).optional(),
    // App (beta) access on dev and UAT: true approves, false takes it away.
    appAccess: z.boolean().optional()
  })
  .refine((body) => body.role !== undefined || body.appAccess !== undefined, { message: 'Nothing to change.' });

// PATCH { role?: 'ADMIN' | 'MEMBER', appAccess?: boolean } → { member }
// An admin can't remove their own admin role, and the last admin can't be
// made a member.
export const PATCH = v1(
  async ({ request, params, user }) => {
    const body = patchSchema.parse(await request.json().catch(() => ({})));
    const target = await prisma.user.findUnique({
      where: { id: params.userId },
      select: { id: true, role: true, isPlaceholder: true, betaApprovedAt: true }
    });
    if (!target) throw new ApiError('Member not found.', 404);

    const data = {};
    if (body.role && body.role !== target.role) {
      if (body.role === 'MEMBER') {
        if (target.id === user.id) throw new ApiError('You can’t remove your own admin role. Ask another admin.', 409);
        const admins = await prisma.user.count({ where: { role: 'ADMIN' } });
        if (admins <= 1) throw new ApiError('He’s the only admin, so someone else has to be made an admin first.', 409);
      } else if (target.isPlaceholder) {
        throw new ApiError('Placeholder profiles can’t be admins. He needs to sign up first.', 409);
      }
      data.role = body.role;
    }
    if (body.appAccess !== undefined) {
      data.betaApprovedAt = body.appAccess ? target.betaApprovedAt || new Date() : null;
    }

    const updated = Object.keys(data).length
      ? await prisma.user.update({ where: { id: target.id }, data, select: { ...ADMIN_MEMBER_SELECT, betaApprovedAt: true } })
      : await prisma.user.findUnique({ where: { id: target.id }, select: { ...ADMIN_MEMBER_SELECT, betaApprovedAt: true } });
    if (body.appAccess === false) {
      // Taking access away also closes any request still waiting.
      await prisma.betaRequest.updateMany({
        where: { userId: target.id, status: 'PENDING' },
        data: { status: 'DECLINED', decidedAt: new Date() }
      });
    }
    return { member: toAdminMember(updated, { betaApprovedAt: updated.betaApprovedAt }) };
  },
  { auth: 'admin' }
);
