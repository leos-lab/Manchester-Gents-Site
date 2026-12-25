import prisma from '@/lib/prisma';
import { requireAuth } from '@/lib/auth';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

// DELETE: unblock a member who said they're under 18 (lib/adultsOnly.js), once
// an admin knows they aren't. They can sign in again, and are asked again.
export async function DELETE(request, props) {
  const params = await props.params;
  const session = await requireAuth('ADMIN');
  if (session instanceof Response) return session;
  const { count } = await prisma.user.updateMany({ where: { id: params.userId }, data: { under18At: null } });
  if (!count) return Response.json({ error: 'Member not found.' }, { status: 404 });
  return Response.json({ ok: true });
}
