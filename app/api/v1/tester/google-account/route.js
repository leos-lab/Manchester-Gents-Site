import { z } from 'zod';
import prisma from '@/lib/prisma';
import { v1 } from '@/lib/apiV1';
import { getDisplayName } from '@/lib/displayName';
import { sendTesterGoogleEmail } from '@/lib/email';
import { requireTester } from '@/lib/testers';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const schema = z.object({ email: z.string().trim().toLowerCase().email('Enter a valid email address.').max(200) });

// POST { email }: the Google account on a tester's Android phone. Google Play
// only shows the test app to accounts an admin has added, so the club is told.
export const POST = v1(async ({ request, user }) => {
  const tester = await requireTester(request, user);
  const { email } = schema.parse(await request.json().catch(() => ({})));
  const before = await prisma.betaTester.findUnique({ where: { userId: tester.id } });
  if (before?.googleEmail === email) return { email, added: Boolean(before.googleAddedAt) };
  const data = { googleEmail: email, googleAddedAt: null };
  await prisma.betaTester.upsert({ where: { userId: tester.id }, update: data, create: { userId: tester.id, ...data } });
  if (!tester.isTest) {
    await sendTesterGoogleEmail({ googleEmail: email, tester: { email: tester.email, name: getDisplayName(tester) || 'A tester' } }).catch((error) =>
      console.error('Android tester email failed', error?.message || error)
    );
  }
  return { email, added: false };
});
