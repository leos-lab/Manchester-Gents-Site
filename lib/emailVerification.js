// Confirming a member's email address: the link in the "Confirm your email"
// email. Tokens are single use, last 48 hours and are stored hashed, like the
// password-reset ones (lib/passwordReset.js), and each belongs to the address
// it was sent to.
import { createHash, randomBytes } from 'crypto';
import prisma from './prisma';
import { getBaseUrl } from './appUrl';
import { sendEmailConfirmationEmail, sendWelcomeEmail } from './email';
import { updateSupporterEmail } from './support/service';

export const VERIFICATION_HOURS = 48;
export const RESEND_COOLDOWN_SECONDS = 60;
// Confirmation emails one member can cause in an hour before another is
// refused, so an account can't be used to email strangers.
export const EMAILS_AN_HOUR = 10;
const HOUR_MS = 60 * 60 * 1000;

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

// For this address: one just sent to an earlier address doesn't hold it up.
export async function secondsUntilResend({ id, email }, now = new Date()) {
  const last = await prisma.emailVerificationToken.findFirst({
    where: { userId: id, email },
    orderBy: { createdAt: 'desc' },
    select: { createdAt: true }
  });
  return resendWaitSeconds(last?.createdAt, now);
}

// Counted in the database, so it holds wherever the site runs (the per-minute
// limits in lib/rateLimit.js only work on Workers). Links that couldn't be
// emailed leave no row, and used ones stay for the hour.
export async function tooManyEmailsThisHour(userId, now = new Date()) {
  const sent = await prisma.emailVerificationToken.count({ where: { userId, createdAt: { gte: new Date(now.getTime() - HOUR_MS) } } });
  return sent >= EMAILS_AN_HOUR;
}

export const tooManyEmailsResponse = () =>
  Response.json(
    { error: 'We’ve sent a lot of emails for your account in the last hour. Try again in an hour.' },
    { status: 429, headers: { 'Retry-After': '3600', 'Cache-Control': 'no-store' } }
  );

// Someone who has been in before: a member from before the email check, or one
// who has since changed address. Everyone gets the welcome email once.
export const isExistingMember = (user) => Boolean(user?.welcomeEmailSentAt);

// Has a link gone to the address the member has now? False when it couldn't
// be sent (it leaves no row), so "Check your email" doesn't say it was.
export async function isLinkSent({ id, email }) {
  return (await prisma.emailVerificationToken.count({ where: { userId: id, email, usedAt: null } })) > 0;
}

// Emails a new link to the member's current address; once it's sent, earlier
// links stop working. If it isn't sent this throws, the new link is removed
// and an earlier one still works. `user` needs id, email and their names, and
// welcomeEmailSentAt for the email to know an existing member from a new one.
export async function sendEmailConfirmation(user) {
  const token = randomBytes(32).toString('hex');
  const link = await prisma.emailVerificationToken.create({
    data: {
      userId: user.id,
      email: user.email,
      tokenHash: hashToken(token),
      expiresAt: new Date(Date.now() + VERIFICATION_HOURS * 60 * 60 * 1000)
    }
  });
  try {
    const { sent } = await sendEmailConfirmationEmail({
      to: user.email,
      name: nameOf(user),
      confirmUrl: `${getBaseUrl()}/verify-email?token=${token}`,
      expiryHours: VERIFICATION_HOURS,
      existing: isExistingMember(user)
    });
    if (!sent) throw new Error('email isn’t set up on this copy of the site');
  } catch (error) {
    await prisma.emailVerificationToken.deleteMany({ where: { id: link.id } }).catch(() => {});
    throw error;
  }
  // Only earlier ones: of two sent at the same moment, the newer still works.
  const earlier = { userId: user.id, createdAt: { lt: link.createdAt } };
  try {
    await prisma.emailVerificationToken.updateMany({ where: { ...earlier, usedAt: null }, data: { usedAt: new Date() } });
    // Kept for an hour for the count above.
    await prisma.emailVerificationToken.deleteMany({ where: { ...earlier, createdAt: { lt: new Date(link.createdAt.getTime() - HOUR_MS) } } });
  } catch (error) {
    console.error('Retiring earlier confirmation links failed:', error?.code || error?.message || error);
  }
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
    if (!used.count) {
      // The other click confirmed it, or a newer link has just replaced this one.
      const member = await tx.user.findUnique({ where: { id: user.id }, select: { emailVerifiedAt: true } });
      return { status: member?.emailVerifiedAt ? 'already' : 'invalid' };
    }
    const confirmed = await tx.user.updateMany({ where: { id: user.id, email: record.email }, data: { emailVerifiedAt: now } });
    if (!confirmed.count) return { status: 'invalid' }; // changed address this moment
    const first = await tx.user.updateMany({ where: { id: user.id, welcomeEmailSentAt: null }, data: { welcomeEmailSentAt: now } });
    return { status: 'verified', welcome: first.count > 0 };
  });

  if (status === 'verified') await onConfirmed(user, welcome);
  return status;
}

// They've proved the address some other way: they opened the password reset
// link we emailed to it. Does nothing if it's confirmed already, or if `email`
// isn't their address any more.
export async function confirmFromOtherLink(userId, email, now = new Date()) {
  const confirmed = await prisma.user.updateMany({ where: { id: userId, email, emailVerifiedAt: null }, data: { emailVerifiedAt: now } });
  if (!confirmed.count) return false;
  const first = await prisma.user.updateMany({ where: { id: userId, welcomeEmailSentAt: null }, data: { welcomeEmailSentAt: now } });
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { id: true, email: true, firstName: true, preferredName: true, instagramHandle: true }
  });
  if (user) await onConfirmed(user, first.count > 0);
  return true;
}

async function onConfirmed(user, welcome) {
  // A supporter's receipts follow them to the new address.
  await updateSupporterEmail(user.id);
  if (welcome) {
    await sendWelcomeEmail({ to: user.email, name: nameOf(user), eventsUrl: `${getBaseUrl()}/events` }).catch((error) =>
      console.error('Welcome email failed:', error?.message || error)
    );
  }
}
