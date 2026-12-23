import { z } from 'zod';
import prisma from '@/lib/prisma';
import { v1 } from '@/lib/apiV1';
import { requireTester } from '@/lib/testers';
import { isTask } from '@/lib/testerTasks';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const schema = z.object({ task: z.string().refine(isTask, 'That’s no longer on the list. Refresh the page.'), done: z.boolean() });

// POST { task, done }: tick a line on /selected-beta-tester, or untick it.
export const POST = v1(async ({ request, user }) => {
  const tester = await requireTester(request, user);
  const { task, done } = schema.parse(await request.json().catch(() => ({})));
  const key = { userId: tester.id, task };
  if (done) await prisma.betaTesterTick.upsert({ where: { userId_task: key }, update: {}, create: key });
  else await prisma.betaTesterTick.deleteMany({ where: key });
  return { ok: true, done };
});
