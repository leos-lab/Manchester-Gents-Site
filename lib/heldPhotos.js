// Chat photos that were reported (HeldPhoto). The chat server hides one from
// everyone the moment it's reported: its messages are marked deleted, which
// every page, app and photo route already respects. Then either
//   - an admin puts it back (releasePhoto) or leaves it removed, or
//   - it's locked, because someone in it may be under 18: no admin can open
//     it, put it back or delete it, and it's reported to the authorities.
import crypto from 'node:crypto';
import prisma from './prisma';
import { notifyChat } from './chatNotify';
import { pinstripeRefId } from './memberPhotoRef';
import { reassignMemberPhoto } from './pinstripeMedia';

// The stored photos of someone whose account goes, kept under this name.
const KEPT_AS = 'held-photos';

export async function heldPhotoFor(imageUrl) {
  const held = imageUrl ? await prisma.heldPhoto.findUnique({ where: { imageUrl } }) : null;
  return held && !held.releasedAt ? held : null;
}

// Nothing wrong with it: the messages the report hid come back. One statement,
// so a photo locked at the same moment stays locked. False if it was.
export async function releasePhoto(held) {
  const back = await prisma.$queryRaw`
    WITH released AS (
      UPDATE "HeldPhoto" SET "releasedAt" = (now() AT TIME ZONE 'UTC')
       WHERE "id" = ${held.id} AND "lockedAt" IS NULL AND "releasedAt" IS NULL
      RETURNING "id", "hiddenIds"
    ), back AS (
      UPDATE "ChatMessage" m SET "deletedAt" = NULL FROM released r WHERE m."id" = ANY(r."hiddenIds")
      RETURNING m."id", m."roomId"
    )
    SELECT r."id" AS "heldId", b."id", b."roomId" FROM released r LEFT JOIN back b ON true`;
  if (!back.length) return false;
  for (const { id, roomId } of back) {
    if (id) await notifyChat({ type: 'message_created', roomId, messageId: id }).catch((e) => console.error('Chat notify failed', e));
  }
  return true;
}

// An admin thinks someone in it may be under 18. The chat server does the same
// when a member says so (chat-server/src/store.js holdPhoto).
export async function lockPhoto({ message, admin, reason }) {
  const { imageUrl } = message;
  const sender = message.userId
    ? await prisma.user.findUnique({ where: { id: message.userId }, select: { firstName: true, lastName: true, name: true, instagramHandle: true, email: true } })
    : null;
  const now = new Date();
  const copies = await prisma.chatMessage.findMany({ where: { imageUrl, deletedAt: null }, select: { id: true, roomId: true } });
  await prisma.$transaction([
    prisma.heldPhoto.upsert({
      where: { imageUrl },
      update: { lockedAt: now, releasedAt: null, reason, ...(sender ? { senderEmail: sender.email } : {}) },
      create: {
        id: crypto.randomUUID(),
        imageUrl,
        messageId: message.id,
        roomId: message.roomId,
        place: message.place,
        senderId: message.userId,
        senderName: fullName(sender),
        senderEmail: sender?.email || null,
        sentAt: message.createdAt,
        caption: message.body,
        reporterId: admin.id,
        reporterName: admin.name || 'An admin',
        reason,
        lockedAt: now
      }
    }),
    prisma.chatMessage.updateMany({ where: { imageUrl, deletedAt: null }, data: { deletedAt: now } }),
    ...(message.userId ? [prisma.user.updateMany({ where: { id: message.userId, chatBannedAt: null }, data: { chatBannedAt: now } })] : [])
  ]);
  for (const m of copies) {
    await notifyChat({ type: 'message_deleted', roomId: m.roomId, messageId: m.id }).catch((e) => console.error('Chat notify failed', e));
  }
  if (message.userId) await notifyChat({ type: 'user_changed', userId: message.userId }).catch(() => {});
}

const fullName = (u) => (u ? [u.firstName, u.lastName].filter(Boolean).join(' ') || u.name || u.instagramHandle : 'A removed member');

// Before a member's stored photos are deleted with their account: the ones
// being looked into, or kept for the authorities, move out of the way first.
export async function keepHeldPhotos(userId) {
  const held = await prisma.heldPhoto.findMany({ where: { senderId: userId, releasedAt: null }, select: { imageUrl: true } });
  for (const { imageUrl } of held) {
    const id = pinstripeRefId(imageUrl);
    if (!id) continue;
    try {
      await reassignMemberPhoto(id, KEPT_AS);
    } catch (error) {
      // 404: it's gone already. 403: another site's photo, never deleted from here.
      if (![403, 404].includes(error.status)) throw error;
    }
  }
}

// Open chat reports to look at, leaving out those on locked photos, and how
// many locked photos still have to be reported to the authorities.
export async function openReports() {
  const locked = await prisma.heldPhoto.findMany({ where: { lockedAt: { not: null } }, select: { imageUrl: true, reportedAt: true } });
  const where = { status: 'OPEN' };
  // (NOT IN alone would drop every message without a photo.)
  if (locked.length) where.message = { OR: [{ imageUrl: null }, { imageUrl: { notIn: locked.map((h) => h.imageUrl) } }] };
  return { where, waiting: locked.filter((h) => !h.reportedAt).length };
}

// Locked photos for the admin pages: what's known about each, never the photo.
export async function lockedPhotos() {
  const rows = await prisma.heldPhoto.findMany({
    where: { lockedAt: { not: null } },
    orderBy: { lockedAt: 'desc' },
    take: 100
  });
  return rows.map((h) => ({
    id: h.id,
    photoId: pinstripeRefId(h.imageUrl) || h.imageUrl,
    messageId: h.messageId,
    place: h.place,
    sender: { id: h.senderId, name: h.senderName, email: h.senderEmail },
    sentAt: h.sentAt,
    reporter: h.reporterName,
    reason: h.reason,
    lockedAt: h.lockedAt,
    reportedAt: h.reportedAt,
    reference: h.reference
  }));
}
