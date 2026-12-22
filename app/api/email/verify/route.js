import { z } from 'zod';
import { v1, ApiError } from '@/lib/apiV1';
import { confirmEmail } from '@/lib/emailVerification';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const schema = z.object({ token: z.string().min(1).max(200) });

const PROBLEMS = {
  expired: 'This link has run out. Send yourself a new one.',
  invalid: 'This link doesn’t work any more. If we’ve emailed you more than one, use the newest.'
};

// The link in the "Confirm your email" email: the page it opens posts the
// token here. Works signed in or out, on any device. Opening it twice is fine.
// A POST, so mail scanners that fetch links don't use it up.
export const POST = v1(
  async ({ request }) => {
    const body = schema.safeParse(await request.json().catch(() => null));
    const status = body.success ? await confirmEmail(body.data.token) : 'invalid';
    if (PROBLEMS[status]) throw new ApiError(PROBLEMS[status], 400, status);
    return { emailVerified: true, status };
  },
  { auth: 'public' }
);
