// A photo that was locked by mistake goes back, and what was known about the
// lock is kept with who undid it and what they were told (UndoneLock,
// lib/undoLock.js). That's deleted two years after the photo went back. It
// can't be got back, so not while the photo
//   - is locked, or if an admin undid that again within those two years
//   - has never gone back, as something else kept it hidden
//   - has an open report about it.
// The photo's own record (HeldPhoto) stays, and so do the reports.
import prisma from './prisma';
import { reportsAbout } from './lockedByMistake';

// The same moment two years earlier. From 29 February it's the 28th.
export function twoYearsBefore(now) {
  const before = new Date(now);
  before.setUTCFullYear(before.getUTCFullYear() - 2);
  if (before.getUTCDate() !== now.getUTCDate()) before.setUTCDate(0);
  return before;
}

// Called every few minutes (app/api/internal/report-reminders). Resolves how
// many went. Never throws.
export async function deleteOldMistakes(now = new Date()) {
  const before = twoYearsBefore(now);
  let deleted = 0;
  try {
    const old = await prisma.undoneLock.findMany({ where: { undoneAt: { lt: before } }, select: { heldPhotoId: true } });
    for (const id of new Set(old.map((lock) => lock.heldPhotoId))) {
      deleted += await deleteFor(id, before).catch((error) => failed(error));
    }
  } catch (error) {
    failed(error);
  }
  return deleted;
}

const failed = (error) => {
  console.error('An old record of a photo locked by mistake couldn’t be deleted', error?.code || error?.name);
  return 0;
};

const deleteFor = (id, before) =>
  prisma.$transaction(async (tx) => {
    const held = await tx.heldPhoto.findUnique({ where: { id } });
    const locks = await tx.undoneLock.findMany({ where: { heldPhotoId: id }, select: { id: true, undoneAt: true, putBack: true } });
    // If something else kept it hidden then, it may have gone back later.
    const wentBack = (lock) => lock.putBack || (held.releasedAt && held.releasedAt < before);
    if (!held || held.lockedAt || !locks.length || !locks.every((lock) => lock.undoneAt < before && wentBack(lock))) return 0;
    // From here on, whoever locks it or hides it has to wait. That it was locked
    // once is still known: nobody looks at one that was.
    const { count } = await tx.heldPhoto.updateMany({ where: { id, lockedAt: null, releasedAt: held.releasedAt }, data: { wasLocked: true } });
    if (!count) return 0;
    const { inChats, content } = await reportsAbout(held, tx);
    if ([...inChats, ...content].some((report) => report.status === 'OPEN')) return 0;
    return (await tx.undoneLock.deleteMany({ where: { id: { in: locks.map((lock) => lock.id) } } })).count;
  });
