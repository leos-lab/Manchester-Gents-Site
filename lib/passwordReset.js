import { createHash, randomBytes } from 'crypto';
import prisma from './prisma';

const DEFAULT_EXPIRY_MINUTES = 60;

function hashToken(token) {
  return createHash('sha256').update(token).digest('hex');
}

function resolveExpiryMinutes() {
  const raw = Number.parseInt(process.env.PASSWORD_RESET_TOKEN_TTL_MINUTES, 10);
  if (Number.isFinite(raw) && raw >= 10 && raw <= 1440) {
    return raw;
  }
  return DEFAULT_EXPIRY_MINUTES;
}

export function getPasswordResetExpiryMinutes() {
  return resolveExpiryMinutes();
}

// Admins can make a link to send by hand, which needs to last longer than an
// emailed one (expiryMinutes overrides the default). sentTo: the address it's
// being emailed to, which using it confirms (app/api/auth/reset-password).
export async function createPasswordResetToken(userId, { expiryMinutes, sentTo = null } = {}) {
  const token = randomBytes(32).toString('hex');
  const tokenHash = hashToken(token);
  const expiresAt = new Date(Date.now() + (expiryMinutes || resolveExpiryMinutes()) * 60 * 1000);

  await prisma.passwordResetToken.deleteMany({ where: { userId } });

  const record = await prisma.passwordResetToken.create({
    data: {
      userId,
      tokenHash,
      sentTo,
      expiresAt
    }
  });

  return { token, expiresAt, record };
}

export async function findValidPasswordResetToken(token) {
  if (!token) {
    return null;
  }
  const tokenHash = hashToken(token);
  const record = await prisma.passwordResetToken.findUnique({
    where: { tokenHash },
    include: {
      user: {
        select: {
          id: true,
          email: true,
          firstName: true,
          preferredName: true,
          instagramHandle: true,
          isPlaceholder: true
        }
      }
    }
  });

  if (!record) {
    return null;
  }
  if (record.usedAt) {
    return null;
  }
  if (record.expiresAt < new Date()) {
    try {
      await prisma.passwordResetToken.delete({ where: { id: record.id } });
    } catch (error) {
      console.warn('Failed to clean up expired reset token', error);
    }
    return null;
  }

  return record;
}
