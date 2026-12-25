import prisma from '@/lib/prisma';
import { verifyPasswordOrDummy } from '@/lib/password';
import { getDisplayName } from '@/lib/displayName';
import { isExistingMember, isLinkSent } from '@/lib/emailVerification';
import { getSessionVersion } from '@/lib/sessionVersion';
import { appAbout } from '@/lib/analytics/appAbout';
import { startSignIn } from '@/lib/analytics/signIns';
import { appTokenConfigured, signAppToken } from '@/lib/appToken';
import { requestHost, stageFromHost } from '@/lib/stage';
import { isRateLimited, tooManyRequests } from '@/lib/rateLimit';
import { noteSecurity } from '@/lib/securityCounts';
import { ADULTS_ONLY, ADULTS_ONLY_MESSAGE } from '@/lib/adultsOnly';
import { agreedToGuidelines } from '@/lib/guidelinesVersion';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

// Same login as the website (email or Instagram handle + password), returning a
// bearer token the app keeps in the iOS Keychain / Android Keystore.
export async function POST(request) {
  const body = await request.json().catch(() => ({}));
  const identifier = String(body?.identifier || '').trim().toLowerCase();
  const password = String(body?.password || '');
  if (!identifier || !password) {
    return Response.json({ error: 'Enter your email or Instagram handle and password.' }, { status: 400 });
  }
  // Per IP and account: stops password guessing without blocking a shared network.
  // Plus a looser per-IP limit across all accounts (one password tried on every handle).
  if ((await isRateLimited(request, 'RL_LOGIN', identifier)) || (await isRateLimited(request, 'RL_LOGIN_IP'))) return tooManyRequests();
  if (!appTokenConfigured()) {
    return Response.json({ error: 'App sign-in is not configured.' }, { status: 500 });
  }

  const user = await prisma.user.findFirst({
    where: { OR: [{ email: identifier }, { instagramHandle: identifier.replace(/^@/, '') }] }
  });
  // A password check runs even for unknown accounts, so timing doesn't say who's a member.
  const passwordOk = await verifyPasswordOrDummy(password, user?.passwordHash);
  if (!user || user.isPlaceholder || !passwordOk) {
    noteSecurity('sign_in_failed');
    return Response.json({ error: 'Email, handle or password is incorrect.' }, { status: 401 });
  }

  // Only after the right password: it's about them, and nobody else's business.
  if (user.under18At) return Response.json({ error: ADULTS_ONLY_MESSAGE, code: ADULTS_ONLY }, { status: 403 });

  // Dev and UAT apps are test builds: only beta testers and admins sign in.
  const host = requestHost(request.headers);
  if (stageFromHost(host) !== 'prod' && user.role !== 'ADMIN' && !user.betaApprovedAt) {
    return Response.json(
      { error: `Your account isn’t in the beta yet. Ask to join at ${host}/get-the-app, then sign in once you’re approved.` },
      { status: 403 }
    );
  }

  const sv = await getSessionVersion();
  // Null if it couldn't be noted: they're signed in all the same.
  const sid = await startSignIn({ userId: user.id, ...appAbout(request.headers) });
  const token = signAppToken({ sub: user.id, sv, uv: user.sessionVersion, sid });

  return Response.json({
    token,
    user: {
      id: user.id,
      name: getDisplayName(user),
      instagramHandle: user.instagramHandle,
      profilePhotoUrl: user.profilePhotoUrl || null,
      isAdmin: user.role === 'ADMIN',
      termsAgreed: agreedToGuidelines(user),
      // False: the app shows "Check your email" until they've confirmed it.
      email: user.email,
      emailVerified: Boolean(user.emailVerifiedAt),
      // As in GET /api/v1/me, for that screen to be right from the start.
      ...(user.emailVerifiedAt ? {} : { emailLinkSent: await isLinkSent(user), existingMember: isExistingMember(user) })
    },
    chatUrl: process.env.CHAT_SERVER_URL || null
  });
}
