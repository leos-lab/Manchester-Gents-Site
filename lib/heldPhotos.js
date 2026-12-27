// Reported photos (HeldPhoto). The chat server hides a chat photo from
// everyone the moment it's reported: its messages are marked deleted, which
// every page, app and photo route already respects. Then either
//   - an admin puts it back (releasePhoto) or leaves it removed, or
//   - it's locked, because someone in it may be under 18: no admin can open
//     it or delete it, and it's reported to the authorities. It goes back only
//     if that was a mistake (lib/lockedByMistake.js, lib/undoLock.js).
// Gallery photos, profile photos and group pictures are held in the same way,
// by lib/heldPictures.js.
import crypto from 'node:crypto';
import { Prisma } from '@prisma/client';
import prisma from './prisma';
import { notifyChat } from './chatNotify';
import { avatarIdOf, pinstripeRefId, toPinstripeRef } from './memberPhotoRef';
import { photoIdOf } from './photoUrls';
import { deleteMemberPhoto, reassignMemberPhoto } from './pinstripeMedia';
import { undoing } from './lockedByMistake';
import { SEXUAL, isUnder18 } from './reportReasons';

// Photos kept whatever happens to the account or chat they were in are stored
// under this name. Nothing opens one that's in it (app/api/member-photos).
export const KEPT_AS = 'held-photos';

const GALLERY = 'gallery:';
export const galleryRef = (photoId) => `${GALLERY}${photoId}`;

// The record of a photo that's hidden now, by its address or its kept copy's.
export async function heldPhotoFor(imageUrl) {
  return imageUrl ? prisma.heldPhoto.findFirst({ where: { releasedAt: null, OR: [{ imageUrl }, { keptRef: imageUrl }] } }) : null;
}

// Nothing wrong with it: the messages the report hid come back. One statement,
// so a photo locked at the same moment stays locked. So does one that was only
// just reported as sexual, if nobody has looked at it (whyNotBack in
// lib/lockedByMistake.js). False if it wasn't put back.
export async function releasePhoto(held) {
  const sexual = Prisma.sql`"saidSexual" OR EXISTS (
    SELECT 1 FROM "ChatReport" c JOIN "ChatMessage" m ON m."id" = c."messageId"
     WHERE m."imageUrl" = "HeldPhoto"."imageUrl" AND strpos(c."reason", ${SEXUAL}) > 0)`;
  const back = await prisma.$queryRaw`
    WITH released AS (
      UPDATE "HeldPhoto" SET "releasedAt" = (now() AT TIME ZONE 'UTC'), "removedAt" = NULL, "unchecked" = false
       WHERE "id" = ${held.id} AND "lockedAt" IS NULL AND "releasedAt" IS NULL AND NOT ("unchecked" AND (${sexual}))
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

// Nothing wrong: `decided` are the reports as they were when an admin said so.
// One that came just after that, or was added to, stays open for them to see.
//   reports  prisma.chatReport or prisma.contentReport
export async function dismissReports(reports, decided) {
  const resolvedAt = new Date();
  for (const { id, reason } of decided) await reports.updateMany({ where: { id, reason, status: 'OPEN' }, data: { status: 'DISMISSED', resolvedAt } });
}

// An admin thinks someone in it may be under 18. The chat server does the same
// when a member says so (chat-server/src/store.js holdPhoto). If it has just
// been locked already, that stays as it is.
export async function lockPhoto({ message, admin, reason }) {
  const { imageUrl } = message;
  const sender = message.userId
    ? await prisma.user.findUnique({ where: { id: message.userId }, select: { firstName: true, lastName: true, name: true, instagramHandle: true, email: true } })
    : null;
  const now = new Date();
  const sexual = await prisma.chatReport.findFirst({ where: { reason: { contains: SEXUAL }, message: { imageUrl } }, select: { id: true } });
  const lock = { lockedAt: now, stoppedAt: now, reason, reporterId: admin.id, reporterName: admin.name || 'An admin', ...(sexual ? { saidSexual: true } : {}) };
  const copies = await prisma.chatMessage.findMany({ where: { imageUrl, deletedAt: null }, select: { id: true, roomId: true } });
  await prisma.$transaction([
    prisma.heldPhoto.upsert({
      where: { imageUrl },
      update: { triedAt: now },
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
        ...lock
      }
    }),
    prisma.heldPhoto.updateMany({ where: { imageUrl, lockedAt: null }, data: { ...lock, releasedAt: null, senderEmail: sender?.email || null } }),
    prisma.chatMessage.updateMany({ where: { imageUrl, deletedAt: null }, data: { deletedAt: now } }),
    ...(message.userId ? [prisma.user.updateMany({ where: { id: message.userId, chatBannedAt: null }, data: { chatBannedAt: now } })] : [])
  ]);
  for (const m of copies) {
    await notifyChat({ type: 'message_deleted', roomId: m.roomId, messageId: m.id }).catch((e) => console.error('Chat notify failed', e));
  }
  if (message.userId) await notifyChat({ type: 'user_changed', userId: message.userId }).catch(() => {});
}

const NAME = { firstName: true, lastName: true, name: true, instagramHandle: true };
export const fullName = (u) => (u ? [u.firstName, u.lastName].filter(Boolean).join(' ') || u.name || u.instagramHandle : 'A removed member');

// Gallery photos without the hidden ones: the photo service leaves those out
// too, but a list from it may be a few minutes old, or on a page left open. One
// that was put back has a new id, and is only left out by its old ones.
export async function withoutHeld(photos) {
  const refs = photos.map((photo) => galleryRef(photo.id));
  if (!refs.length) return photos;
  const held = await prisma.heldPhoto.findMany({
    where: { OR: [{ imageUrl: { in: refs }, releasedAt: null }, { pastRefs: { hasSome: refs } }] },
    select: { imageUrl: true, releasedAt: true, pastRefs: true }
  });
  const gone = new Set(held.flatMap(({ imageUrl, releasedAt, pastRefs }) => (releasedAt ? pastRefs : [imageUrl, ...pastRefs])));
  return gone.size ? photos.filter((photo) => !gone.has(galleryRef(photo.id))) : photos;
}

// Is this the address of a hidden gallery photo? (For a cover, or a card.)
export async function isHeldGalleryPhoto(url) {
  const id = photoIdOf(url);
  return id ? (await withoutHeld([{ id }])).length === 0 : false;
}

// The same for any photo of ours: a profile photo or a chat's picture too.
export async function isHeldPicture(url) {
  const avatarId = avatarIdOf(url);
  return avatarId ? Boolean(await heldPhotoFor(toPinstripeRef(avatarId))) : isHeldGalleryPhoto(url);
}

// They've chosen another profile photo or chat's picture, or none: one that was
// hidden before that isn't shown again if it's put back.
//   kind  'PROFILE' (targetId: the member's id) | 'GROUP' (the chat's)
export const choseAnother = (kind, targetId) =>
  prisma.heldPhoto.updateMany({ where: { kind, targetId, replacedAt: null, OR: [{ releasedAt: null }, { returningAt: { not: null } }] }, data: { replacedAt: new Date() } });

// A member's old photo goes, unless it has just been hidden.
export async function deleteUnlessHeld(photoId) {
  if (!photoId || (await heldPhotoFor(toPinstripeRef(photoId)))) return;
  await deleteMemberPhoto(photoId).catch(() => null);
}

// Someone stopped from posting because a photo of theirs was locked can't add
// a profile photo or a chat's picture either, until an admin lets them post.
export async function stoppedFromPictures(userId) {
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { chatBannedAt: true } });
  if (!user?.chatBannedAt) return false;
  return Boolean(await prisma.heldPhoto.findFirst({ where: { senderId: userId, lockedAt: { not: null } }, select: { id: true } }));
}
export const STOPPED_WORDS = 'You can’t add a photo at the moment. Get in touch with the team if you think that’s a mistake.';

// A profile photo can be a copy of the member's private reference photo. Once
// one is locked, admins aren't shown a reference photo added before that: it
// may be the same picture. Resolves when their last one was locked, or null.
export async function profileLockedAt(userId) {
  const last = await prisma.heldPhoto.findFirst({ where: { kind: 'PROFILE', targetId: userId, lockedAt: { not: null } }, orderBy: { lockedAt: 'desc' }, select: { lockedAt: true } });
  return last?.lockedAt || null;
}

export async function mayMatchLocked(userId, addedAt) {
  const lockedAt = await profileLockedAt(userId);
  return Boolean(lockedAt) && new Date(addedAt) <= lockedAt;
}

// Before a member's stored photos are deleted with their account: the ones
// being looked into, or kept for the authorities, move out of the way first.
// Their profile photo stops showing before that, so it can't be reported (and
// locked) between this and the deleting.
export async function keepHeldPhotos(userId) {
  await prisma.user.updateMany({ where: { id: userId }, data: { avatarUrl: null, avatarPhotoId: null } });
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

const idOf = (ref) => pinstripeRefId(ref) || (ref.startsWith(GALLERY) ? ref.slice(GALLERY.length) : ref);

// Has it ever been locked? If that was a mistake, admins still don't look at it.
export const wasLocked = async (held) => Boolean(held.lockedAt || held.wasLocked || (await prisma.undoneLock.findFirst({ where: { heldPhotoId: held.id }, select: { id: true } })));

// May an admin choose to look at a reported chat photo?
export async function canLookAt(imageUrl) {
  const held = imageUrl ? await prisma.heldPhoto.findFirst({ where: { OR: [{ imageUrl }, { keptRef: imageUrl }] } }) : null;
  return !held || !(await wasLocked(held));
}

// Locked photos for the admin pages: what's known about each, never the photo.
//   adminId  the admin who's looking
export async function lockedPhotos(adminId) {
  const rows = await prisma.heldPhoto.findMany({
    where: { lockedAt: { not: null } },
    orderBy: { lockedAt: 'desc' },
    take: 100
  });
  // What others who reported it said, if it adds anything.
  const [reports, inChats, mistakes] = await Promise.all([
    rows.length ? prisma.contentReport.findMany({ where: { heldPhotoId: { in: rows.map((h) => h.id) } }, orderBy: { createdAt: 'asc' }, select: { heldPhotoId: true, reason: true, reporter: { select: NAME }, againBy: { select: NAME } } }) : [],
    rows.length ? prisma.chatReport.findMany({ where: { message: { imageUrl: { in: rows.map((h) => h.imageUrl) } } }, orderBy: { createdAt: 'asc' }, select: { reason: true, reporter: { select: NAME }, message: { select: { imageUrl: true } } } }) : [],
    Promise.all(rows.map(async (h) => (await undoing(h, adminId))?.mistake || null))
  ]);
  const about = (h) => [...reports.filter((r) => r.heldPhotoId === h.id), ...inChats.filter((r) => r.message.imageUrl === h.imageUrl)];
  const others = (h) =>
    about(h)
      .map((r) => ({ reporter: fullName(r.reporter || r.againBy), reason: r.reason }))
      .filter((r) => r.reason && !(h.reason?.includes(r.reason) && (r.reporter === h.reporterName || !isUnder18(r.reason))));
  return rows.map((h, i) => ({
    id: h.id,
    kind: h.kind.toLowerCase(), // 'chat' | 'gallery' | 'profile' | 'group'
    // False while the photo service still has to be told (lib/heldPictures.js).
    hidden: h.kind === 'CHAT' || Boolean(h.hiddenAt),
    // False if its file had gone, or couldn't be copied from where it was.
    kept: ['CHAT', 'GALLERY'].includes(h.kind) || !h.hiddenAt || Boolean(h.keptRef),
    // Its id at the photo service, where the original is now.
    photoId: idOf(h.kind === 'GALLERY' ? h.imageUrl : h.keptRef || h.imageUrl),
    messageId: h.messageId,
    place: h.place,
    sender: { id: h.senderId, name: h.senderName, email: h.senderEmail },
    sentAt: h.sentAt,
    reporter: h.reporterName,
    reason: h.reason,
    others: others(h),
    lockedAt: h.lockedAt,
    reportedAt: h.reportedAt,
    reference: h.reference,
    // Whether it can be put back if it was locked by mistake (lib/lockedByMistake.js).
    mistake: mistakes[i]
  }));
}
