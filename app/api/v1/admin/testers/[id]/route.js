import { z } from 'zod';
import prisma from '@/lib/prisma';
import { v1, ApiError } from '@/lib/apiV1';
import { sendTesterAndroidEmail } from '@/lib/email';
import { getHomeContent } from '@/lib/homeContent';
import { isRefusedAddress } from '@/lib/mailErrors';
import { requireTestSite } from '@/lib/testers';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const schema = z.object({ googleAdded: z.literal(true) });

// PATCH { googleAdded: true }: their Google account has been added in Play
// Console, so email them the link to install the app.
export const PATCH = v1(
  async ({ request, params }) => {
    requireTestSite(request);
    schema.parse(await request.json().catch(() => ({})));
    const tester = await prisma.betaTester.findUnique({
      where: { id: params.id },
      include: { user: { select: { email: true, firstName: true, preferredName: true } } }
    });
    if (!tester?.user || !tester.googleEmail) throw new ApiError('They haven’t given a Google account.', 404);
    const { androidAppUrl } = await getHomeContent();
    if (!androidAppUrl) throw new ApiError('Add the Google Play testing link first: on the website’s home page, Edit app links.');
    let notice = null;
    try {
      const { sent } = await sendTesterAndroidEmail({
        to: tester.user.email,
        name: tester.user.preferredName || tester.user.firstName,
        googleEmail: tester.googleEmail,
        androidAppUrl
      });
      if (!sent) throw new Error('not sent');
    } catch (error) {
      if (!isRefusedAddress(error)) {
        console.error('Android ready email failed', error?.message || error);
        throw new ApiError('Couldn’t send the email, so they’re still waiting. Try again.', 503);
      }
      notice = 'Saved, but their address can’t receive email. Tell them the link is on their tester page.';
    }
    await prisma.betaTester.update({ where: { id: tester.id }, data: { googleAddedAt: new Date() } });
    return { ok: true, notice };
  },
  { auth: 'admin' }
);

// DELETE: take back an invitation to someone who hasn't joined. A member's
// access is taken away from their member page.
export const DELETE = v1(
  async ({ request, params }) => {
    requireTestSite(request);
    const { count } = await prisma.betaTester.deleteMany({ where: { id: params.id, userId: null } });
    if (!count) throw new ApiError('That invitation has gone, or they’ve joined since.', 404);
    return { ok: true };
  },
  { auth: 'admin' }
);
