import { z } from 'zod';
import prisma from '@/lib/prisma';
import { v1, ApiError } from '@/lib/apiV1';
import { ACCOUNT_BLOCKED } from '@/lib/under18';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const schema = z.object({
  userId: z.string().min(1, 'Choose who arrived.'),
  arrived: z.boolean({ error: (issue) => (issue.input === undefined ? 'Say whether he arrived.' : 'arrived must be true or false.') })
});

// The door list: tick a gent off as he arrives (arrived: true), or undo it
// (arrived: false). Only gents on the guest list can be ticked; add someone at
// the door with POST /api/admin/events/:eventId/attendees first.
// POST { userId, arrived } → { userId, checkedInAt: ISO string | null }
export const POST = v1(
  async ({ request, params, user }) => {
    const { userId, arrived } = schema.parse(await request.json().catch(() => ({})));
    const signup = await prisma.eventSignup.findUnique({
      where: { eventId_userId: { eventId: params.eventId, userId } },
      select: { id: true, status: true, checkedInAt: true, user: { select: { under18At: true } } }
    });
    if (!signup) throw new ApiError('He isn’t on the guest list for this night.', 404);
    if (arrived && signup.user.under18At) throw new ApiError(ACCOUNT_BLOCKED, 409);
    if (arrived && signup.status !== 'CONFIRMED') {
      throw new ApiError('Move him to going before ticking him off.', 409);
    }
    // Ticking twice keeps the first arrival time.
    const checkedInAt = arrived ? signup.checkedInAt || new Date() : null;
    const updated = await prisma.eventSignup.update({
      where: { id: signup.id },
      data: { checkedInAt, checkedInById: arrived ? user.id : null },
      select: { userId: true, checkedInAt: true }
    });
    return { userId: updated.userId, checkedInAt: updated.checkedInAt ? updated.checkedInAt.toISOString() : null };
  },
  { auth: 'admin' }
);
