// A gallery photo, a member's profile photo or a chat's picture that may show
// someone under 18 is held as a chat photo is (lib/heldPhotos.js): hidden from
// everyone at once, admins included, and kept with what's known about it. Used
// when a member reports one for that reason, and when an admin locks one from
// its report.
//
// First our own pages stop using it, and then the photo service stops showing
// it. If the service can't be reached, finishLockedPictures tries again every
// few minutes, so nothing depends on it being up when someone reports a photo.
//   - A gallery photo is hidden there, and its files stay.
//   - A profile photo or a chat's picture opens for anyone with its address
//     while it's where it is. So the file is copied to private storage and
//     checked, byte for byte, before the public one goes.
import crypto from 'node:crypto';
import { Prisma } from '@prisma/client';
import prisma from './prisma';
import { notifyChat } from './chatNotify';
import { afterReply } from './analytics/afterReply';
import { fullName, galleryRef, KEPT_AS } from './heldPhotos';
import { leaveHomePage } from './homeContent';
import { avatarIdOf, pinstripeRefId, toPinstripeRef } from './memberPhotoRef';
import { photoIdOf } from './photoUrls';
import { PINSTRIPE_SITE_SLUG } from './pinstripe';
import { UNDER_18 } from './reportReasons';
import { deleteMemberPhoto, getGalleryPhoto, getMemberPhoto, hideGalleryPhoto, memberPhotoFileUrl, reassignMemberPhoto, uploadMemberPhoto } from './pinstripeMedia';

const NOT_KNOWN = 'Not known';
const PERSON = { id: true, firstName: true, lastName: true, name: true, instagramHandle: true, email: true };
const personById = (id) => (id ? prisma.user.findUnique({ where: { id }, select: PERSON }) : null);
const tellChat = (notice) => notifyChat(notice).catch((error) => console.error('Chat notify failed', error));

// Locks the picture a report is about. Resolves { held } (its HeldPhoto row), or
// { held: null, why } when there's nothing here to lock, `why` being for admins.
//   kind        'PHOTO' | 'MEMBER' | 'ROOM', as the report has it
//   by          the id of the member who reported it, or the admin
//   seen        the address of the picture they were looking at, if it's known
//   reportedAt  when it was reported, if that was earlier
// A lock can't be undone, so a picture put there since they saw it is left
// alone: `changed` is then true.
// The photo service is told after that. `finished` resolves once it's done, or
// after a few seconds; it carries on after the reply, or if they close the app.
export async function lockPicture({ kind, targetId, eventId = null, by, reason, seen = null, reportedAt = null }) {
  const { picture, held: already, ...none } = await FIND[kind](targetId, { eventId, seen, reportedAt });
  if (already) return { held: already };
  if (!picture) return { held: null, ...none };

  const now = new Date();
  const reporter = await personById(by);
  const { takeDown = () => [], told = null, ...facts } = picture;
  const [held] = await prisma.$transaction([
    prisma.heldPhoto.upsert({
      where: { imageUrl: picture.imageUrl },
      // Locked a moment ago, from another report: nothing changes. (With no
      // update at all, Prisma looks first and then adds, and the second fails.)
      update: { imageUrl: picture.imageUrl },
      create: { ...facts, targetId, reporterId: by, reporterName: fullName(reporter), reason, heldAt: now, lockedAt: now }
    }),
    ...takeDown(),
    // Only someone we know added it: in chats they're stopped from posting too.
    ...(facts.senderId ? [prisma.user.updateMany({ where: { id: facts.senderId, chatBannedAt: null }, data: { chatBannedAt: now } })] : [])
  ]);
  if (told) await tellChat(told);
  if (facts.senderId) await tellChat({ type: 'user_changed', userId: facts.senderId });
  // Reported by someone else at the same moment: that request finishes it.
  if (held.reporterId !== by || held.lockedAt.getTime() !== now.getTime()) return { held };
  const finishing = finish(held).catch((error) => notYet(held, error));
  afterReply(() => finishing);
  return { held, finished: atMost(8000, finishing) };
}

async function atMost(ms, work) {
  let timer;
  await Promise.race([work, new Promise((resolve) => (timer = setTimeout(resolve, ms)))]);
  clearTimeout(timer);
}

// The open reports a locked picture settles go with it: they're with the locked
// photos until the authorities' reference is saved. All of them for a gallery
// photo, but a member or a group can be reported for other things too.
export async function takeReports(held, { kind, targetId }) {
  const done = held.reportedAt ? { status: 'ACTIONED', resolvedAt: new Date() } : {};
  await prisma.contentReport.updateMany({
    where: { kind, targetId, status: 'OPEN', ...(kind === 'PHOTO' ? {} : { reason: { startsWith: UNDER_18 } }) },
    data: { heldPhotoId: held.id, ...done }
  });
}

function notYet(held, error) {
  console.error('A locked picture isn’t finished yet', held.id, error?.status || error?.name, error?.message);
  return held;
}

// Those the photo service still has to be told about, called every few minutes
// (app/api/internal/report-reminders). Not one locked just now: that request
// may still be at it. Resolves how many were finished.
export async function finishLockedPictures(now = new Date()) {
  const waiting = await prisma.heldPhoto.findMany({
    where: { kind: { in: ['GALLERY', 'PROFILE', 'GROUP'] }, hiddenAt: null, lockedAt: { lt: new Date(now - 2 * 60_000) } },
    orderBy: { lockedAt: 'asc' },
    take: 5
  });
  let finished = 0;
  for (const held of waiting) {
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

const FIND = {
  async PHOTO(photoId, { eventId }) {
    const imageUrl = galleryRef(photoId);
    const held = await prisma.heldPhoto.findUnique({ where: { imageUrl } });
    if (held) return { held };
    let photo = null;
    try {
      photo = await getGalleryPhoto(photoId);
    } catch (error) {
      if (error.status === 404) return { why: 'That photo isn’t in the gallery any more.' };
      // The service can't say just now: locked all the same, and looked up later.
    }
    // Dev and UAT show the live site's photos and can never change them.
    if (photo?.site?.slug && photo.site.slug !== PINSTRIPE_SITE_SLUG) return { why: 'That photo is on the live site, so it can only be locked there.' };
    const night = eventId ? await prisma.event.findUnique({ where: { id: eventId }, select: { title: true } }) : null;
    const title = night?.title || photo?.event?.title;
    return {
      picture: { kind: 'GALLERY', imageUrl, place: title ? `The photos from ${title}` : 'A night’s photos', senderName: NOT_KNOWN, ...addedToGallery(photo) }
    };
  },

  async MEMBER(memberId, { seen, reportedAt }) {
    const member = await prisma.user.findUnique({ where: { id: memberId }, select: { ...PERSON, avatarUrl: true, avatarPhotoId: true } });
    if (!member?.avatarUrl) return lastLocked('PROFILE', memberId, 'They don’t have a profile photo now, so there’s nothing to lock.');
    const { avatarUrl, avatarPhotoId } = member;
    const photoId = avatarPhotoId || avatarIdOf(avatarUrl);
    if (isAnother(seen, photoId)) return lockedOr(seen, CHANGED);
    if (photoId && reportedAt) {
      try {
        if (new Date((await getMemberPhoto(photoId)).createdAt) > reportedAt) return CHANGED;
      } catch (error) {
        if (error.status !== 404) return { why: 'Couldn’t check that this is the photo that was reported. Try again in a few minutes.' };
      }
    }
    return {
      picture: {
        kind: 'PROFILE',
        imageUrl: refOf(photoId, avatarUrl),
        place: 'Their profile photo',
        senderId: member.id,
        senderName: fullName(member),
        senderEmail: member.email,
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
    if (!room?.photoUrl) return lastLocked('GROUP', roomId, 'This chat doesn’t have a picture of its own now, so there’s nothing to lock.');
    if (isAnother(seen, avatarIdOf(room.photoUrl))) return lockedOr(seen, CHANGED);
    if (reportedAt && room.photoSetAt > reportedAt) return CHANGED;
    const setter = await personById(room.photoSetById);
    return {
      picture: {
        kind: 'GROUP',
        imageUrl: refOf(avatarIdOf(room.photoUrl), room.photoUrl),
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

// Only when we can tell: not for an address from before the photo service.
const isAnother = (seen, photoId) => Boolean(photoId && avatarIdOf(seen) && avatarIdOf(seen) !== photoId);

// The one they saw may be locked already.
async function lockedOr(seen, otherwise) {
  const held = await prisma.heldPhoto.findUnique({ where: { imageUrl: toPinstripeRef(avatarIdOf(seen)) } });
  return held?.lockedAt ? { held } : otherwise;
}

const refOf = (photoId, url) => (photoId ? toPinstripeRef(photoId) : url);

// It has no picture now. If that's because one was locked, and the authorities
// haven't been told yet, a report is about that one.
async function lastLocked(kind, targetId, why) {
  const held = await prisma.heldPhoto.findFirst({ where: { kind, targetId, reportedAt: null, lockedAt: { not: null } }, orderBy: { lockedAt: 'desc' } });
  return held ? { held } : { why };
}

// The name is only what was typed when it was added: nobody's account.
const addedToGallery = (photo) => (photo ? { sentAt: photo.createdAt ? new Date(photo.createdAt) : null, ...(photo.uploaderName ? { senderName: photo.uploaderName } : {}) } : {});

// ---- Taking it down ----

// Off our own pages, then out of the gallery.
async function leaveGallery(held) {
  const photoId = held.targetId;
  await leavePages(photoId);
  const learnt = held.sentAt ? {} : addedToGallery(await getGalleryPhoto(photoId).catch(unlessGone));
  await hideGalleryPhoto(photoId).catch(unlessGone);
  return learnt;
}

// Everywhere a gallery photo's address is saved: covers (and so share cards),
// featured photos, the home page, and the cards for links in chats.
async function leavePages(photoId) {
  const nights = await prisma.event.findMany({
    where: { OR: [{ coverImageUrl: { contains: photoId } }, { featuredPhotoIds: { has: photoId } }] },
    select: { id: true, coverImageUrl: true, featuredPhotoIds: true }
  });
  const covers = [];
  for (const { id, coverImageUrl, featuredPhotoIds } of nights) {
    const isCover = photoIdOf(coverImageUrl) === photoId;
    if (isCover) covers.push(id);
    await prisma.event.update({
      where: { id },
      data: { ...(isCover ? { coverImageUrl: null, coverFocus: Prisma.DbNull } : {}), featuredPhotoIds: (featuredPhotoIds || []).filter((each) => each !== photoId) }
    });
  }
  await leaveHomePage(photoId);
  const cards = await prisma.linkPreview.findMany({ where: { imageUrl: { contains: photoId } }, select: { url: true, imageUrl: true } });
  const its = cards.filter((card) => photoIdOf(card.imageUrl) === photoId).map((card) => card.url);
  if (its.length) await prisma.linkPreview.updateMany({ where: { url: { in: its } }, data: { imageUrl: null } });
  // A night's chat shows the night's cover in everyone's list.
  const chats = covers.length ? await prisma.chatRoom.findMany({ where: { eventId: { in: covers } }, select: { id: true, photoUrl: true } }) : [];
  for (const { id, photoUrl } of chats) await tellChat({ type: 'room_changed', roomId: id, photoUrl: photoUrl ?? null });
}

async function leavePublicStorage(held) {
  const photoId = pinstripeRefId(held.imageUrl);
  if (!photoId) return {}; // an address from before the photo service
  // Out of the member's (or chat's) name first, so deleting that leaves it.
  const photo = await reassignMemberPhoto(photoId, KEPT_AS).catch(unlessGone);
  if (!photo) return {};
  const sentAt = held.sentAt || (photo.createdAt ? new Date(photo.createdAt) : null);
  const original = await fileOf(photoId);
  const fingerprint = sha256(original.bytes);
  const keptId = pinstripeRefId(held.keptRef) || (await copyOf(held, photoId, original, { fingerprint, sentAt }));
  if (sha256((await fileOf(keptId)).bytes) !== fingerprint) {
    // The original stays. Next time it's copied again.
    await prisma.heldPhoto.updateMany({ where: { id: held.id, keptRef: toPinstripeRef(keptId) }, data: { keptRef: null, fingerprint: null } });
    await deleteMemberPhoto(keptId);
    throw new Error('The private copy wasn’t the same as the original.');
  }
  await deleteMemberPhoto(photoId);
  return { sentAt };
}

// Copies it to private storage, and resolves the id of the copy on record: ours,
// or one made at the same moment (then ours goes, so there's never a spare).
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

// The file as it was uploaded.
async function fileOf(photoId) {
  const res = await fetch(memberPhotoFileUrl(photoId, 'original', 60), { cache: 'no-store', signal: AbortSignal.timeout(20_000) });
  if (!res.ok) throw Object.assign(new Error(`Couldn’t read a photo (${res.status})`), { status: res.status });
  return { bytes: Buffer.from(await res.arrayBuffer()), type: res.headers.get('content-type')?.split(';')[0] || 'image/jpeg' };
}
