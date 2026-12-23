import { keepHeldPhotos } from '@/lib/heldPhotos';
import { z } from 'zod';
import prisma from '@/lib/prisma';
import { notifyChat } from '@/lib/chatNotify';
import { forgetMemberPreviews } from '@/lib/linkPreview';
import { deleteAllMemberPhotos } from '@/lib/pinstripeMedia';
import { requireAuth } from '@/lib/auth';
import { friendlyError } from '@/lib/friendlyError';
import { findMemberByEmail } from '@/lib/memberEmail';
import { signOutForGood } from '@/lib/sessionVersion';
import { paymentsEnded, updateSupporterEmail } from '@/lib/support/service';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const updateSchema = z.object({
  firstName: z.string().min(1).optional(),
  lastName: z.string().min(1).optional(),
  preferredName: z.string().nullable().optional(),
  shareFirstName: z.boolean().optional(),
  // Lower case, as sign-in looks it up.
  email: z.string().trim().toLowerCase().email().optional(),
  phoneNumber: z.string().nullable().optional(),
  generalPhotoConsent: z.boolean().optional(),
  groupFaceConsent: z.boolean().optional(),
  otherFaceConsent: z.boolean().optional(),
  taggingConsent: z.boolean().optional(),
  isPlaceholder: z.boolean().optional()
});

const EMAIL_TAKEN = 'Another member already uses that email.';
const GONE = 'That member no longer exists.';

export async function PATCH(request, props) {
  const params = await props.params;
  const session = await requireAuth('ADMIN');
  if (!session.user) {
    return session;
  }

  const { userId } = params;
  try {
    const body = await request.json();
    const data = updateSchema.parse(body);

    if (data.email) {
      const other = await findMemberByEmail(data.email);
      if (other && other.id !== userId) return Response.json({ error: EMAIL_TAKEN }, { status: 409 });
    }

    const current = await prisma.user.findUnique({ where: { id: userId }, select: { email: true, isPlaceholder: true } });
    if (!current) return Response.json({ error: GONE }, { status: 404 });
    // An admin can always try this again later, so it waits until Stripe is sure.
    // A placeholder rarely has anything left to end, and then Stripe isn't asked.
    const endForGood = () => paymentsEnded(userId, { removeRow: true });
    const tryAgain = () => Response.json({ error: 'Couldn’t save this member just now. Please try again.' }, { status: 503 });
    if ((data.isPlaceholder || current.isPlaceholder) && !(await endForGood())) return tryAgain();

    // Worked out before anything is saved.
    const newEmail = Boolean(data.email) && data.email !== current.email.toLowerCase();

    const updatePayload = {};
    if ('firstName' in data) updatePayload.firstName = data.firstName;
    if ('lastName' in data) updatePayload.lastName = data.lastName;
    if ('preferredName' in data) updatePayload.preferredName = data.preferredName || null;
    if ('shareFirstName' in data) updatePayload.shareFirstName = data.shareFirstName;
    // Doesn't touch emailVerifiedAt: an admin vouches for the address they set.
    if ('email' in data) updatePayload.email = data.email;
    if ('phoneNumber' in data) updatePayload.phoneNumber = data.phoneNumber || null;
    if ('generalPhotoConsent' in data) updatePayload.generalPhotoConsent = data.generalPhotoConsent;
    if ('groupFaceConsent' in data) updatePayload.groupFaceConsent = data.groupFaceConsent;
    if ('otherFaceConsent' in data) updatePayload.otherFaceConsent = data.otherFaceConsent;
    if ('taggingConsent' in data) updatePayload.taggingConsent = data.taggingConsent;
    if ('isPlaceholder' in data) updatePayload.isPlaceholder = data.isPlaceholder;

    const updated = await prisma.user.update({
      where: { id: userId },
      data: updatePayload,
      select: {
        id: true,
        instagramHandle: true,
        firstName: true,
        lastName: true,
        preferredName: true,
        shareFirstName: true,
        email: true,
        phoneNumber: true,
        generalPhotoConsent: true,
        groupFaceConsent: true,
        otherFaceConsent: true,
        taggingConsent: true,
        isPlaceholder: true
      }
    });
    if (newEmail) await updateSupporterEmail(userId);
    // Made a placeholder: whoever had the account can't use it any more, and
    // their page has no card (ownPagePreview skips placeholders), so drop the
    // stored ones now. Each time one is saved: if this fails, saving again does it.
    if (updated.isPlaceholder) {
      await signOutForGood(userId);
      await forgetMemberPreviews(userId).catch((error) => console.error('Forgetting member link previews failed', error?.code || error?.name));
      // Until just now they could still have joined again.
      if (!(await endForGood())) return tryAgain();
    }

    return Response.json({ member: updated });
  } catch (error) {
    if (error?.name === 'ZodError') {
      return Response.json({ error: friendlyError(error.issues?.[0]?.message) }, { status: 400 });
    }
    if (error?.code === 'P2002') {
      return Response.json({ error: EMAIL_TAKEN }, { status: 409 });
    }
    if (error?.code === 'P2025') {
      return Response.json({ error: GONE }, { status: 404 });
    }
    console.error('Admin update member error:', error);
    return Response.json({ error: 'Unable to update member.' }, { status: 500 });
  }
}

export async function DELETE(request, props) {
  const params = await props.params;
  const session = await requireAuth('ADMIN');
  if (!session.user) {
    return session;
  }

  const { userId } = params;
  if (userId === session.user.id) {
    return Response.json({ error: 'You can’t remove yourself. Ask another admin.' }, { status: 409 });
  }
  const tryAgain = () => Response.json({ error: 'Couldn’t remove this member just now. Please try again.' }, { status: 503 });
  try {
    if (!(await paymentsEnded(userId))) return tryAgain();
    // Their profile and private reference photos go too, as when they delete
    // their own account (app/api/v1/me).
    try {
      await keepHeldPhotos(userId);
      await deleteAllMemberPhotos(userId);
    } catch (error) {
      console.error('Deleting member photos failed', error?.status || error?.name);
      return tryAgain();
    }
    await prisma.user.delete({ where: { id: userId } });
    // Link cards for their page in chats go now.
    await forgetMemberPreviews(userId).catch((error) => console.error('Forgetting member link previews failed', error?.code || error?.name));
    await notifyChat({ type: 'user_changed', userId }).catch(() => {});
    return Response.json({ success: true });
  } catch (error) {
    console.error('Admin delete member error:', error);
    return Response.json({ error: 'Unable to remove member.' }, { status: 500 });
  }
}
