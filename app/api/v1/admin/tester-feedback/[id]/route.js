import { z } from 'zod';
import prisma from '@/lib/prisma';
import { v1, ApiError } from '@/lib/apiV1';
import { requireTestSite } from '@/lib/testers';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const schema = z.object({ status: z.enum(['NEW', 'LOOKING', 'FIXED']) });

// PATCH { status }: where a piece of tester feedback has got to.
export const PATCH = v1(
  async ({ request, params }) => {
    requireTestSite(request);
    const { status } = schema.parse(await request.json().catch(() => ({})));
    const { count } = await prisma.betaFeedback.updateMany({ where: { id: params.id }, data: { status } });
    if (!count) throw new ApiError('That feedback no longer exists.', 404);
    return { ok: true, status };
  },
  { auth: 'admin' }
);
