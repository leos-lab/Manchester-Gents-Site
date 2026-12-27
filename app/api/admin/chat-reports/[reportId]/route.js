import prisma from '@/lib/prisma';
import { requireAuth } from '@/lib/auth';
import { notifyChat } from '@/lib/chatNotify';
import { dismissReports, heldPhotoFor, lockPhoto, releasePhoto } from '@/lib/heldPhotos';
import { LOCKED, sayAgain } from '@/lib/heldPictures';
import { whyNotBack } from '@/lib/lockedByMistake';
import { BY_AN_ADMIN } from '@/lib/reportReasons';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const placeOf = (room) =>
  room.kind === 'EVENT' ? `${room.event?.title || 'Event'} chat` : room.kind === 'COMMUNITY' ? 'Community chat' : room.kind === 'GROUP' ? room.title || 'Group chat' : 'Direct message';

// POST { action: "dismiss" | "remove" | "remove_and_ban" | "lock" }
// A reported photo is hidden already (lib/heldPhotos.js): "dismiss" puts it
// back, "remove" leaves it out, and "lock" is for when someone in it may be
// under 18. Once locked, none of these do anything to it (see
// app/api/admin/held-photos/[id]).
// "remove" deletes the message for everyone (live in open chats) and resolves
// every open report on it; "remove_and_ban" also stops the author posting in
// any chat until unbanned.
export async function POST(request, props) {
  const params = await props.params;
  const session = await requireAuth('ADMIN');
  if (session instanceof Response) return session;

  const { action } = (await request.json().catch(() => ({}))) || {};
  if (!['dismiss', 'remove', 'remove_and_ban', 'lock'].includes(action)) {
    return Response.json({ error: 'Unknown action.' }, { status: 400 });
  }

  const report = await prisma.chatReport.findUnique({
    where: { id: params.reportId },
    select: { id: true, messageId: true, message: { select: { id: true, roomId: true, userId: true, imageUrl: true, body: true, createdAt: true, room: { select: { kind: true, title: true, event: { select: { title: true } } } } } } }
  });
  if (!report) return Response.json({ error: 'Report not found.' }, { status: 404 });

  const { message } = report;
  const held = await heldPhotoFor(message.imageUrl);
  const isLocked = () => Response.json({ error: LOCKED }, { status: 409 });
  // Locking it once more counts, if another admin is undoing that right now.
  if (held?.lockedAt && (action !== 'lock' || (await sayAgain(held.id)))) return isLocked();
  if (action === 'lock') {
    if (!message.imageUrl) return Response.json({ error: 'Only a photo can be locked.' }, { status: 400 });
    await lockPhoto({ message: { ...message, place: placeOf(message.room) }, admin: session.user, reason: `${BY_AN_ADMIN})` });
    return Response.json({ ok: true });
  }

  const now = new Date();
  if (action === 'dismiss') {
    // Every open report on the same message is dealt with together.
    const decided = await prisma.chatReport.findMany({ where: { messageId: report.messageId, status: 'OPEN' }, select: { id: true, reason: true } });
    // (One that's also a profile photo or a chat's picture comes back from its own report.)
    const stays = held?.kind === 'CHAT' && ((await whyNotBack(held)) || (!(await releasePhoto(held)) && ((await whyNotBack(await heldPhotoFor(message.imageUrl))) || LOCKED)));
    if (stays) return Response.json({ error: stays }, { status: 409 });
    await dismissReports(prisma.chatReport, decided);
    return Response.json({ ok: true });
  }

  await prisma.$transaction([
    prisma.chatMessage.update({ where: { id: report.messageId }, data: { deletedAt: now } }),
    // One put back after an earlier report: it can't be sent again now.
    ...(message.imageUrl ? [prisma.heldPhoto.updateMany({ where: { imageUrl: message.imageUrl, kind: 'CHAT' }, data: { releasedAt: null, removedAt: now } })] : []),
    prisma.chatReport.updateMany({
      where: { messageId: report.messageId, status: 'OPEN' },
      data: { status: 'ACTIONED', resolvedAt: now }
    }),
    ...(action === 'remove_and_ban' && report.message.userId
      ? [prisma.user.update({ where: { id: report.message.userId }, data: { chatBannedAt: now } })]
      : [])
  ]);
  await notifyChat({ type: 'message_deleted', roomId: report.message.roomId, messageId: report.messageId }).catch((e) =>
    console.error('Chat notify failed', e)
  );
  if (action === 'remove_and_ban' && report.message.userId) {
    await notifyChat({ type: 'user_changed', userId: report.message.userId }).catch(() => {});
  }
  return Response.json({ ok: true });
}
