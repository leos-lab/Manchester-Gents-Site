import { z } from 'zod';
import prisma from '@/lib/prisma';
import { v1, ApiError } from '@/lib/apiV1';
import { hashPassword, verifyPassword } from '@/lib/password';
import { bumpUserSessionVersion, getSessionVersion, signSessionRefresh } from '@/lib/sessionVersion';
import { appTokenConfigured, signAppToken } from '@/lib/appToken';
import { isRateLimited, tooManyRequests } from '@/lib/rateLimit';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

// Same minimum as sign-up and password reset (lib/validators.js).
const schema = z.object({
  currentPassword: z.string().min(1, 'Enter your current password.'),
  newPassword: z.string().min(8, 'Use at least 8 characters for your new password.').max(200, 'That password is too long.'),
  // The app may send this phone's Expo push token so it keeps getting pushes.
  pushToken: z.string().max(200).optional()
});

// Change password while signed in (website session or app token). Every other
// sign-in for this member ends (their session version goes up), and outstanding
// reset links stop working. The caller stays signed in:
// - website: `sessionProof`, passed to NextAuth's update() (see lib/sessionVersion.js)
// - app: a fresh `token`
export const POST = v1(async ({ request, user }) => {
  if (await isRateLimited(request, 'RL_LOGIN', user.id)) return tooManyRequests();
  const { currentPassword, newPassword, pushToken } = schema.parse(await request.json().catch(() => ({})));

  const account = await prisma.user.findUnique({ where: { id: user.id }, select: { passwordHash: true } });
  if (!account || !(await verifyPassword(currentPassword, account.passwordHash))) {
    throw new ApiError('Your current password isn’t right.', 403);
  }
  if (currentPassword === newPassword) {
    throw new ApiError('Choose a new password that’s different from your current one.');
  }

  await prisma.user.update({ where: { id: user.id }, data: { passwordHash: await hashPassword(newPassword) } });
  await prisma.passwordResetToken.deleteMany({ where: { userId: user.id } });
  // The other phones' push tokens go; this phone's stays if the app sent it.
  const userSessionVersion = await bumpUserSessionVersion(user.id, {
    keepPushToken: user.via === 'app' ? pushToken : undefined,
    keepSignInId: user.signInId
  });

  if (user.via === 'app') {
    if (!appTokenConfigured()) return { changed: true, token: null };
    const token = signAppToken({ sub: user.id, sv: await getSessionVersion(), uv: userSessionVersion, sid: user.signInId });
    return { changed: true, token };
  }
  return { changed: true, sessionProof: signSessionRefresh(user.id, userSessionVersion) };
});
