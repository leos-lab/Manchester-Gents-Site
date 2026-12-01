import { z } from 'zod';
import prisma from '@/lib/prisma';
import { v1, ApiError } from '@/lib/apiV1';
import { getHomeContent } from '@/lib/homeContent';
import { sendBetaInviteEmail } from '@/lib/email';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const schema = z.object({ action: z.enum(['approve', 'decline']) });

// Approve (flags the member as a beta tester and emails the install steps for
// their phone, using the links under Edit app links on the home page) or
// decline a beta request. Approving one already approved sends the email again.
export const POST = v1(
  async ({ request, params }) => {
    const { action } = schema.parse(await request.json().catch(() => ({})));
    const beta = await prisma.betaRequest.findUnique({ where: { id: params.id } });
    if (!beta) throw new ApiError('That request no longer exists.', 404);

    let emailNotice = null;
    if (action === 'approve') {
      const { iosAppUrl, androidAppUrl, androidGroupUrl } = await getHomeContent();
      const link = beta.platform === 'IOS' ? iosAppUrl : androidAppUrl;
      if (!link) {
        throw new ApiError(
          `Add the ${beta.platform === 'IOS' ? 'TestFlight invite' : 'Google Play testing'} link first: on the website's home page, Edit app links.`
        );
      }
      // A mail server that refuses the address (a typo, or a test address
      // like l@test.com) will never take it: approve anyway and tell the
      // admin to send the link themselves. Anything else is worth a retry.
      const result = await sendBetaInviteEmail({ to: beta.email, platform: beta.platform, iosAppUrl, androidAppUrl, androidGroupUrl }).catch(
        (error) => ({ sent: false, refused: isRefusedAddress(error), error })
      );
      if (result.refused) {
        console.warn('Beta invite: address refused', result.error?.message);
        emailNotice = `Approved, but ${beta.email} can’t receive email (the mail server refused it), so the install steps weren’t sent. Send them the ${
          beta.platform === 'IOS' ? 'TestFlight' : 'Google Play testing'
        } link yourself.`;
      } else if (!result.sent) {
        if (result.error) console.error('Beta invite email failed', result.error);
        throw new ApiError('Couldn’t send the email, so the request is still waiting. Try again.', 503);
      }
    }

    const now = new Date();
    const [updated] = await prisma.$transaction([
      prisma.betaRequest.update({
        where: { id: beta.id },
        data: { status: action === 'approve' ? 'APPROVED' : 'DECLINED', decidedAt: now }
      }),
      ...(action === 'approve'
        ? [prisma.user.updateMany({ where: { id: beta.userId, betaApprovedAt: null }, data: { betaApprovedAt: now } })]
        : [])
    ]);
    return { request: updated, emailSent: !emailNotice, notice: emailNotice };
  },
  { auth: 'admin' }
);

// SMTP 55x on RCPT TO: the server won't take mail for this address.
function isRefusedAddress(error) {
  const message = String(error?.message || '');
  return /RCPT TO/i.test(message) && /\b55\d\b/.test(message);
}
