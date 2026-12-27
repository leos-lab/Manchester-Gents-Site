// A photo was locked by mistake, and an admin has been told so: it goes back
// (undoLock). Or the authorities have been told about it, and it's locked for
// good (saveReference). When both happen, whichever comes first, the reference
// wins. So does anyone who says once more that someone in it may be under 18.
//
// What may be undone, and what then happens, is worked out in
// lib/lockedByMistake.js: here it's checked again, in the same transaction that
// does it. The first thing that does is take the photo's record (HeldPhoto), if
// it's still as it was: Postgres then makes anyone else who wants it wait.
import prisma from './prisma';
import { ApiError } from './apiV1';
import { fullName } from './heldPhotos';
import { bringBack, finishSoon, tellChat } from './heldPictures';
import { afterWords, postingAfter, stillStopping, undoing } from './lockedByMistake';
import { NOT_DOWN_YET, splitReason } from './reportReasons';

const REPORTED = 'This photo has been reported to the authorities, so it stays locked.';
const CHANGED = 'Something has changed since you opened this page, so it’s still locked. Read it again before you decide.';
const NOT_LOCKED = 'This photo isn’t locked any more.';
const FAILED = 'We couldn’t put it back just now, so it’s still locked. Try again in a few minutes.';

const recordOf = (id) => prisma.heldPhoto.findUnique({ where: { id } });
const refused = (why) => new ApiError(why, 409);
const whyNot = (held) => refused(!held.lockedAt ? NOT_LOCKED : held.reportedAt ? REPORTED : CHANGED);

// Puts back a photo that was locked by mistake. Throws an ApiError if it can't
// be, and it's still locked then. Resolves what happened, in words.
//   because  'person' | 'reporter': who has told us
//   told     what they said
//   seen     what the admin's page showed (mistake.seen)
//   admin    { id, name }
export async function undoLock(id, { because, told, seen, admin }) {
  const held = await recordOf(id);
  if (!held) throw new ApiError('That photo wasn’t found.', 404);

  const allowed = async (db, record = held) => {
    const now = await undoing(record, admin.id, db);
    if (!now) throw held.lockedAt && !held.reportedAt ? refused(NOT_DOWN_YET) : whyNot(held);
    const { can, why, answers } = now.mistake;
    if (!can) throw refused(why);
    if (now.mistake.seen !== seen || !answers.some((each) => each.key === because)) throw refused(CHANGED);
    return now;
  };
  const still = { lockedAt: held.lockedAt, reportedAt: null };
  // Everything the lock did changes at once, or none of it. `where` is what has
  // to be true of the record, and `back` what to write there if it goes back.
  const takeOff = (where, back) =>
    prisma.$transaction(async (tx) => {
      const { count } = await tx.heldPhoto.updateMany({ where, data: { triedAt: where.triedAt } });
      if (!count) return null;
      // As it is now: its sender may have deleted the message since. (`triedAt`
      // is ours by now, and the page showed the one before.)
      const now = await allowed(tx, { ...(await tx.heldPhoto.findUnique({ where: { id } })), triedAt: held.triedAt });
      const { stays, posting, chatBannedAt, messages, said } = now;
      const undoneAt = new Date();
      const ids = messages.map((m) => m.id);
      await tx.heldPhoto.update({
        where: { id },
        data: { lockedAt: null, stoppedAt: null, senderEmail: null, unchecked: true, ...(held.kind === 'CHAT' ? { hiddenIds: ids } : {}), ...(back || (stays ? {} : { releasedAt: undoneAt })) }
      });
      const { kind, place, senderId, senderName, lockedAt, stoppedAt, reason, reporterId, reporterName } = held;
      const { id: undoneId } = await tx.undoneLock.create({
        data: { heldPhotoId: id, kind, place, senderId, senderName, lockedAt, stoppedAt, reason, reporterId, reporterName, undoneAt, undoneById: admin.id, undoneByName: admin.name || 'An admin', because: because.toUpperCase(), told, putBack: !stays, reports: await whatTheySaid(tx, [...said.inChats, ...said.content]) }
      });
      for (const [reports, theirs] of [[tx.chatReport, said.inChats], [tx.contentReport, said.content]]) {
        for (const report of theirs) {
          // If the same member had said something else too, that's still open.
          // One they've added to since it was read has to be read again.
          const { rest } = splitReason(report.reason);
          const { count: unchanged } = await reports.updateMany({ where: { id: report.id, status: 'OPEN', reason: report.reason }, data: rest ? { reason: rest } : { status: 'DISMISSED', resolvedAt: undoneAt } });
          if (!unchanged) throw refused(CHANGED);
        }
      }
      if (!stays && ids.length) await tx.chatMessage.updateMany({ where: { id: { in: ids } }, data: { deletedAt: null } });
      if (posting === 'again') await tx.user.updateMany({ where: { id: senderId, chatBannedAt }, data: { chatBannedAt: null } });
      return { ...now, undoneId };
    });

  const { stays } = await allowed(prisma);
  let done = null;
  if (held.kind === 'CHAT' || (stays && stays !== 'replaced')) {
    done = await takeOff({ id, releasedAt: null, ...still, triedAt: held.triedAt });
  } else {
    // The photo service has to have it first. It's locked until the end.
    const { why } = await bringBack(held, { removedAt: null, ...still }, async (where, back) => (done = await takeOff(where, back))).catch((error) => {
      if (error instanceof ApiError) throw error;
      console.error(`Couldn’t put locked picture ${id} back`, error?.message || error);
      throw new ApiError(FAILED, 502);
    });
    if (why) throw refused(why);
  }
  const after = await recordOf(id);
  if (!done) throw whyNot(after);

  if (!done.stays) for (const { id: messageId, roomId } of done.messages) await tellChat({ type: 'message_created', roomId, messageId });
  const posting = await settlePosting(held, done);
  if (posting === 'again') await tellChat({ type: 'user_changed', userId: held.senderId });
  // Someone has said it again meanwhile, and it's locked again.
  if (after.lockedAt) throw whyNot(after);
  if (!done.stays && after.replacedAt) {
    await prisma.undoneLock.update({ where: { id: done.undoneId }, data: { putBack: false } });
    done.stays = 'replaced';
  }
  return afterWords({ ...done, posting });
}

// The reports that said someone may be under 18, for the record: they can say
// something else later, or go with their chat.
async function whatTheySaid(tx, reports) {
  const by = (report) => report.reporterId || report.againById || null;
  const people = await tx.user.findMany({ where: { id: { in: reports.map(by).filter(Boolean) } }, select: { id: true, firstName: true, lastName: true, name: true, instagramHandle: true } });
  return reports.map((report) => ({ reporterId: by(report), name: fullName(people.find((each) => each.id === by(report))), reason: report.reason, at: report.createdAt }));
}

// Another photo of theirs may have been locked at this very moment: they stay
// stopped. Or been put back: then neither lock is there to stop them.
async function settlePosting(held, { posting, chatBannedAt }) {
  const { senderId } = held;
  if (posting === 'again') {
    const lock = await stillStopping(senderId, chatBannedAt);
    if (!lock) return posting;
    await prisma.user.updateMany({ where: { id: senderId, chatBannedAt: null }, data: { chatBannedAt: lock.stoppedAt || lock.lockedAt } });
    return 'locked';
  }
  if (posting !== 'locked') return posting;
  const now = await postingAfter(held);
  if (now.posting === 'again') await prisma.user.updateMany({ where: { id: senderId, chatBannedAt: now.chatBannedAt }, data: { chatBannedAt: null } });
  return now.posting;
}

// The authorities have been told about a locked photo, and this is their
// reference. It's never put back after that. If it just was, or was since the
// page was opened, it's locked again. False if it never was locked.
export async function saveReference(id, reference, admin) {
  const now = new Date();
  const told = { reportedAt: now, reportedById: admin.id, reference };
  const saved = await prisma.$transaction(async (tx) => {
    const { count } = await tx.heldPhoto.updateMany({ where: { id, lockedAt: { not: null } }, data: told });
    const again = count ? null : await lockAgain(tx, id, told);
    if (!count && !again) return null;
    const { imageUrl } = await tx.heldPhoto.findUnique({ where: { id } });
    const done = { status: 'ACTIONED', resolvedAt: now };
    await tx.chatReport.updateMany({ where: { status: 'OPEN', message: { imageUrl } }, data: done });
    await tx.contentReport.updateMany({ where: { status: 'OPEN', heldPhotoId: id }, data: done });
    return { again };
  });
  if (!saved) return false;
  if (saved.again) {
    const { messages, senderId } = saved.again;
    for (const { id: messageId, roomId } of messages) await tellChat({ type: 'message_deleted', roomId, messageId });
    if (senderId) await tellChat({ type: 'user_changed', userId: senderId });
    const held = await recordOf(id);
    if (held.kind !== 'CHAT') await finishSoon(held);
  }
  return true;
}

// Null if it wasn't put back by an admin who was told it was a mistake.
async function lockAgain(tx, id, told) {
  const held = await tx.heldPhoto.findUnique({ where: { id } });
  if (!held?.wasLocked && !(await tx.undoneLock.findFirst({ where: { heldPhotoId: id }, select: { id: true } }))) return null;
  const { senderId, imageUrl } = held;
  const now = told.reportedAt;
  const sender = senderId ? await tx.user.findUnique({ where: { id: senderId }, select: { email: true } }) : null;
  const messages = held.kind === 'CHAT' ? await tx.chatMessage.findMany({ where: { imageUrl, deletedAt: null }, select: { id: true, roomId: true } }) : [];
  await tx.heldPhoto.update({
    where: { id },
    data: { ...told, lockedAt: now, stoppedAt: now, releasedAt: null, hiddenAt: null, triedAt: now, senderEmail: sender?.email || null, hiddenIds: [...held.hiddenIds, ...messages.map((m) => m.id)] }
  });
  if (messages.length) await tx.chatMessage.updateMany({ where: { imageUrl, deletedAt: null }, data: { deletedAt: now } });
  if (senderId) await tx.user.updateMany({ where: { id: senderId, chatBannedAt: null }, data: { chatBannedAt: now } });
  return { messages, senderId };
}
