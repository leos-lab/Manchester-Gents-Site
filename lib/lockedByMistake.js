// A photo can be locked by mistake (HeldPhoto.lockedAt, lib/heldPhotos.js). It
// goes back only if the person in it has told the club they were 18 or over, or
// whoever reported it has told us it was a mistake. This works out, for one
// locked photo as things are now, whether it can go back and what would happen.
// The admin pages show that, and lib/undoLock.js checks it all again.
//
// Undoing takes off only what the lock did. The photo stays hidden if there's
// another report about it, or an admin had removed it, and whoever added it can
// post again only if a lock is what stopped them.
import prisma from './prisma';
import { BY_AN_ADMIN, SEXUAL, isUnder18, splitReason } from './reportReasons';

const NOT_FROM_HERE = 'This one can’t be put back from here.';
const OWN = 'You added this one, so another admin has to do this.';
const NO_SEXUAL = `This one can’t be put back, because a report about it says “${SEXUAL}”.`;
const PERSON = { key: 'person', label: 'The person in the photo has told us they were 18 or over', hint: 'Don’t ask them. Only use this if they’ve contacted you.' };
const REPORTER = { key: 'reporter', label: 'The person who reported it has told us it was a mistake' };
const REPORTERS = { key: 'reporter', label: 'Everyone who reported it has told us it was a mistake' };

// Why it would stay hidden.
const STAYS = {
  removed: 'It stays hidden, because an admin removed it before.',
  report: 'It stays hidden until the other report about it is dealt with.',
  replaced: 'They’ve added a new one since, so this one won’t show.',
  deleted: 'It stays hidden, because it had been deleted from the chat.'
};
// And whether whoever added it can post.
const POSTING = {
  again: (name) => `${name} can post in the chats again.`,
  locked: (name) => `${name} still can’t post in the chats, because another photo of theirs is locked.`,
  admin: (name) => `${name} still can’t post in the chats, because an admin stopped them.`,
  unknown: (name) => `We can’t tell if this lock is what stopped ${name} from posting, so they still can’t post in the chats. You can change that on their page.`
};
export function afterWords({ stays, posting, name }) {
  if (!stays && posting === 'again') return `Everyone can see the photo again, and ${POSTING.again(name)}`;
  return [stays ? STAYS[stays] : 'Everyone can see the photo again.', posting && POSTING[posting](name)].filter(Boolean).join(' ');
}

const firstOf = (name) => String(name).split(' ')[0];
const same = (a, b) => Boolean(a && b) && Number(a) === Number(b);
// When they were stopped from posting, if this lock did that. One from before
// that was noted did it at the moment it was locked, or not at all.
const stoppedBy = (lock) => lock.stoppedAt || lock.lockedAt;

// Another lock that keeps them stopped, if there is one: one that stopped them,
// or that came after they were (`since`). One from before that doesn't: an admin
// has let them post since it was locked.
export const stillStopping = (senderId, since, db = prisma, not = null) =>
  db.heldPhoto.findFirst({ where: { senderId, lockedAt: { not: null }, OR: [{ lockedAt: { gte: since } }, { stoppedAt: { gte: since } }], ...(not ? { id: { not } } : {}) } });

// Can whoever added it post, once this lock is off? Null if nothing stops them.
// Another lock of theirs may be what stopped them, and have been undone first.
export async function postingAfter(held, db = prisma) {
  if (!held.senderId) return { posting: null };
  const user = await db.user.findUnique({ where: { id: held.senderId }, select: { firstName: true, chatBannedAt: true } });
  const name = user?.firstName || firstOf(held.senderName);
  if (!user?.chatBannedAt) return { name, posting: null };
  const { chatBannedAt } = user;
  if (await stillStopping(held.senderId, chatBannedAt, db, held.id)) return { name, chatBannedAt, posting: 'locked' };
  const undone = await db.undoneLock.findMany({ where: { senderId: held.senderId }, select: { lockedAt: true, stoppedAt: true } });
  if ([held, ...undone].some((lock) => same(stoppedBy(lock), chatBannedAt))) return { name, chatBannedAt, posting: 'again' };
  return { name, chatBannedAt, posting: held.stoppedAt ? 'admin' : 'unknown' };
}

// Where each kind would go back to: `gone` if there's nowhere, `another` if
// they've chosen another since, or none. A chat photo's `messages` are the ones
// the reports took down, and not any that its sender had deleted. (Before
// `stoppedAt` was noted, one deleted after that was still among the hiddenIds.)
const NO_ACCOUNT = 'Their account has gone, so there’s nowhere to put it back.';
const PLACE = {
  async CHAT({ imageUrl, senderId, hiddenIds, heldAt, lockedAt, stoppedAt }, db) {
    // Its file goes with them.
    const sender = senderId && (await db.user.findUnique({ where: { id: senderId }, select: { id: true } }));
    if (!sender) return { gone: NO_ACCOUNT };
    const hidden = await db.chatMessage.findMany({ where: { imageUrl, deletedAt: { not: null } }, select: { id: true, roomId: true, deletedAt: true } });
    return { messages: hidden.filter((m) => same(m.deletedAt, lockedAt) || (hiddenIds.includes(m.id) && (stoppedAt || same(m.deletedAt, heldAt)))) };
  },
  async PROFILE({ targetId, replacedAt }, db) {
    const member = await db.user.findUnique({ where: { id: targetId }, select: { avatarUrl: true } });
    return member ? { another: Boolean(member.avatarUrl || replacedAt) } : { gone: NO_ACCOUNT };
  },
  async GROUP({ targetId, replacedAt }, db) {
    const room = await db.chatRoom.findUnique({ where: { id: targetId }, select: { photoUrl: true } });
    return room ? { another: Boolean(room.photoUrl || replacedAt) } : { gone: 'That chat has gone, so there’s nowhere to put it back.' };
  }
};

// What's left on the reports page once it's been undone (an UndoneLock).
export function undoneLine({ kind, place, senderId, senderName, undoneByName, told, putBack }, when) {
  const whose = senderId && senderName !== 'A removed member' ? `${firstOf(senderName)}’s` : 'a removed member’s';
  const what = { CHAT: `${whose} chat photo`, PROFILE: `${whose} profile photo` }[kind] || `${place[0].toLowerCase()}${place.slice(1)}`;
  const who = undoneByName === 'An admin' ? undoneByName : firstOf(undoneByName);
  const said = told.replace(/\s+/g, ' ').trim();
  return `${who} ${putBack ? 'put back' : 'unlocked'} ${what}, which was locked by mistake: “${said}${/[.!?…]$/.test(said) ? '' : '.'}”${putBack ? '' : ' It stayed hidden.'} ${when}.`;
}

// Every report about it, open or closed: `inChats` about any message it was in,
// by any address it has had, and `content` about it as a profile photo or a
// chat's picture.
export async function reportsAbout(held, db) {
  const select = { id: true, reason: true, status: true, reporterId: true, createdAt: true };
  const [inChats, content] = await Promise.all([
    db.chatReport.findMany({ where: { message: { imageUrl: { in: [held.imageUrl, held.keptRef, ...held.pastRefs].filter(Boolean) } } }, select }),
    db.contentReport.findMany({ where: { heldPhotoId: held.id }, select: { ...select, againById: true } })
  ]);
  return { inChats, content, sexual: held.saidSexual || [held, ...inChats, ...content].some((r) => r.reason?.includes(SEXUAL)) };
}

// One that was unlocked, as it was locked by mistake, and is hidden now: why an
// admin can't put it back, or null. Nobody has looked at it, so it can't go from
// locked to showing if anyone says it's sexual. (One that was never locked can.)
export async function whyNotBack(held, db = prisma) {
  return held?.unchecked && (await reportsAbout(held, db)).sexual ? NO_SEXUAL : null;
}

// Null if there's nothing to ask: it isn't locked, the authorities' reference is
// saved, or it's still being taken down. Otherwise { mistake }, which is for the
// admin pages:
//   { can: false, why }
//   { can: true, answers: [{ key, label, hint }], after, seen }
//     after  what happens if they go ahead, in words
//     seen   stands for all of this: it's different once anything has changed
// and, if it can be undone, what lib/undoLock.js needs to do it.
//   adminId  who's asking: not whoever added the photo
export async function undoing(held, adminId, db = prisma) {
  if (!held.lockedAt || held.reportedAt || (held.kind !== 'CHAT' && !held.hiddenAt)) return null;
  const no = (why) => ({ mistake: { can: false, why } });
  // The one place that says so for gallery photos.
  if (held.kind === 'GALLERY') return no(held.keptRef ? NOT_FROM_HERE : 'There’s no copy of this one, so it can’t be put back from here.');

  const { inChats, content, sexual } = await reportsAbout(held, db);
  if (sexual) return no(NO_SEXUAL);
  if (held.kind !== 'CHAT' && !held.keptRef) return no(NOT_FROM_HERE);
  const { gone, another = false, messages = null } = await PLACE[held.kind](held, db);
  if (gone) return no(gone);
  if (held.senderId && held.senderId === adminId) return no(OWN);

  const said = (reports) => reports.filter((r) => r.status === 'OPEN' && isUnder18(r.reason));
  const others = (reports) => reports.some((r) => r.status === 'OPEN' && (!isUnder18(r.reason) || splitReason(r.reason).rest));
  const about = held.kind === 'CHAT' ? inChats : content;
  const isRemoved = held.removedAt || (held.kind === 'CHAT' && inChats.some((r) => r.status === 'ACTIONED'));
  const stays = isRemoved ? 'removed' : others(about) ? 'report' : another ? 'replaced' : messages && !messages.length ? 'deleted' : null;
  const { name, posting, chatBannedAt } = await postingAfter(held, db);

  // Only an admin may have said it: then nobody else can say it was a mistake.
  const by = [...said(inChats), ...said(content)].map((r) => r.reporterId || r.againById || null);
  const people = new Set(by.filter(Boolean));
  const left = by.length - by.filter(Boolean).length; // reports from members who have left
  // Whoever locked it counts too: their report may have gone with its chat.
  if (!left && held.reporterId && isUnder18(held.reason) && !held.reason.startsWith(BY_AN_ADMIN)) people.add(held.reporterId);
  const members = people.size + left;
  const answers = [PERSON, members > 1 ? REPORTERS : members && REPORTER].filter(Boolean);
  const seen = [Number(held.lockedAt), Number(held.triedAt), members, stays || 'back', posting || 'none'].join('-');
  return {
    mistake: { can: true, answers, after: afterWords({ stays, posting, name }), seen },
    stays,
    posting,
    name,
    chatBannedAt,
    messages: messages || [],
    said: { inChats: said(inChats), content: said(content) }
  };
}
