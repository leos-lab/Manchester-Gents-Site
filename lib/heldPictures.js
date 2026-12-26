// A gallery photo, a member's profile photo or a chat's picture that's been
// reported is held as a chat photo is (lib/heldPhotos.js): hidden from everyone
// at once. Then an admin puts it back, or keeps it hidden. If someone in it may
// be under 18 it's locked: nobody can open it, admins included, and it's kept
// with what's known about it. It goes back only if that was a mistake
// (lib/undoLock.js).
//
// First our own pages stop using it, and then the photo service stops showing
// it. The record (HeldPhoto) says what should be true, and it's written first.
// Anything cut off half way, or that the service couldn't be reached for, is
// finished from it by finishHeldPictures, every few minutes.
//   - A gallery photo is hidden there, and its files stay. The service has no
//     way to show one again, so a copy is made first, to put back.
//   - A profile photo or a chat's picture opens for anyone with its address
//     while it's where it is. So the file is copied to private storage and
//     checked, byte for byte, before the public one goes.
// Put back, a picture is added again from that copy, so it has a new address:
// HeldPhoto.imageUrl is always the latest, and pastRefs has the ones before.
// Two people can act on one at the same moment. A lock wins over everything, and
// then "remove for good": putting it back checks for both before and after.
import crypto from 'node:crypto';
import { Prisma } from '@prisma/client';
import prisma from './prisma';
import { notifyChat } from './chatNotify';
import { afterReply } from './analytics/afterReply';
import { fullName, galleryRef, KEPT_AS } from './heldPhotos';
import { leaveHomePage, onHomePage, returnToHomePage } from './homeContent';
import { whyNotBack } from './lockedByMistake';
import { avatarIdOf, pinstripeRefId, toPinstripeRef } from './memberPhotoRef';
import { photoIdOf } from './photoUrls';
import { isSexual } from './reportReasons';
import { getPinstripeAssetsSlug, getPinstripeEventSlug, PINSTRIPE_SITE_SLUG } from './pinstripe';
import {
  deleteMemberPhoto,
  galleryPhotosSince,
  galleryPhotoFileUrl,
  getGalleryPhoto,
  getMemberPhoto,
  hideGalleryPhoto,
  memberPhotoFileUrl,
  reassignMemberPhoto,
  uploadGalleryPhoto,
  uploadMemberPhoto
} from './pinstripeMedia';

const NOT_KNOWN = 'Not known';
const PERSON = { id: true, firstName: true, lastName: true, name: true, instagramHandle: true, email: true };
const personById = (id) => (id ? prisma.user.findUnique({ where: { id }, select: PERSON }) : null);
export const tellChat = (notice) => notifyChat(notice).catch((error) => console.error('Chat notify failed', error));

const recordOf = (id) => prisma.heldPhoto.findUnique({ where: { id } });
// The record of a picture, by any address it has had.
const heldAs = (ref) => prisma.heldPhoto.findFirst({ where: { OR: [{ imageUrl: ref }, { pastRefs: { has: ref } }] } });
// Something that began longer ago than this was cut off.
const CUT_OFF = 2 * 60_000;

// Hides the picture a report is about. Resolves { held, hidden } (its HeldPhoto
// row), or { held: null, why } when there's nothing here to hide, `why` being
// for admins. For a gallery photo, `night` is the night it's from: null for
// none of ours, undefined when the photo service can't say.
//   kind        'PHOTO' | 'MEMBER' | 'ROOM', as the report has it
//   by          the id of the member who reported it, or the admin
//   seen        the address of the picture they were looking at, if it's known
//   reportedAt  when it was reported, if that was earlier
//   lock        someone in it may be under 18
//   forGood     an admin has decided it stays hidden
//   about       its HeldPhoto row, if the report already has one
// One that an admin has put back stays up (`hidden` is then false), unless it's
// for a lock or for good, or it was put back only because it had been locked by
// mistake (`unchecked`). A picture put there since they saw it is left alone:
// `changed` is then true.
// The photo service is told after that. `finished` resolves once it's done, or
// after a few seconds; it carries on after the reply, or if they close the app.
export async function holdPicture(what) {
  const { kind, targetId, eventId = null, by, reason, seen = null, reportedAt = null, lock = false, forGood = false, about = null } = what;
  const again = lock || forGood;
  const goes = (held) => again || Boolean(held?.unchecked);
  // It's hidden already, unless an admin is putting it back at this very moment.
  const stays = async (held, more = {}) =>
    (await stayHidden(held, { by, reason, lock, forGood })) ? { held: await recordOf(held.id), hidden: true, ...more } : holdPicture({ ...what, about: await recordOf(held.id) });
  if (about && !about.releasedAt) return stays(about);
  // Put back, but not everywhere yet: what the pages show says nothing then.
  const returning = about?.returningAt && goes(about);
  const { picture, held: before = null, night, ...none } = returning ? await asRecorded(about) : await FIND[kind](targetId, { eventId, seen, reportedAt, lock, sexual: isSexual(reason) });
  // Its address was sent in a chat, and that's what was hidden so far.
  const inChat = before?.kind === 'CHAT' && picture;
  if (before && !before.releasedAt && !inChat) return stays(before, { night });
  if (!picture && before?.returningAt && goes(before)) return holdPicture({ ...what, about: before });
  if (before?.releasedAt && !goes(before)) return { held: before, hidden: false, night };
  if (!picture) return { held: null, hidden: false, night, ...none };
  // The one that was put back isn't the one that's there now.
  if (about && about.imageUrl !== picture.imageUrl) return { held: null, hidden: false, night, ...CHANGED };

  const now = new Date();
  const reporter = await personById(by);
  const { takeDown = () => [], told = null, senderEmail = null, ...facts } = picture;
  const said = { reporterId: by, reporterName: fullName(reporter), reason };
  const forLock = { ...said, lockedAt: now, stoppedAt: now, senderEmail, releasedAt: null };
  const { imageUrl } = picture;
  const id = crypto.randomUUID();
  const [first] = await prisma.$transaction([
    before
      ? prisma.heldPhoto.updateMany({
          where: { id: before.id, ...(inChat ? { kind: 'CHAT' } : { releasedAt: { not: null } }) },
          data: { ...(inChat ? { ...facts, targetId } : {}), ...(before.lockedAt ? {} : said), heldAt: now, triedAt: now, releasedAt: null, hiddenAt: null, replacedAt: null, removedAt: forGood ? now : null, wasAt: facts.wasAt || Prisma.DbNull }
        })
      : prisma.heldPhoto.upsert({
          where: { imageUrl },
          // Hidden a moment ago, from another report: nothing changes. (With no
          // update at all, Prisma looks first and then adds, and the second fails.)
          update: { imageUrl },
          create: { ...facts, ...said, id, targetId, heldAt: now, triedAt: now, ...(lock ? { lockedAt: now, stoppedAt: now, senderEmail } : {}) }
        }),
    ...(lock ? [prisma.heldPhoto.updateMany({ where: { imageUrl, lockedAt: null }, data: forLock })] : []),
    ...takeDown(),
    ...(lock ? stopPosting(facts.senderId, now) : [])
  ]);
  const held = await prisma.heldPhoto.findUnique({ where: { imageUrl } });
  if (told) await tellChat(told);
  if (lock && facts.senderId) await tellChat({ type: 'user_changed', userId: facts.senderId });
  // Reported by someone else at the same moment: that request finishes it.
  const ours = before ? first.count === 1 : first.id === id;
  if (!ours) return { held, hidden: true, night };
  return { held, hidden: true, night, finished: finishSoon(held) };
}

// Finishes hiding it: resolves once that's done, or after a few seconds. It
// carries on after the reply.
export function finishSoon(held) {
  const finishing = finish(held).catch((error) => notYet(held, error));
  afterReply(() => finishing);
  return atMost(8000, finishing);
}

const asRecorded = async (held) => ({
  held,
  picture: { kind: held.kind, imageUrl: held.imageUrl, senderId: held.senderId, senderEmail: (await personById(held.senderId))?.email || null, wasAt: held.wasAt }
});

// Only someone we know added it: in chats they're stopped from posting too. If
// they weren't already, their chatBannedAt is then the lock's stoppedAt.
const stopPosting = (senderId, now, db = prisma) => (senderId ? [db.user.updateMany({ where: { id: senderId, chatBannedAt: null }, data: { chatBannedAt: now } })] : []);

// It's hidden already, and now it's locked, or an admin has decided it stays
// hidden. False if it has been put back since it was read.
async function stayHidden(held, { by, reason, lock, forGood }) {
  if (held.lockedAt && !forGood) return sayAgain(held.id);
  // An admin may be putting it back at this very moment, and mustn't if it's
  // sexual and nobody has looked at it (putPictureBack).
  if (!lock && !forGood && isSexual(reason)) return (await prisma.heldPhoto.updateMany({ where: { id: held.id, releasedAt: null }, data: { saidSexual: true } })).count === 1;
  if (!lock && (held.lockedAt || !forGood)) return true;
  const now = new Date();
  const [reporter, sender] = lock ? await Promise.all([personById(by), personById(held.senderId)]) : [];
  const count = await prisma.$transaction(async (tx) => {
    const done = await tx.heldPhoto.updateMany({
      where: { id: held.id, lockedAt: null, releasedAt: null },
      data: lock ? { lockedAt: now, stoppedAt: now, reason, reporterId: by, reporterName: fullName(reporter), senderEmail: sender?.email || null } : { removedAt: now }
    });
    if (done.count) await Promise.all(stopPosting(sender?.id, now, tx));
    return done.count;
  });
  if (sender) await tellChat({ type: 'user_changed', userId: sender.id });
  return count === 1 || Boolean((await recordOf(held.id)).lockedAt);
}

// It's locked, and someone has reported it once more. An admin may be undoing
// that at this very moment: with `triedAt` moved on, they no longer can, and
// have to read what's been said (lib/undoLock.js). False if it was undone just
// before.
export async function sayAgain(heldId) {
  const { count } = await prisma.heldPhoto.updateMany({ where: { id: heldId, lockedAt: { not: null } }, data: { triedAt: new Date(Date.now() + 1) } });
  return count === 1;
}

async function atMost(ms, work) {
  let timer;
  await Promise.race([work, new Promise((resolve) => (timer = setTimeout(resolve, ms)))]);
  clearTimeout(timer);
}

// Links this report to the picture it's about, so that all the reports about one
// picture are dealt with together. For a gallery photo that's every open one,
// but a member or a group can be reported for other things, or other pictures.
// Those about a locked one are with the locked photos until the authorities'
// reference is saved. When nothing is left to decide, it's closed: that may have
// been a moment ago, so this resolves the picture's record as it is now.
export async function takeReports({ id: heldPhotoId }, { id, kind, targetId }) {
  const theirs = { status: 'OPEN', ...(kind === 'PHOTO' ? { kind, targetId } : { id }) };
  await prisma.contentReport.updateMany({ where: theirs, data: { heldPhotoId } });
  const held = await recordOf(heldPhotoId);
  if (isSettled(held)) await prisma.contentReport.updateMany({ where: theirs, data: { status: 'ACTIONED', resolvedAt: new Date() } });
  return held;
}

// The authorities have been told about it, or an admin removed it for good.
export const isSettled = (held) => Boolean(held.reportedAt || (held.removedAt && !held.lockedAt));

function notYet(held, error) {
  console.error(`Couldn’t finish hiding picture ${held.id}; it’s tried again every few minutes.`, error?.message || error);
}

// What's still to be finished, called every few minutes
// (app/api/internal/report-reminders): pictures the photo service has to be told
// about, and ones that were being put back when it was cut off. Not one that
// began just now: that request may still be at it. The ones tried longest ago
// first, so one that can't be finished never holds up the rest. Resolves how
// many were finished.
export async function finishHeldPictures(now = new Date()) {
  const before = { lt: new Date(now - CUT_OFF) };
  const waiting = await prisma.heldPhoto.findMany({
    where: { kind: { in: ['GALLERY', 'PROFILE', 'GROUP'] }, triedAt: before, OR: [{ hiddenAt: null, releasedAt: null }, { returningAt: { not: null } }] },
    orderBy: { triedAt: 'asc' },
    take: 5
  });
  let finished = 0;
  for (const { triedAt, ...rest } of waiting) {
    // Another check may have just started on it, or an admin. Or one who began
    // long ago has only now put it back.
    const { count } = await prisma.heldPhoto.updateMany({ where: { id: rest.id, triedAt, releasedAt: rest.releasedAt, imageUrl: rest.imageUrl }, data: { triedAt: now } });
    if (!count) continue;
    const held = { ...rest, triedAt: now };
    try {
      if (held.returningAt) await takeDownStrays(held);
      await (held.releasedAt ? showAgain(held) : finish(held, { tidied: Boolean(held.returningAt) }));
      finished += 1;
    } catch (error) {
      notYet(held, error);
    }
  }
  return finished;
}

// Makes everything match the record of a hidden picture.
async function finish(held, { tidied = false } = {}) {
  await leaveOurPages(held);
  const learnt = held.hiddenAt ? {} : held.kind === 'GALLERY' ? await leaveGallery(held) : await leavePublicStorage(held);
  await prisma.heldPhoto.updateMany({
    where: { id: held.id, releasedAt: null, ...(tidied ? { triedAt: held.triedAt } : {}) },
    data: { ...learnt, hiddenAt: held.hiddenAt || new Date(), ...(tidied ? { returningAt: null } : {}) }
  });
}

// ---- What a report is about ----

const CHANGED = {
  changed: true,
  why: 'The picture has been changed since this was reported, so the one it’s about isn’t there now. If someone in the new one may be under 18, report that one from where it shows.'
};

// Each resolves { picture } if it's showing, with { held } too if an admin has
// put it back before; { held } alone if it's hidden; or why there's nothing.
const FIND = {
  async PHOTO(photoId, { eventId }) {
    const held = await heldAs(galleryRef(photoId));
    // Undefined if the service can't say just now: it's hidden all the same, and
    // looked up later.
    const photo = await getGalleryPhoto(photoId).catch((error) => (error.status === 404 ? null : undefined));
    const night = photo ? await nightOf(photo, eventId) : photo;
    if (held) return { held, night, picture: held.releasedAt ? { kind: 'GALLERY', imageUrl: held.imageUrl, senderId: null } : null };
    if (photo === null) return { night, why: 'That photo isn’t in the gallery any more.' };
    // Dev and UAT show the live site's photos and can never change them.
    if (photo?.site?.slug && photo.site.slug !== PINSTRIPE_SITE_SLUG) return { night, why: 'That photo is on the live site, so it can only be hidden there.' };
    return { night, picture: { kind: 'GALLERY', imageUrl: galleryRef(photoId), place: 'A night’s photos', senderName: NOT_KNOWN, ...addedToGallery(photo) } };
  },

  async MEMBER(memberId, asked) {
    const { seen, reportedAt } = asked;
    const member = await prisma.user.findUnique({ where: { id: memberId }, select: { ...PERSON, avatarUrl: true, avatarPhotoId: true } });
    const facts = { kind: 'PROFILE', place: 'An earlier profile photo of theirs', senderId: memberId, senderName: fullName(member), senderEmail: member?.email || null };
    const earlier = (otherwise) => earlierPicture(seen, { targetId: memberId, memberRef: memberId, facts, otherwise, lookAgain: () => FIND.MEMBER(memberId, asked) });
    if (!member?.avatarUrl) return earlier(() => lastHidden('PROFILE', memberId, { ...asked, why: 'They don’t have a profile photo now, so there’s nothing to hide.' }));
    const { avatarUrl, avatarPhotoId } = member;
    const photoId = avatarPhotoId || avatarIdOf(avatarUrl);
    const imageUrl = refOf(photoId, avatarUrl);
    const held = await heldAs(imageUrl);
    if (isAnother(seen, photoId, held)) return earlier(() => CHANGED);
    if (photoId && reportedAt) {
      try {
        // One that was put back is as old as it was before.
        if (new Date(held?.sentAt || (await getMemberPhoto(photoId)).createdAt) > reportedAt) return CHANGED;
      } catch (error) {
        if (error.status !== 404) return { why: 'Couldn’t check that this is the photo that was reported. Try again in a few minutes.' };
      }
    }
    const cards = await prisma.linkPreview.findMany({ where: { imageUrl: avatarUrl }, select: { url: true } });
    return {
      held,
      picture: {
        kind: 'PROFILE',
        imageUrl,
        place: 'Their profile photo',
        senderId: member.id,
        senderName: fullName(member),
        senderEmail: member.email,
        ...(cards.length ? { wasAt: { cards } } : {}),
        takeDown: () => [
          prisma.user.updateMany({ where: { id: memberId, avatarUrl }, data: { avatarUrl: null, avatarPhotoId: null } }),
          prisma.linkPreview.updateMany({ where: { imageUrl: avatarUrl }, data: { imageUrl: null } })
        ],
        told: { type: 'avatar_gone', userId: memberId }
      }
    };
  },

  async ROOM(roomId, asked) {
    const { seen, reportedAt } = asked;
    const room = await prisma.chatRoom.findUnique({ where: { id: roomId }, select: { id: true, kind: true, title: true, photoUrl: true, photoSetById: true, photoSetAt: true, event: { select: { title: true } } } });
    const facts = { kind: 'GROUP', roomId, place: `An earlier picture of ${room ? chatName(room) : 'a chat'}`, senderId: null, senderName: NOT_KNOWN };
    const earlier = (otherwise) => earlierPicture(seen, { targetId: roomId, memberRef: `room-${roomId}`, facts, otherwise, lookAgain: () => FIND.ROOM(roomId, asked) });
    if (!room?.photoUrl) return earlier(() => lastHidden('GROUP', roomId, { ...asked, why: 'This chat doesn’t have a picture of its own now, so there’s nothing to hide.' }));
    const imageUrl = refOf(avatarIdOf(room.photoUrl), room.photoUrl);
    const held = await heldAs(imageUrl);
    if (isAnother(seen, avatarIdOf(room.photoUrl), held)) return earlier(() => CHANGED);
    if (reportedAt && room.photoSetAt > reportedAt) return CHANGED;
    const setter = await personById(room.photoSetById);
    return {
      held,
      picture: {
        kind: 'GROUP',
        imageUrl,
        roomId,
        place: `The picture of ${chatName(room)}`,
        senderId: setter?.id || null,
        senderName: setter ? fullName(setter) : NOT_KNOWN,
        senderEmail: setter?.email || null,
        sentAt: room.photoSetAt,
        takeDown: () => [prisma.chatRoom.updateMany({ where: { id: roomId, photoUrl: room.photoUrl }, data: { photoUrl: null, photoSetById: null, photoSetAt: null } })],
        told: { type: 'room_changed', roomId, photoUrl: null }
      }
    };
  }
};

const chatName = (room) =>
  room.kind === 'EVENT' ? `the ${room.event?.title || 'night’s'} chat` : room.kind === 'COMMUNITY' ? 'the community chat' : room.title ? `the group “${room.title}”` : 'a group chat';

// Is the picture they saw not the one that's there? Only when we can tell: not
// for an address from before the photo service.
function isAnother(seen, photoId, held) {
  const seenId = avatarIdOf(seen);
  if (!photoId || !seenId || seenId === photoId) return false;
  return !held?.pastRefs?.includes(toPinstripeRef(seenId)); // the same one, before it was put back
}

// The one they saw isn't the one that's there. It may be hidden already, or
// still be stored: it's deleted once it's replaced, but that can fail. Only one
// that was really this member's, or this chat's.
async function earlierPicture(seen, { targetId, memberRef, facts, otherwise, lookAgain }) {
  const photoId = avatarIdOf(seen);
  if (!photoId) return otherwise();
  const imageUrl = toPinstripeRef(photoId);
  const held = await heldAs(imageUrl);
  if (held?.targetId === targetId) {
    if (!held.releasedAt || held.returningAt) return { held };
    // Or it was put back just after we looked for it.
    return (await showsNow(held)) ? lookAgain() : CHANGED;
  }
  if (held) return CHANGED;
  const photo = await getMemberPhoto(photoId).catch(() => null);
  return photo?.kind === 'avatar' && photo.memberRef === memberRef ? { picture: { ...facts, imageUrl } } : CHANGED;
}

// The night a gallery photo is from, by the gallery it's in. `eventId` is what
// the report said: only used to find a night whose gallery has another name.
async function nightOf(photo, eventId) {
  const slug = photo.event?.slug;
  const select = { id: true, slug: true, galleryUrl: true, isTest: true };
  const night = slug ? await prisma.event.findUnique({ where: { slug }, select }) : null;
  if (night) return night;
  const said = slug && eventId ? await prisma.event.findUnique({ where: { id: eventId }, select }) : null;
  return said && [getPinstripeEventSlug(said), getPinstripeAssetsSlug(said)].includes(slug) ? said : null;
}

const refOf = (photoId, url) => (photoId ? toPinstripeRef(photoId) : url);

// It has no picture now, so they can't say which one they mean. If that's
// because one is hidden and no admin has decided about it, it's that one; or,
// if someone may be under 18 or it's sexual, one that's locked already, or
// that's only just being put back. Never one that was removed for good before:
// this is about something new.
async function lastHidden(kind, targetId, { lock, sexual, why }) {
  const held = await prisma.heldPhoto.findFirst({
    where: { kind, targetId, removedAt: null, reportedAt: null, OR: lock || sexual ? [{ releasedAt: null }, { returningAt: { not: null } }] : [{ releasedAt: null, lockedAt: null }] },
    orderBy: { heldAt: 'desc' }
  });
  return held ? { held } : { why };
}

// The name is only what was typed when it was added: nobody's account.
const addedToGallery = (photo) =>
  photo
    ? {
        sentAt: photo.createdAt ? new Date(photo.createdAt) : null,
        ...(photo.uploaderName ? { senderName: photo.uploaderName } : {}),
        ...(photo.event?.title ? { place: `The photos from ${photo.event.title}` } : {})
      }
    : {};

// ---- Taking it down ----

// Wherever we show it, by its address. (A profile photo or a chat's picture has
// usually gone from ours already, as it was recorded.)
//   shown  the address it was only just shown at, in case it went from our pages
//          before the open chats and the link cards were told about it
async function leaveOurPages(held, shown = null) {
  if (held.kind === 'GALLERY') return leavePages(held, held.targetId);
  const url = (await showsNow(held)) || shown;
  if (!url) return;
  if (held.kind === 'PROFILE') {
    const avatarUrl = url;
    await prisma.user.updateMany({ where: { id: held.targetId, avatarUrl }, data: { avatarUrl: null, avatarPhotoId: null } });
    await prisma.linkPreview.updateMany({ where: { imageUrl: avatarUrl }, data: { imageUrl: null } });
    await tellChat({ type: 'avatar_gone', userId: held.targetId });
  } else {
    await prisma.chatRoom.updateMany({ where: { id: held.targetId, photoUrl: url }, data: { photoUrl: null, photoSetById: null, photoSetAt: null } });
    const room = await prisma.chatRoom.findUnique({ where: { id: held.targetId }, select: { photoUrl: true } });
    if (room) await tellChat({ type: 'room_changed', roomId: held.targetId, photoUrl: room.photoUrl });
  }
}

// The address of a profile photo or a chat's picture, if it's the one there now.
async function showsNow({ kind, targetId, imageUrl }) {
  const [photoId, url] =
    kind === 'PROFILE'
      ? await prisma.user.findUnique({ where: { id: targetId }, select: { avatarUrl: true, avatarPhotoId: true } }).then((member) => [member?.avatarPhotoId, member?.avatarUrl])
      : await prisma.chatRoom.findUnique({ where: { id: targetId }, select: { photoUrl: true } }).then((room) => [null, room?.photoUrl]);
  return url && refOf(photoId || avatarIdOf(url), url) === imageUrl ? url : null;
}

// Out of the gallery. Its addresses close as it leaves, so it's copied first.
// Whether or not that can be done, or if it takes too long, it goes.
async function leaveGallery(held) {
  const photoId = held.targetId;
  const learnt = held.sentAt ? {} : addedToGallery(await getGalleryPhoto(photoId).catch(unlessGone));
  const original = held.lockedAt || held.keptRef ? null : await fileOf(galleryPhotoFileUrl(photoId)).catch((error) => noCopy(held, error));
  const copying = original && keepCopy(held, photoId, original).catch((error) => noCopy(held, error));
  await atMost(10_000, copying);
  await hideGalleryPhoto(photoId).catch(unlessGone);
  await atMost(20_000, copying);
  return learnt;
}

function noCopy(held, error) {
  console.error(`Couldn’t copy picture ${held.id}, so it can’t be put back from the reports page.`, error?.message || error);
  return null;
}

// Everywhere a gallery photo's address is saved: covers (and so share cards),
// featured photos, the home page, and the cards for links in chats. They're
// noted first (wasAt), for putting it back.
async function leavePages(held, photoId) {
  const nights = await prisma.event.findMany({
    where: { OR: [{ coverImageUrl: { contains: photoId } }, { featuredPhotoIds: { has: photoId } }] },
    select: { id: true, coverImageUrl: true, coverFocus: true, featuredPhotoIds: true }
  });
  const covers = nights.filter((night) => photoIdOf(night.coverImageUrl) === photoId);
  const featured = nights.filter((night) => night.featuredPhotoIds?.includes(photoId));
  const cards = (await prisma.linkPreview.findMany({ where: { imageUrl: { contains: photoId } }, select: { url: true, imageUrl: true } })).filter((card) => photoIdOf(card.imageUrl) === photoId);
  const home = await onHomePage(photoId);
  if (covers.length || featured.length || cards.length || home) {
    const before = held.wasAt || {}; // it was stopped half way
    const found = {
      covers: covers.map(({ id, coverImageUrl, coverFocus }) => ({ id, url: coverImageUrl, focus: coverFocus ?? null })),
      featured: featured.map(({ id, featuredPhotoIds }) => ({ id, at: featuredPhotoIds.indexOf(photoId) })),
      cards
    };
    const all = (name, key) => [...found[name], ...(before[name] || []).filter((each) => !found[name].some((other) => other[key] === each[key]))];
    await prisma.heldPhoto.update({ where: { id: held.id }, data: { wasAt: { covers: all('covers', 'id'), featured: all('featured', 'id'), cards: all('cards', 'url'), home: home || before.home || null } } });
  }

  for (const { id, featuredPhotoIds } of nights) {
    const isCover = covers.some((night) => night.id === id);
    await prisma.event.update({
      where: { id },
      data: { ...(isCover ? { coverImageUrl: null, coverFocus: Prisma.DbNull } : {}), featuredPhotoIds: (featuredPhotoIds || []).filter((each) => each !== photoId) }
    });
  }
  if (home) await leaveHomePage(photoId);
  if (cards.length) await prisma.linkPreview.updateMany({ where: { url: { in: cards.map((card) => card.url) } }, data: { imageUrl: null } });
  await tellNightChats(covers.map((night) => night.id));
}

// A night's chat shows the night's cover in everyone's list.
async function tellNightChats(nights) {
  const chats = nights.length ? await prisma.chatRoom.findMany({ where: { eventId: { in: nights } }, select: { id: true, photoUrl: true } }) : [];
  for (const { id, photoUrl } of chats) await tellChat({ type: 'room_changed', roomId: id, photoUrl: photoUrl ?? null });
}

async function leavePublicStorage(held) {
  const photoId = pinstripeRefId(held.imageUrl);
  if (!photoId) return {}; // an address from before the photo service
  // Out of the member's (or chat's) name first, so deleting that leaves it.
  const photo = await reassignMemberPhoto(photoId, KEPT_AS).catch(unlessGone);
  if (!photo) return {};
  const sentAt = held.sentAt || (photo.createdAt ? new Date(photo.createdAt) : null);
  // Without the file as it was uploaded, the one that's shown is what there is.
  // With neither, there's nothing to copy, and only the address to close.
  const size = (variant) => fileOf(memberPhotoFileUrl(photoId, variant, 60)).catch(unlessGone);
  const file = (await size('original')) || (await size('display'));
  if (file) await keepCopy(held, photoId, file, { sentAt });
  await deleteMemberPhoto(photoId);
  return { sentAt };
}

// Copies the file to private storage, and checks it there byte for byte. If it
// isn't the same, that copy goes and it's made again, once now and then the
// next time.
async function keepCopy(held, photoId, original, facts = {}, again = true) {
  const fingerprint = sha256(original.bytes);
  const keptId = pinstripeRefId(held.keptRef) || (await copyOf(held, photoId, original, { fingerprint, ...facts }));
  const copy = await keptFile(keptId).catch(unlessGone);
  if (copy && sha256(copy.bytes) === fingerprint) return;
  await prisma.heldPhoto.updateMany({ where: { id: held.id, keptRef: toPinstripeRef(keptId) }, data: { keptRef: null, fingerprint: null } });
  if (copy) await deleteMemberPhoto(keptId);
  if (!again) throw new Error('The private copy wasn’t the same as the original.');
  await keepCopy({ ...held, keptRef: null }, photoId, original, facts, false);
}

// Resolves the id of the copy on record: ours, or one made at the same moment
// (then ours goes, so there's never a spare).
async function copyOf(held, photoId, { bytes, type }, facts) {
  const copy = await uploadMemberPhoto(KEPT_AS, 'private', { buffer: bytes, filename: `${photoId}.${type.split('/')[1] || 'jpg'}`, mimeType: type });
  const { count } = await prisma.heldPhoto.updateMany({ where: { id: held.id, keptRef: null }, data: { keptRef: toPinstripeRef(copy.id), ...facts } });
  if (count) return copy.id;
  await deleteMemberPhoto(copy.id);
  return pinstripeRefId((await prisma.heldPhoto.findUnique({ where: { id: held.id } })).keptRef);
}

// 404: not there any more. 403: another site's (on dev and UAT), never changed from here.
function unlessGone(error) {
  if (![403, 404].includes(error.status)) throw error;
  return null;
}

const sha256 = (bytes) => crypto.createHash('sha256').update(bytes).digest('hex');
const keptFile = (keptId) => fileOf(memberPhotoFileUrl(keptId, 'original', 60));

// The file as it was uploaded.
async function fileOf(url) {
  const res = await fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(20_000) });
  if (!res.ok) throw Object.assign(new Error(`Couldn’t read a photo (${res.status})`), { status: res.status });
  return { bytes: Buffer.from(await res.arrayBuffer()), type: res.headers.get('content-type')?.split(';')[0] || 'image/jpeg' };
}

// ---- Putting it back ----

export const LOCKED = 'This photo is locked, because someone in it may be under 18. See “Locked photos” for what to do.';
const REMOVED = 'An admin has removed this photo for good, so it stays hidden.';
const NO_COPY = 'There’s no copy of this one to put back: the photo service couldn’t make one. It’s still stored there, hidden.';

// Nothing wrong with it: everyone can see it again, where it was. If they've
// chosen another since, or none, that stays. Resolves null, or why it can't be
// done. Throws if the photo service can't be reached: it's still hidden then.
export async function putPictureBack(held) {
  if (held.lockedAt) return LOCKED;
  if (held.releasedAt) return null;
  if (held.removedAt) return REMOVED;
  if (!held.hiddenAt) return 'We’re still taking this one down. Try again in a few minutes.';
  const sexual = await whyNotBack(held);
  if (sexual) return sexual;
  // One statement, so a photo locked or removed at the same moment stays so.
  const still = { lockedAt: null, removedAt: null, OR: [{ unchecked: false }, { saidSexual: false }] };
  const { began, back, why } = await bringBack(held, still, async (where, data) => (await prisma.heldPhoto.updateMany({ where, data: { ...data, unchecked: false } })).count === 1);
  if (why) return why;
  if (!began) return putPictureBack(await recordOf(held.id));
  const now = await recordOf(held.id);
  return now.lockedAt ? LOCKED : back ? null : now.removedAt ? REMOVED : whyNotBack(now);
}

// Adds a hidden picture again, and shows it where it was.
//   still   what has to be true of its record until the end. If something else
//           is decided meanwhile, what was added goes again.
//   settle  (where, data) writes down that it's back: `data`, only if `where`
//           still holds. Resolves whether it did.
// Resolves { began, back }, both false if someone else got there first, or
// { why } if it can't be put back. Throws if the photo service can't be reached.
export async function bringBack(held, still, settle) {
  // One at a time: `triedAt` says when someone last began. What an earlier try
  // may have left is tidied up first, and `returningAt` stays as old as that
  // until it has been.
  const now = new Date();
  if (held.returningAt && held.triedAt > new Date(now - CUT_OFF)) return { why: 'This one is being put back already. Look again in a few minutes.' };
  const decided = { id: held.id, releasedAt: null, ...still };
  const begun = await prisma.heldPhoto.updateMany({ where: { ...decided, triedAt: held.triedAt }, data: { triedAt: now, returningAt: held.returningAt || now } });
  if (!begun.count) return { began: false, back: false };
  const trying = { ...held, triedAt: now, returningAt: held.returningAt || now };
  // (A locked one can then be tried again from the same page.)
  const stop = () => prisma.heldPhoto.updateMany({ where: { id: held.id, triedAt: now }, data: { returningAt: null, ...(held.lockedAt ? { triedAt: held.triedAt } : {}) } });

  let back;
  if (held.returningAt) await takeDownStrays(trying);
  try {
    back = await RETURN[held.kind](trying);
  } catch (error) {
    // It may be there all the same, now or in a moment. If it isn't found, the
    // next check looks again.
    const tidy = error.mayBeThere ? takeDownStrays(trying) : Promise.resolve(true);
    await tidy.then((done) => done && stop()).catch((e) => notYet(held, e));
    throw error;
  }
  const { why, added = null, undo } = back;
  if (why) {
    await stop();
    return { why };
  }
  const takeAway = () => Promise.resolve(undo?.()).then(stop).catch((e) => notYet(held, e));
  // Its new address is noted first, so it can be taken away whatever happens
  // next (takeDownStrays).
  const note = async () => added && held.kind !== 'GALLERY' && (await prisma.heldPhoto.updateMany({ where: { id: held.id }, data: { pastRefs: { push: added.imageUrl } } }));
  const settled = await note()
    .then(() => settle({ ...decided, triedAt: now }, { releasedAt: new Date(), ...(added ? { ...added, pastRefs: [...(held.pastRefs || []), held.imageUrl] } : {}) }))
    .catch(async (error) => {
      await takeAway();
      throw error;
    });
  if (!settled) {
    await takeAway();
    return { began: true, back: false };
  }
  // It's back. If this is cut off, the next check finishes it.
  await recordOf(held.id).then(showAgain).catch((error) => console.error(`Couldn’t show picture ${held.id} everywhere it was; it’s tried again in a few minutes.`, error?.message || error));
  return { began: true, back: true };
}

// Puts it where it was, and only then lets go of the copy and of where that was.
async function showAgain(held) {
  const shown = await SHOW[held.kind](held);
  const { count } = await prisma.heldPhoto.updateMany({
    where: { id: held.id, triedAt: held.triedAt, releasedAt: { not: null } },
    data: { returningAt: null, keptRef: null, fingerprint: null, wasAt: Prisma.DbNull }
  });
  if (!count) {
    // Hidden again meanwhile, and maybe just before it was shown here.
    const now = await recordOf(held.id);
    if (!now.releasedAt) await leaveOurPages(now, shown);
    return;
  }
  const keptId = pinstripeRefId(held.keptRef);
  if (keptId) await deleteMemberPhoto(keptId).catch((error) => console.error('Couldn’t delete the copy of a picture that was put back', error?.message || error));
}

// What was added while it was being put back, and has to go again. Resolves
// whether there was anything.
//   - A profile photo or a chat's picture was noted (pastRefs) as soon as we
//     heard its address, and nothing in there is ever used again. (Nobody has
//     the address of one we didn't hear about.)
//   - A gallery shows whatever is added to it, so it's looked for: we may never
//     have heard its id. It's the one added since then by the same name that's
//     the same picture, byte for byte. Nothing else on it says so, as members
//     can read all of that.
const CLOCKS = 5 * 60_000; // ours and the photo service's may differ
async function takeDownStrays(held) {
  let found = false;
  if (held.kind !== 'GALLERY') {
    for (const ref of held.pastRefs || []) {
      if (ref !== held.imageUrl && pinstripeRefId(ref)) found = Boolean(await deleteMemberPhoto(pinstripeRefId(ref)).catch(unlessGone)) || found;
    }
    return found;
  }
  const photo = await getGalleryPhoto(held.targetId).catch(unlessGone);
  const added = photo ? await galleryPhotosSince(photo.event.slug, new Date(held.returningAt - CLOCKS)) : [];
  for (const { id, uploaderName } of added) {
    if (id === held.targetId || (uploaderName || null) !== (photo.uploaderName || null)) continue;
    const { bytes } = await fileOf(galleryPhotoFileUrl(id));
    if (sha256(bytes) !== held.fingerprint) continue;
    await hideGalleryPhoto(id).catch(unlessGone);
    found = true;
  }
  return found;
}

// The picture as it was reported, never anything else.
async function original(held) {
  const file = await keptFile(pinstripeRefId(held.keptRef));
  if (sha256(file.bytes) !== held.fingerprint) throw Object.assign(new Error('The private copy isn’t the picture that was reported.'), { status: 502 });
  return file;
}

// Each adds the picture again. Resolves why it can't be, or `added` (its new
// address, for the record) and `undo`. Nothing is added if they've chosen
// another since.
const RETURN = {
  async GALLERY(held) {
    if (!held.keptRef) return { why: NO_COPY };
    const photo = await getGalleryPhoto(held.targetId).catch(unlessGone);
    if (!photo) return { why: 'That gallery isn’t there any more, so there’s nowhere to put it back.' };
    const { bytes, type } = await original(held);
    const back = await uploadGalleryPhoto(photo, { buffer: bytes, mimeType: type }).catch((error) => {
      throw Object.assign(error, { mayBeThere: true });
    });
    return { added: { imageUrl: galleryRef(back.id), targetId: back.id }, undo: () => hideGalleryPhoto(back.id) };
  },

  async PROFILE(held) {
    const member = await prisma.user.findUnique({ where: { id: held.targetId }, select: { avatarUrl: true } });
    if (!member) return { why: 'Their account has gone, so there’s nowhere to put it back.' };
    return member.avatarUrl || held.replacedAt ? {} : asAvatar(held, held.targetId);
  },

  async GROUP(held) {
    const room = await prisma.chatRoom.findUnique({ where: { id: held.targetId }, select: { photoUrl: true } });
    if (!room) return { why: 'That chat has gone, so there’s nowhere to put it back.' };
    return room.photoUrl || held.replacedAt ? {} : asAvatar(held, `room-${held.targetId}`);
  }
};

async function asAvatar(held, memberRef) {
  // Without a copy it was never moved: it's another site's (on dev and UAT), or
  // from before the photo service. It's where it was.
  if (!held.keptRef) return (await stillThere(held)) ? {} : { why: NO_COPY };
  const { bytes, type } = await original(held);
  const photo = await uploadMemberPhoto(memberRef, 'avatar', { buffer: bytes, filename: `${pinstripeRefId(held.keptRef)}.${type.split('/')[1] || 'jpg'}`, mimeType: type });
  return { added: { imageUrl: toPinstripeRef(photo.id) }, undo: () => deleteMemberPhoto(photo.id) };
}

// The picture at the address on record, { id, url }, or null.
async function stillThere(held) {
  const photoId = pinstripeRefId(held.imageUrl);
  if (!photoId) return { id: null, url: held.imageUrl };
  const photo = await getMemberPhoto(photoId).catch(unlessGone);
  return photo?.url && photo.memberRef !== KEPT_AS ? photo : null;
}

// Each shows it where it was, unless something else is there now. All of these
// can be done twice. For a profile photo or a chat's picture, resolves the
// address it's shown at.
const SHOW = {
  GALLERY: (held) => returnToPages(held),

  async PROFILE(held) {
    const photo = held.replacedAt ? null : await stillThere(held);
    if (!photo) return;
    const { count } = await prisma.user.updateMany({ where: { id: held.targetId, avatarUrl: null }, data: { avatarUrl: photo.url, avatarPhotoId: photo.id } });
    const now = await prisma.user.findUnique({ where: { id: held.targetId }, select: { avatarUrl: true } });
    if (!count && now?.avatarUrl !== photo.url) return letGo(held, photo);
    const cards = (held.wasAt?.cards || []).map((card) => card.url);
    if (cards.length) await prisma.linkPreview.updateMany({ where: { url: { in: cards }, imageUrl: null }, data: { imageUrl: photo.url } });
    return photo.url;
  },

  async GROUP(held) {
    const photo = held.replacedAt ? null : await stillThere(held);
    if (!photo) return;
    const setter = await personById(held.senderId);
    const { count } = await prisma.chatRoom.updateMany({ where: { id: held.targetId, photoUrl: null }, data: { photoUrl: photo.url, photoSetById: setter?.id || null, photoSetAt: held.sentAt } });
    const now = await prisma.chatRoom.findUnique({ where: { id: held.targetId }, select: { photoUrl: true } });
    if (!count && now?.photoUrl !== photo.url) return letGo(held, photo);
    await tellChat({ type: 'room_changed', roomId: held.targetId, photoUrl: photo.url });
    return photo.url;
  }
};

// They added another at this very moment, and that one stays.
const letGo = async (held, photo) => {
  if (held.keptRef && photo.id) await deleteMemberPhoto(photo.id).catch(unlessGone);
  return null;
};

// The photo's other sizes and kinds of address differ only by its id.
const moved = (value, from, to) => JSON.parse(JSON.stringify(value).split(from).join(to));

// The covers and cards that have nothing there now, the featured photos and the
// home page.
async function returnToPages(held) {
  if (!held.wasAt) return;
  const photoId = held.targetId;
  const was = moved(held.wasAt, held.pastRefs.at(-1).replace(galleryRef(''), ''), photoId);
  const covers = [];
  for (const { id, url, focus } of was.covers || []) {
    const { count } = await prisma.event.updateMany({ where: { id, coverImageUrl: null }, data: { coverImageUrl: url, coverFocus: focus ?? Prisma.DbNull } });
    if (count) covers.push(id);
  }
  for (const { id, at } of was.featured || []) {
    const night = await prisma.event.findUnique({ where: { id }, select: { featuredPhotoIds: true } });
    const featured = night?.featuredPhotoIds || [];
    if (night && !featured.includes(photoId)) await prisma.event.update({ where: { id }, data: { featuredPhotoIds: featured.toSpliced(at, 0, photoId) } });
  }
  for (const { url, imageUrl } of was.cards || []) await prisma.linkPreview.updateMany({ where: { url, imageUrl: null }, data: { imageUrl } });
  if (was.home) await returnToHomePage(was.home);
  await tellNightChats(covers);
}
