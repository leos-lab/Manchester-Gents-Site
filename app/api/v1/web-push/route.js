import prisma from '@/lib/prisma';
import { v1, ApiError } from '@/lib/apiV1';
import { parseSubscription } from '@/lib/webPushRules';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

// Browsers a member may have subscribed at once; a new one past this replaces the oldest.
const MAX_PER_MEMBER = 10;

// The public VAPID key browsers subscribe with (null while web push is off).
export const GET = v1(async () => ({ publicKey: process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY || null }), { auth: 'public' });

// The website saves its browser's subscription (signed in on the website).
// Body: PushSubscription.toJSON(), { endpoint, keys: { p256dh, auth } }. A
// subscription already saved moves to this member, so a shared browser stops
// notifying whoever signed in there before.
export const POST = v1(async ({ request, user }) => {
  if (user.via !== 'web') throw new ApiError('Browser notifications are for the website.', 403);
  const { subscription, error } = parseSubscription(await request.json().catch(() => null));
  if (error) throw new ApiError(error, 400);
  const { endpoint, p256dh, auth } = subscription;
  await prisma.webPushSubscription.upsert({
    where: { endpoint },
    // A new createdAt: "oldest" below means the one subscribed longest ago.
    // userAgent: null clears what was once saved; which browser it is isn't kept.
    update: { userId: user.id, p256dh, auth, userAgent: null, createdAt: new Date() },
    create: { userId: user.id, endpoint, p256dh, auth }
  });
  const extra = await prisma.webPushSubscription.findMany({
    where: { userId: user.id },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    skip: MAX_PER_MEMBER,
    select: { id: true }
  });
  if (extra.length) await prisma.webPushSubscription.deleteMany({ where: { id: { in: extra.map((s) => s.id) } } });
  return { ok: true };
}, { emailCheck: true });

// Sign-out or notifications turned off: the browser removes its subscription,
// signed in or not (like push-tokens). Knowing the endpoint is the proof; only
// that one row goes. The same answer whether it was saved or not.
export const DELETE = v1(
  async ({ request }) => {
    const { endpoint } = (await request.json().catch(() => null)) || {};
    if (typeof endpoint !== 'string' || !endpoint || endpoint.length > 1024) throw new ApiError('Invalid subscription endpoint.', 400);
    await prisma.webPushSubscription.deleteMany({ where: { endpoint } });
    return { ok: true };
  },
  { auth: 'public' }
);
