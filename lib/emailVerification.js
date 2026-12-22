// Confirming a member's email address: the link in the "Confirm your email"
// email. Tokens are single use, last 48 hours and are stored hashed, like the
// password-reset ones (lib/passwordReset.js), and each belongs to the address
// it was sent to.
import { createHash, randomBytes } from 'crypto';
import prisma from './prisma';
import { getBaseUrl } from './appUrl';
import { sendEmailConfirmationEmail, sendWelcomeEmail } from './email';

export const VERIFICATION_HOURS = 48;
export const RESEND_COOLDOWN_SECONDS = 60;

const hashToken = (token) => createHash('sha256').update(token).digest('hex');

const nameOf = (user) => user.preferredName || user.firstName || user.instagramHandle || user.email;

// What a link does, from its row (with its member) or null:
//   'ok'       confirms the address
//   'already'  the address is confirmed (the link was opened twice)
//   'expired'  too old
//   'invalid'  unknown, used, or sent to an address that's since changed
export function checkVerificationRecord(record, now = new Date()) {
  if (!record?.user || record.email !== record.user.email) return 'invalid';
  if (record.user.emailVerifiedAt) return 'already';
  if (record.usedAt) return 'invalid';
  if (record.expiresAt <= now) return 'expired';
  return 'ok';
}

// Seconds until another email can be sent (0: now).
export function resendWaitSeconds(lastSentAt, now = new Date()) {
  if (!lastSentAt) return 0;
  return Math.max(0, Math.ceil(RESEND_COOLDOWN_SECONDS - (now.getTime() - lastSentAt.getTime()) / 1000));
}

export async function secondsUntilResend(userId, now = new Date()) {
  const last = await prisma.emailVerificationToken.findFirst({
    where: { userId },
    orderBy: { createdAt: 'desc' },
    select: { createdAt: true }
  });
  return resendWaitSeconds(last?.createdAt, now);
}

// Emails a new link to the member's current address; earlier links stop
// working. `user` needs id, email and their names. Throws if it can't be sent.
export async function sendEmailConfirmation(user) {
  const token = randomBytes(32).toString('hex');
  await prisma.emailVerificationToken.deleteMany({ where: { userId: user.id } });
  await prisma.emailVerificationToken.create({
    data: {
      userId: user.id,
      email: user.email,
      tokenHash: hashToken(token),
      expiresAt: new Date(Date.now() + VERIFICATION_HOURS * 60 * 60 * 1000)
    }
  });
  return sendEmailConfirmationEmail({
    to: user.email,
    name: nameOf(user),
    confirmUrl: `${getBaseUrl()}/verify-email?token=${token}`,
    expiryHours: VERIFICATION_HOURS
  });
}

// Uses a link. Returns 'verified', or 'already', 'expired' or 'invalid' as
// above. The first time a member confirms, they get the welcome email.
export async function confirmEmail(token, now = new Date()) {
  const record = await prisma.emailVerificationToken.findUnique({
    where: { tokenHash: hashToken(token) },
    include: {
      user: { select: { id: true, email: true, emailVerifiedAt: true, firstName: true, preferredName: true, instagramHandle: true } }
    }
  });
  const check = checkVerificationRecord(record, now);
  if (check !== 'ok') return check;

  const { user } = record;
  const { status, welcome } = await prisma.$transaction(async (tx) => {
    // Only one of two clicks at the same moment gets past this line.
    const used = await tx.emailVerificationToken.updateMany({ where: { id: record.id, usedAt: null }, data: { usedAt: now } });
    if (!used.count) return { status: 'already' };
    const confirmed = await tx.user.updateMany({ where: { id: user.id, email: record.email }, data: { emailVerifiedAt: now } });
    if (!confirmed.count) return { status: 'invalid' }; // changed address this moment
    const first = await tx.user.updateMany({ where: { id: user.id, welcomeEmailSentAt: null }, data: { welcomeEmailSentAt: now } });
    return { status: 'verified', welcome: first.count > 0 };
  });

  if (welcome) {
    await sendWelcomeEmail({ to: user.email, name: nameOf(user), eventsUrl: `${getBaseUrl()}/events` }).catch((error) =>
      console.error('Welcome email failed:', error?.message || error)
    );
  }
  return status;
}
