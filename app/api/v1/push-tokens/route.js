import prisma from '@/lib/prisma';
import { getRequestUser } from '@/lib/requestUser';
import { EMAIL_UNVERIFIED, EMAIL_UNVERIFIED_MESSAGE } from '@/lib/emailCheck';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const EXPO_TOKEN = /^Expo(nent)?PushToken\[[^\]]+\]$/;

// The app registers its Expo push token after sign-in (POST, signed in, once
// they've confirmed their email; older app builds just log the refusal), and
// removes it on sign-out (DELETE, no sign-in needed).
export async function POST(request) {
  const user = await getRequestUser(request);
  if (!user) return Response.json({ error: 'Not authenticated.' }, { status: 401 });
  if (!user.emailVerified) return Response.json({ error: EMAIL_UNVERIFIED_MESSAGE, code: EMAIL_UNVERIFIED }, { status: 403 });
  const { token, platform } = (await request.json().catch(() => ({}))) || {};
  if (!EXPO_TOKEN.test(token || '') || !['ios', 'android'].includes(platform)) {
    return Response.json({ error: 'Invalid push token.' }, { status: 400 });
  }
  await prisma.pushToken.upsert({
    where: { token },
    update: { userId: user.id, platform },
    create: { token, userId: user.id, platform }
  });
  return Response.json({ ok: true });
}

// Sign-out: the app removes its token, signed in or not (a phone whose sign-in
// has already ended must still be able to stop chat pushes). Knowing the Expo
// push token is the proof; only that one row goes.
export async function DELETE(request) {
  const { token } = (await request.json().catch(() => ({}))) || {};
  if (!EXPO_TOKEN.test(token || '')) return Response.json({ error: 'Invalid push token.' }, { status: 400 });
  await prisma.pushToken.deleteMany({ where: { token } });
  return Response.json({ ok: true });
}
