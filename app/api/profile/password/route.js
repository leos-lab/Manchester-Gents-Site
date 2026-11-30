import { z } from 'zod';
import prisma from '@/lib/prisma';
import { v1, ApiError } from '@/lib/apiV1';
import { hashPassword, verifyPassword } from '@/lib/password';
import { bumpUserSessionVersion, getSessionVersion, signSessionRefresh } from '@/lib/sessionVersion';
import { signChatToken } from '@/lib/chatToken';
import { isRateLimited, tooManyRequests } from '@/lib/rateLimit';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const APP_TOKEN_TTL_SECONDS = 60 * 60 * 24 * 60; // as /api/v1/auth/login

// Same minimum as sign-up and password reset (lib/validators.js).
const schema = z.object({
  currentPassword: z.string().min(1, 'Enter your current password.'),
  newPassword: z.string().min(6, 'Your new password must be at least 6 characters.').max(200, 'That password is too long.')
});

// Change password while signed in (website session or app token). Every other
// sign-in for this member ends (their session version goes up), and outstanding
// reset links stop working. The caller stays signed in:
// - website: `sessionProof`, passed to NextAuth's update() (see lib/sessionVersion.js)
// - app: a fresh `token`
export const POST = v1(async ({ request, user }) => {
  if (await isRateLimited(request, 'RL_LOGIN', user.id)) return tooManyRequests();
  const { currentPassword, newPassword } = schema.parse(await request.json().catch(() => ({})));

  const account = await prisma.user.findUnique({ where: { id: user.id }, select: { passwordHash: true, role: true } });
  if (!account || !(await verifyPassword(currentPassword, account.passwordHash))) {
    throw new ApiError('Your current password isn’t right.', 403);
  }
  if (currentPassword === newPassword) {
    throw new ApiError('Choose a new password that’s different from your current one.');
  }

  await prisma.user.update({ where: { id: user.id }, data: { passwordHash: await hashPassword(newPassword) } });
  await prisma.passwordResetToken.deleteMany({ where: { userId: user.id } });
  const userSessionVersion = await bumpUserSessionVersion(user.id);

  if (user.via === 'app') {
    if (!process.env.CHAT_TOKEN_SECRET) return { changed: true, token: null };
    const token = signChatToken(
      { sub: user.id, role: account.role, sv: await getSessionVersion(), uv: userSessionVersion, kind: 'app' },
      process.env.CHAT_TOKEN_SECRET,
      APP_TOKEN_TTL_SECONDS
    );
    return { changed: true, token };
  }
  return { changed: true, sessionProof: signSessionRefresh(user.id, userSessionVersion) };
});
