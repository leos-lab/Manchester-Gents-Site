import prisma from '@/lib/prisma';
import { v1 } from '@/lib/apiV1';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

// The members you've blocked: { blocked: [userId] }. The website's chat keeps
// an open conversation in step with it. Read-only: blocking and unblocking go
// through the chat server (`block`, `unblock`), or its open connections
// wouldn't know.
export const GET = v1(
  async ({ user }) => {
    const rows = await prisma.userBlock.findMany({ where: { blockerId: user.id }, select: { blockedId: true } });
    return { blocked: rows.map((row) => row.blockedId) };
  },
  { emailCheck: true }
);
