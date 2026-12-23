import prisma from '@/lib/prisma';
import { ApiError, emailUnverifiedError } from '@/lib/apiV1';
import { isRateLimited, tooManyRequests } from '@/lib/rateLimit';
import { supportCall } from '@/lib/support/api';
import { cancelSupport, changeAmount, resumeSupport, setShown, startSupport } from '@/lib/support/service';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const readBody = (request) => request.json().catch(() => null);

// Joining. Body: { amountPence }. The reply opens Stripe's form in our window.
// Only this needs a confirmed email: a supporter who has just changed theirs
// must still be able to change or cancel.
export const POST = supportCall(async ({ request, user }) => {
  if (!user.emailVerified) throw emailUnverifiedError();
  if (await isRateLimited(request, 'RL_UPLOAD', `support:${user.id}`, { perIp: false })) return tooManyRequests();
  const member = await prisma.user.findUnique({ where: { id: user.id }, select: { id: true, email: true, isPlaceholder: true } });
  if (!member) throw new ApiError('Not signed in.', 401);
  // Someone made a placeholder may still be signed in. Their payments ended
  // then, and mustn't start again.
  if (member.isPlaceholder) throw new ApiError('This account can’t support the club. Please get in touch with us.', 403);
  const body = await readBody(request);
  return startSupport(member, body?.amountPence);
});

// Body: one of { amountPence }, { shown } for the badge and the name on the wall,
// { ending: true, now, refund } to cancel, or { ending: false } for changing their
// mind. `now` and `refund` say which words they agreed to: `now` is true for "ends
// today" and false for "ends on…", and `refund`, which can be left out, is true if
// they were promised their money back. The reply's support is null once it has ended.
export const PATCH = supportCall(async ({ request, user }) => {
  const body = await readBody(request);
  const { now, refund, ...asked } = body || {};
  const [field, ...others] = Object.keys(asked);
  if (!others.length && asked.ending === true && typeof now === 'boolean' && ['boolean', 'undefined'].includes(typeof refund)) {
    return cancelSupport(user.id, { now, refund });
  }
  if (!others.length && now === undefined && refund === undefined) {
    if (field === 'amountPence') return { support: await changeAmount(user.id, asked.amountPence) };
    if (field === 'shown' && typeof asked.shown === 'boolean') return { support: await setShown(user.id, asked.shown) };
    if (asked.ending === false) return { support: await resumeSupport(user.id) };
  }
  throw new ApiError('Send one thing: a new amount, whether to show your badge, or whether to end your support.', 400);
});
