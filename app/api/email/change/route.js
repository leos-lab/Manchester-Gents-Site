import { z } from 'zod';
import prisma from '@/lib/prisma';
import { v1, ApiError } from '@/lib/apiV1';
import { verifyPassword } from '@/lib/password';
import { notifyChat } from '@/lib/chatNotify';
import { sendEmailConfirmation, tooManyEmailsResponse, tooManyEmailsThisHour } from '@/lib/emailVerification';
import { findMemberByEmail } from '@/lib/memberEmail';
import { isRateLimited, tooManyRequests } from '@/lib/rateLimit';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const schema = z.object({
  email: z
    .string({ message: 'Enter a valid email address.' })
    .trim()
    .toLowerCase()
    .max(254, 'That email address is too long.')
    .email('Enter a valid email address.'),
  // Only for a missing one: a plain message here would also be given for .max().
  password: z
    .string({ error: (issue) => (issue.code === 'invalid_type' ? 'Enter your password.' : undefined) })
    .min(1, 'Enter your password.')
    .max(200)
});

const TAKEN = 'Another account already uses that email address.';

// A member changing their own address, from the profile or while waiting to
// confirm the one they joined with. The new address has to be confirmed
// before they can carry on, or the check at sign-up could be sidestepped.
export const POST = v1(async ({ request, user }) => {
  if ((await isRateLimited(request, 'RL_LOGIN', user.id)) || (await isRateLimited(request, 'RL_RESET', `change:${user.id}`, { perIp: false }))) {
    return tooManyRequests();
  }
  const { email, password } = schema.parse(await request.json().catch(() => ({})));
  const member = await prisma.user.findUnique({
    where: { id: user.id },
    select: { id: true, email: true, passwordHash: true, firstName: true, preferredName: true, instagramHandle: true }
  });
  if (!member || !(await verifyPassword(password, member.passwordHash))) throw new ApiError('That password isn’t right.', 403);
  if (member.email.toLowerCase() === email) throw new ApiError('That’s already your email address.');
  if (await tooManyEmailsThisHour(member.id)) return tooManyEmailsResponse();
  if (await findMemberByEmail(email)) throw new ApiError(TAKEN, 409);

  try {
    await prisma.$transaction([
      prisma.user.update({ where: { id: member.id }, data: { email, emailVerifiedAt: null } }),
      // Links already sent to the old address stop working. The confirmation
      // ones are kept, used, for the hourly count.
      prisma.passwordResetToken.deleteMany({ where: { userId: member.id } }),
      prisma.emailVerificationToken.updateMany({ where: { userId: member.id, usedAt: null }, data: { usedAt: new Date() } })
    ]);
  } catch (error) {
    if (error?.code === 'P2002') throw new ApiError(TAKEN, 409);
    throw error;
  }
  // Their open chats close, on every device, until it's confirmed.
  await notifyChat({ type: 'user_changed', userId: member.id }).catch(() => {});
  // The address has changed even if this fails: the screen they see next says
  // so (`sent`), with "Send it again".
  const sent = await sendEmailConfirmation({ ...member, email }).then(
    () => true,
    (error) => {
      console.error('Confirmation email failed:', error?.message || error);
      return false;
    }
  );
  return { email, emailVerified: false, sent };
});
