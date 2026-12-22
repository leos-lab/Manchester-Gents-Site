import prisma from '@/lib/prisma';
import { ApiError, emailUnverifiedError } from '@/lib/apiV1';
import { isRateLimited, tooManyRequests } from '@/lib/rateLimit';
import { supportCall } from '@/lib/support/api';
import { changeAmount, setShown, startSupport } from '@/lib/support/service';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const readBody = (request) => request.json().catch(() => null);

// Joining. Body: { amountPence }. The reply opens Stripe's form in our window.
// Only this needs a confirmed email: a supporter who has just changed theirs
// must still be able to change or cancel.
export const POST = supportCall(async ({ request, user }) => {
  if (!user.emailVerified) throw emailUnverifiedError();
  if (await isRateLimited(request, 'RL_UPLOAD', `support:${user.id}`, { perIp: false })) return tooManyRequests();
  const member = await prisma.user.findUnique({ where: { id: user.id }, select: { id: true, email: true } });
  if (!member) throw new ApiError('Not signed in.', 401);
  const body = await readBody(request);
  return startSupport(member, body?.amountPence);
});

// Body: { amountPence }, or { shown } for the badge and the name on the wall.
export const PATCH = supportCall(async ({ request, user }) => {
  const body = await readBody(request);
  const [field, ...others] = Object.keys(body || {});
  if (!others.length && field === 'amountPence') return { support: await changeAmount(user.id, body.amountPence) };
  if (!others.length && field === 'shown' && typeof body.shown === 'boolean') return { support: await setShown(user.id, body.shown) };
  throw new ApiError('Send either a new amount or whether to show your badge.', 400);
});
