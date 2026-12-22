import prisma from '@/lib/prisma';
import { requireAuth } from '@/lib/auth';
import { notifyChat } from '@/lib/chatNotify';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

// POST: stop a member posting in any chat (he can still read and come to nights).
export async function POST(request, props) {
  const params = await props.params;
  const session = await requireAuth('ADMIN');
  if (session instanceof Response) return session;
  if (params.userId === session.user.id) {
    return Response.json({ error: 'You can’t ban yourself from chat.' }, { status: 409 });
  }
  const updated = await prisma.user
    .update({ where: { id: params.userId }, data: { chatBannedAt: new Date() }, select: { chatBannedAt: true } })
    .catch(() => null);
  if (!updated) return Response.json({ error: 'Member not found.' }, { status: 404 });
  await notifyChat({ type: 'user_changed', userId: params.userId }).catch(() => {});
  return Response.json({ ok: true, chatBannedAt: updated.chatBannedAt.toISOString() });
}

// DELETE: let a member post in chats again.
export async function DELETE(request, props) {
  const params = await props.params;
  const session = await requireAuth('ADMIN');
  if (session instanceof Response) return session;
  await prisma.user.update({ where: { id: params.userId }, data: { chatBannedAt: null } });
  await notifyChat({ type: 'user_changed', userId: params.userId }).catch(() => {});
  return Response.json({ ok: true });
}
