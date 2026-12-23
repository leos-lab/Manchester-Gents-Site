import prisma from '@/lib/prisma';
import { v1, ApiError } from '@/lib/apiV1';
import { secondsUntilResend, sendEmailConfirmation, tooManyEmailsResponse, tooManyEmailsThisHour } from '@/lib/emailVerification';
import { isRateLimited, tooManyRequests } from '@/lib/rateLimit';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

// "Send it again": a new "Confirm your email" link to the member's address,
// at most once a minute, and ten an hour with those from changing address.
export const POST = v1(async ({ request, user }) => {
  if (user.emailVerified) return { emailVerified: true };
  if (await isRateLimited(request, 'RL_RESET', user.id, { perIp: false })) return tooManyRequests();
  const member = await prisma.user.findUnique({
    where: { id: user.id },
    select: { id: true, email: true, firstName: true, preferredName: true, instagramHandle: true, welcomeEmailSentAt: true }
  });
  if (!member) throw new ApiError('Not signed in.', 401);
  const wait = await secondsUntilResend(member);
  if (wait) {
    return Response.json(
      { error: `We’ve only just sent one. You can send another in ${wait} ${wait === 1 ? 'second' : 'seconds'}.`, code: 'just_sent', retryAfter: wait },
      { status: 429, headers: { 'Retry-After': String(wait), 'Cache-Control': 'no-store' } }
    );
  }
  if (await tooManyEmailsThisHour(member.id)) return tooManyEmailsResponse();
  try {
    await sendEmailConfirmation(member);
  } catch (error) {
    // Failed, or email isn't set up here: nothing was sent either way.
    console.error('Confirmation email failed:', error?.message || error);
    return Response.json(
      { error: 'We couldn’t send the email just now. Try again in a minute.' },
      { status: 502, headers: { 'Cache-Control': 'no-store' } }
    );
  }
  return { sent: true, email: member.email, emailVerified: false };
});
