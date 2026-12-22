import { z } from 'zod';
import prisma from '@/lib/prisma';
import { v1, ApiError } from '@/lib/apiV1';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const schema = z.object({ action: z.enum(['resolve', 'dismiss']) });

// An admin deals with a member, photo or group report: "resolve" (dealt
// with) or "dismiss" (nothing to do).
export const POST = v1(
  async ({ request, params }) => {
    const { action } = schema.parse(await request.json().catch(() => ({})));
    const report = await prisma.contentReport
      .update({
        where: { id: params.reportId },
        data: { status: action === 'resolve' ? 'ACTIONED' : 'DISMISSED', resolvedAt: new Date() },
        select: { id: true, status: true }
      })
      .catch(() => null);
    if (!report) throw new ApiError('Report not found.', 404);
    return { report };
  },
  { auth: 'admin' }
);
