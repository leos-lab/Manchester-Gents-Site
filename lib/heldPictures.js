// A gallery photo, a member's profile photo or a chat's picture that's been
// reported is held as a chat photo is (lib/heldPhotos.js): hidden from everyone
// at once. Then an admin puts it back, or keeps it hidden. If someone in it may
// be under 18 it's locked: nobody can open it or put it back, admins included,
// and it's kept with what's known about it.
//
// First our own pages stop using it, and then the photo service stops showing
// it. If the service can't be reached, finishHeldPictures tries again every few
// minutes, so nothing depends on it being up when someone reports a photo.
//   - A gallery photo is hidden there, and its files stay. The service has no
//     way to show one again, so a copy is made first, to put back.
//   - A profile photo or a chat's picture opens for anyone with its address
//     while it's where it is. So the file is copied to private storage and
//     checked, byte for byte, before the public one goes.
// Put back, a picture is added again from that copy, so it has a new address:
// HeldPhoto.imageUrl is always the latest, and pastRefs has the ones before.
import crypto from 'node:crypto';
import { Prisma } from '@prisma/client';
import prisma from './prisma';
import { notifyChat } from './chatNotify';
import { afterReply } from './analytics/afterReply';
import { fullName, galleryRef, KEPT_AS } from './heldPhotos';
import { leaveHomePage, onHomePage, returnToHomePage } from './homeContent';
import { avatarIdOf, pinstripeRefId, toPinstripeRef } from './memberPhotoRef';
import { photoIdOf } from './photoUrls';
import { getPinstripeAssetsSlug, getPinstripeEventSlug, PINSTRIPE_SITE_SLUG } from './pinstripe';
import { ABOUT_THE_PICTURE } from './reportReasons';
import {
  deleteMemberPhoto,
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
const tellChat = (notice) => notifyChat(notice).catch((error) => console.error('Chat notify failed', error));

// The record of a picture, by any address it has had.
const heldAs = (ref) => prisma.heldPhoto.findFirst({ where: { OR: [{ imageUrl: ref }, { pastRefs: { has: ref } }] } });

// Hides the picture a report is about. Resolves { held, hidden } (its HeldPhoto
// row), or { held: null, why } when there's nothing here to hide, `why` being
// for admins. For a gallery photo, `night` is the night it's from: null for
// none of ours, undefined when the photo service can't say.
//   kind        'PHOTO' | 'MEMBER' | 'ROOM', as the report has it
//   by          the id of the member who reported it, or the admin
//   seen        the address of the picture they were looking at, if it's known
//   reportedAt  when it was reported, if that was earlier
//   lock        someone in it may be under 18. This can't be undone.
//   again       even if an admin has put it back (always, for a lock). Without
//               it, one that was put back stays: `hidden` is then false.
//   about       its HeldPhoto row, if the report already has one
// A picture put there since they saw it is left alone: `changed` is then true.
// The photo service is told after that. `finished` resolves once it's done, or
// after a few seconds; it carries on after the reply, or if they close the app.
export async function holdPicture({ kind, targetId, eventId = null, by, reason, seen = null, reportedAt = null, lock = false, again = lock, about = null }) {
  if (about && !about.releasedAt) return lock ? lockHeld(about, { by, reason }) : { held: about, hidden: true };
  const { picture, held: before = null, night, ...none } = await FIND[kind](targetId, { eventId, seen, reportedAt });
  if (before && !before.releasedAt) return { ...(lock ? await lockHeld(before, { by, reason }) : { held: before, hidden: true }), night };
  if (before && !again) return { held: before, hidden: false, night };
  if (!picture) return { held: null, hidden: false, night, ...none };

  const now = new Date();
  const reporter = await personById(by);
  const { takeDown = () => [], told = null, senderEmail = null, ...facts } = picture;
  const said = { reporterId: by, reporterName: fullName(reporter), reason };
  const locked = { ...said, lockedAt: now, senderEmail, releasedAt: null };
  const { imageUrl } = picture;
  const id = crypto.randomUUID();
  const [first] = await prisma.$transaction([
    before
      ? prisma.heldPhoto.updateMany({ where: { id: before.id, releasedAt: { not: null } }, data: { ...said, heldAt: now, triedAt: now, releasedAt: null, hiddenAt: null, wasAt: facts.wasAt || Prisma.DbNull } })
      : prisma.heldPhoto.upsert({
          where: { imageUrl },
          // Hidden a moment ago, from another report: nothing changes. (With no
          // update at all, Prisma looks first and then adds, and the second fails.)
          update: { imageUrl },
          create: { ...facts, ...said, id, targetId, heldAt: now, triedAt: now, ...(lock ? { lockedAt: now, senderEmail } : {}) }
        }),
    ...(lock ? [prisma.heldPhoto.updateMany({ where: { imageUrl, lockedAt: null }, data: locked })] : []),
    ...takeDown(),
    ...(lock ? stopPosting(facts.senderId, now) : [])
  ]);
  const held = await prisma.heldPhoto.findUnique({ where: { imageUrl } });
  if (told) await tellChat(told);
  if (lock && facts.senderId) await tellChat({ type: 'user_changed', userId: facts.senderId });
  // Reported by someone else at the same moment: that request finishes it.
  const ours = before ? first.count === 1 : first.id === id;
  if (!ours) return { held, hidden: true, night };
  const finishing = finish(held).catch((error) => notYet(held, error));
  afterReply(() => finishing);
  return { held, hidden: true, night, finished: atMost(8000, finishing) };
}

// Only someone we know added it: in chats they're stopped from posting too.
const stopPosting = (senderId, now) => (senderId ? [prisma.user.updateMany({ where: { id: senderId, chatBannedAt: null }, data: { chatBannedAt: now } })] : []);

// It's hidden already, and now someone says that someone in it may be under 18.
async function lockHeld(held, { by, reason }) {
  if (held.lockedAt) return { held, hidden: true };
  const now = new Date();
  const [reporter, sender] = await Promise.all([personById(by), personById(held.senderId)]);
  await prisma.$transaction([
    prisma.heldPhoto.updateMany({
      where: { id: held.id, lockedAt: null },
      data: { lockedAt: now, releasedAt: null, reason, reporterId: by, reporterName: fullName(reporter), senderEmail: sender?.email || null }
    }),
    ...stopPosting(sender?.id, now)
  ]);
  if (sender) await tellChat({ type: 'user_changed', userId: sender.id });
  return { held: await prisma.heldPhoto.findUnique({ where: { id: held.id } }), hidden: true };
}

async function atMost(ms, work) {
  let timer;
  await Promise.race([work, new Promise((resolve) => (timer = setTimeout(resolve, ms)))]);
  clearTimeout(timer);
}

// The open reports a hidden picture is about are dealt with together. That's all
// of them for a gallery photo, but a member or a group can be reported for other
// things too. Those about a locked one are with the locked photos until the
// authorities' reference is saved.
export async function takeReports(held, { kind, targetId }) {
  const done = held.reportedAt ? { status: 'ACTIONED', resolvedAt: new Date() } : {};
  await prisma.contentReport.updateMany({
    where: { kind, targetId, status: 'OPEN', ...(kind === 'PHOTO' ? {} : { OR: ABOUT_THE_PICTURE.map((reason) => ({ reason: { startsWith: reason } })) }) },
    data: { heldPhotoId: held.id, ...done }
  });
}

function notYet(held, error) {
  console.error(`Couldn’t finish hiding picture ${held.id}; it’s tried again every few minutes.`, error?.message || error);
}

// Those the photo service still has to be told about, called every few minutes
// (app/api/internal/report-reminders). Not one hidden just now: that request
// may still be at it. The ones tried longest ago first, so one that can't be
// finished never holds up the rest. Resolves how many were finished.
export async function finishHeldPictures(now = new Date()) {
  const waiting = await prisma.heldPhoto.findMany({
    where: { kind: { in: ['GALLERY', 'PROFILE', 'GROUP'] }, hiddenAt: null, releasedAt: null, triedAt: { lt: new Date(now - 2 * 60_000) } },
    orderBy: { triedAt: 'asc' },
    take: 5
  });
  let finished = 0;
  for (const held of waiting) {
    // Another check may have just started on it.
    const { count } = await prisma.heldPhoto.updateMany({ where: { id: held.id, triedAt: held.triedAt }, data: { triedAt: now } });
    if (!count) continue;
    try {
      await finish(held);
      finished += 1;
    } catch (error) {
      notYet(held, error);
    }
  }
  return finished;
}

async function finish(held) {
  if (held.hiddenAt) return held;
  const learnt = held.kind === 'GALLERY' ? await leaveGallery(held) : await leavePublicStorage(held);
  return prisma.heldPhoto.update({ where: { id: held.id }, data: { ...learnt, hiddenAt: new Date() } });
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

  async MEMBER(memberId, { seen, reportedAt }) {
    const member = await prisma.user.findUnique({ where: { id: memberId }, select: { ...PERSON, avatarUrl: true, avatarPhotoId: true } });
    const facts = { kind: 'PROFILE', place: 'An earlier profile photo of theirs', senderId: memberId, senderName: fullName(member), senderEmail: member?.email || null };
    const earlier = (otherwise) => earlierPicture(seen, { targetId: memberId, memberRef: memberId, facts, otherwise });
    if (!member?.avatarUrl) return earlier(() => lastLocked('PROFILE', memberId, 'They don’t have a profile photo now, so there’s nothing to hide.'));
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

  async ROOM(roomId, { seen, reportedAt }) {
    const room = await prisma.chatRoom.findUnique({ where: { id: roomId }, select: { id: true, kind: true, title: true, photoUrl: true, photoSetById: true, photoSetAt: true, event: { select: { title: true } } } });
    const facts = { kind: 'GROUP', roomId, place: `An earlier picture of ${room ? chatName(room) : 'a chat'}`, senderId: null, senderName: NOT_KNOWN };
    const earlier = (otherwise) => earlierPicture(seen, { targetId: roomId, memberRef: `room-${roomId}`, facts, otherwise });
    if (!room?.photoUrl) return earlier(() => lastLocked('GROUP', roomId, 'This chat doesn’t have a picture of its own now, so there’s nothing to hide.'));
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
async function earlierPicture(seen, { targetId, memberRef, facts, otherwise }) {
  const photoId = avatarIdOf(seen);
  if (!photoId) return otherwise();
  const imageUrl = toPinstripeRef(photoId);
  const held = await heldAs(imageUrl);
  if (held) return held.targetId === targetId && !held.releasedAt ? { held } : otherwise();
  const photo = await getMemberPhoto(photoId).catch(() => null);
  return photo?.kind === 'avatar' && photo.memberRef === memberRef ? { picture: { ...facts, imageUrl } } : otherwise();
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

// It has no picture now. If that's because one was locked, and the authorities
// haven't been told yet, a report is about that one.
async function lastLocked(kind, targetId, why) {
  const held = await prisma.heldPhoto.findFirst({ where: { kind, targetId, reportedAt: null, lockedAt: { not: null } }, orderBy: { lockedAt: 'desc' } });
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

// Off our own pages, then out of the gallery. Its addresses close as it leaves,
// so the file is read before that. Whether or not it could be copied, it goes.
async function leaveGallery(held) {
  const photoId = held.targetId;
  await leavePages(held, photoId);
  const learnt = held.sentAt ? {} : addedToGallery(await getGalleryPhoto(photoId).catch(unlessGone));
  const original = held.lockedAt || held.keptRef ? null : await fileOf(galleryPhotoFileUrl(photoId)).catch((error) => noCopy(held, error));
  const copying = original && keepCopy(held, photoId, original).catch((error) => noCopy(held, error));
  await hideGalleryPhoto(photoId).catch(unlessGone);
  await copying;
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

const LOCKED = 'This photo is locked, because someone in it may be under 18. See “Locked photos” for what to do.';
const NO_COPY = 'There’s no copy of this one to put back: the photo service couldn’t make one. It’s still stored there, hidden.';

// Nothing wrong with it: everyone can see it again, where it was. If they've
// added another since, that one stays. Resolves null, or why it can't be done.
// Throws if the photo service can't be reached: it's still hidden then.
export async function putPictureBack(held) {
  if (held.lockedAt) return LOCKED;
  if (held.releasedAt) return null;
  if (!held.hiddenAt) return 'We’re still taking this one down. Try again in a few minutes.';
  const { why, added = null, place, undo } = await RETURN[held.kind](held);
  if (why) return why;
  // One statement, so a photo locked at the same moment stays locked.
  const { count } = await prisma.heldPhoto.updateMany({
    where: { id: held.id, lockedAt: null, releasedAt: null },
    data: { releasedAt: new Date(), keptRef: null, fingerprint: null, wasAt: Prisma.DbNull, ...(added ? { ...added, pastRefs: [...(held.pastRefs || []), held.imageUrl] } : {}) }
  });
  if (!count) {
    await undo?.();
    const now = await prisma.heldPhoto.findUnique({ where: { id: held.id } });
    return now?.lockedAt ? LOCKED : null; // or another admin has just put it back
  }
  await place?.();
  const keptId = pinstripeRefId(held.keptRef);
  if (keptId) await deleteMemberPhoto(keptId).catch((error) => console.error('Couldn’t delete the copy of a picture that was put back', error?.message || error));
  return null;
}

// The picture as it was reported, never anything else.
async function original(held) {
  const file = await keptFile(pinstripeRefId(held.keptRef));
  if (sha256(file.bytes) !== held.fingerprint) throw Object.assign(new Error('The private copy isn’t the picture that was reported.'), { status: 502 });
  return file;
}

// The photo's other sizes and kinds of address differ only by its id.
const moved = (value, from, to) => (value ? JSON.parse(JSON.stringify(value).split(from).join(to)) : value);

// Each adds the picture again. Resolves why it can't be, or `added` (its new
// address, for the record), `place` (shows it where it was) and `undo`.
const RETURN = {
  async GALLERY(held) {
    if (!held.keptRef) return { why: NO_COPY };
    const photo = await getGalleryPhoto(held.targetId).catch(unlessGone);
    if (!photo) return { why: 'That gallery isn’t there any more, so there’s nowhere to put it back.' };
    const { bytes, type } = await original(held);
    const back = await uploadGalleryPhoto(photo, { buffer: bytes, mimeType: type });
    return {
      added: { imageUrl: galleryRef(back.id), targetId: back.id },
      place: () => returnToPages(moved(held.wasAt, held.targetId, back.id), back.id),
      undo: () => hideGalleryPhoto(back.id)
    };
  },

  async PROFILE(held) {
    const member = await prisma.user.findUnique({ where: { id: held.targetId }, select: { avatarUrl: true } });
    if (!member) return { why: 'Their account has gone, so there’s nowhere to put it back.' };
    if (member.avatarUrl) return {};
    return asAvatar(held, held.targetId, async (photo) => {
      const { count } = await prisma.user.updateMany({ where: { id: held.targetId, avatarUrl: null }, data: { avatarUrl: photo.url, avatarPhotoId: photo.id } });
      const cards = (held.wasAt?.cards || []).map((card) => card.url);
      if (count && cards.length) await prisma.linkPreview.updateMany({ where: { url: { in: cards }, imageUrl: null }, data: { imageUrl: photo.url } });
      return count;
    });
  },

  async GROUP(held) {
    const room = await prisma.chatRoom.findUnique({ where: { id: held.targetId }, select: { photoUrl: true } });
    if (!room) return { why: 'That chat has gone, so there’s nowhere to put it back.' };
    if (room.photoUrl) return {};
    return asAvatar(held, `room-${held.targetId}`, async (photo) => {
      const setter = await personById(held.senderId);
      const { count } = await prisma.chatRoom.updateMany({ where: { id: held.targetId, photoUrl: null }, data: { photoUrl: photo.url, photoSetById: setter?.id || null, photoSetAt: held.sentAt } });
      if (count) await tellChat({ type: 'room_changed', roomId: held.targetId, photoUrl: photo.url });
      return count;
    });
  }
};

async function asAvatar(held, memberRef, show) {
  if (!held.keptRef) {
    // It was never moved: another site's (on dev and UAT), or one from before
    // the photo service. It's where it was.
    const photoId = pinstripeRefId(held.imageUrl);
    const photo = photoId ? await getMemberPhoto(photoId).catch(unlessGone) : { id: null, url: held.imageUrl };
    return photo?.url ? { place: () => show(photo) } : { why: NO_COPY };
  }
  const { bytes, type } = await original(held);
  const photo = await uploadMemberPhoto(memberRef, 'avatar', { buffer: bytes, filename: `${pinstripeRefId(held.keptRef)}.${type.split('/')[1] || 'jpg'}`, mimeType: type });
  const undo = () => deleteMemberPhoto(photo.id);
  // They may have added another at this very moment: that one stays.
  return { added: { imageUrl: toPinstripeRef(photo.id) }, place: async () => ((await show(photo)) ? null : undo()), undo };
}

// The covers and cards that have nothing there now, the featured photos and the
// home page.
async function returnToPages(was, photoId) {
  if (!was) return;
  const covers = [];
  for (const { id, url, focus } of was.covers || []) {
    const { count } = await prisma.event.updateMany({ where: { id, coverImageUrl: null }, data: { coverImageUrl: url, coverFocus: focus ?? Prisma.DbNull } });
    if (count) covers.push(id);
  }
  for (const { id, at } of was.featured || []) {
    const night = await prisma.event.findUnique({ where: { id }, select: { featuredPhotoIds: true } });
    if (night) await prisma.event.update({ where: { id }, data: { featuredPhotoIds: (night.featuredPhotoIds || []).toSpliced(at, 0, photoId) } });
  }
  for (const { url, imageUrl } of was.cards || []) await prisma.linkPreview.updateMany({ where: { url, imageUrl: null }, data: { imageUrl } });
  if (was.home) await returnToHomePage(was.home);
  await tellNightChats(covers);
}
