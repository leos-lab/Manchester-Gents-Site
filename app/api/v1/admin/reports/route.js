import prisma from '@/lib/prisma';
import { v1 } from '@/lib/apiV1';
import { getDisplayName } from '@/lib/displayName';
import { reportedBody } from '@/lib/chatReportHistory';
import { canLookAt, heldPhotoFor, lockedPhotos, openReports } from '@/lib/heldPhotos';
import { whyNotBack } from '@/lib/lockedByMistake';
import { isUnder18 } from '@/lib/reportReasons';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const PERSON = {
  id: true,
  instagramHandle: true,
  firstName: true,
  lastName: true,
  preferredName: true,
  shareFirstName: true,
  name: true,
  chatBannedAt: true
};
// Member, photo and group reports (POST /api/v1/reports), open ones first,
// with what they're about. Gallery photos are on Pinstripe, so a photo
// report links to that night's photos in the admin area. One whose picture is
// locked is with the locked photos instead. While a picture is hidden, nothing
// here shows it or leads to it: an admin chooses to look.
async function loadContentReports() {
  const locked = await prisma.heldPhoto.findMany({ where: { lockedAt: { not: null }, kind: { not: 'CHAT' } }, select: { id: true } });
  const reports = await prisma.contentReport.findMany({
    where: { status: 'OPEN', OR: [{ heldPhotoId: null }, { heldPhotoId: { notIn: locked.map((h) => h.id) } }] },
    orderBy: { createdAt: 'desc' },
    take: 100,
    select: { id: true, kind: true, targetId: true, eventId: true, reason: true, status: true, createdAt: true, heldPhotoId: true, reporter: { select: PERSON }, againBy: { select: PERSON } }
  });
  const ids = (kind) => [...new Set(reports.filter((r) => r.kind === kind).map((r) => r.targetId))];
  const eventIds = [...new Set(reports.map((r) => r.eventId).filter(Boolean))];
  const heldIds = [...new Set(reports.map((r) => r.heldPhotoId).filter(Boolean))];
  const [members, rooms, events, pictures] = await Promise.all([
    ids('MEMBER').length ? prisma.user.findMany({ where: { id: { in: ids('MEMBER') } }, select: { ...PERSON, avatarUrl: true } }) : [],
    ids('ROOM').length ? prisma.chatRoom.findMany({ where: { id: { in: ids('ROOM') } }, select: { id: true, title: true, photoUrl: true } }) : [],
    eventIds.length ? prisma.event.findMany({ where: { id: { in: eventIds } }, select: { id: true, title: true } }) : [],
    heldIds.length ? prisma.heldPhoto.findMany({ where: { id: { in: heldIds } }, select: { id: true, kind: true, imageUrl: true, pastRefs: true, reason: true, saidSexual: true, unchecked: true, wasLocked: true, lockedAt: true, hiddenAt: true, releasedAt: true, removedAt: true, keptRef: true } }) : []
  ]);
  const stays = new Map(await Promise.all(pictures.map(async (held) => [held.id, await whyNotBack(held)])));
  const byId = (rows) => new Map(rows.map((r) => [r.id, r]));
  const undone = pictures.length ? await prisma.undoneLock.findMany({ where: { heldPhotoId: { in: heldIds } }, select: { heldPhotoId: true } }) : [];
  const memberById = byId(members);
  const roomById = byId(rooms);
  const eventById = byId(events);
  const pictureById = byId(pictures);
  const target = (r) => {
    if (r.kind === 'MEMBER') {
      const m = memberById.get(r.targetId);
      return m ? { name: getDisplayName(m), handle: m.instagramHandle, href: `/admin/members/${encodeURIComponent(m.instagramHandle)}`, imageUrl: m.avatarUrl || null } : null;
    }
    if (r.kind === 'ROOM') {
      const room = roomById.get(r.targetId);
      return room ? { name: room.title || 'Group chat', handle: null, href: null, imageUrl: null } : null;
    }
    const night = r.eventId ? eventById.get(r.eventId) : null;
    return { name: night ? `A photo from ${night.title}` : 'A gallery photo', handle: null, href: r.eventId ? `/admin/photos?night=${encodeURIComponent(r.eventId)}` : '/admin/photos', imageUrl: null };
  };
  return reports.map((r) => {
    const picture = aboutPicture(pictureById.get(r.heldPhotoId), undone.some((lock) => lock.heldPhotoId === r.heldPhotoId), stays.get(r.heldPhotoId));
    const quiet = isUnder18(r.reason) || Boolean(picture?.hidden);
    const reporter = r.reporter || r.againBy;
    return {
      id: r.id,
      kind: r.kind.toLowerCase(),
      targetId: r.targetId,
      // Someone in it may be under 18: nothing here leads an admin to the photo.
      under18: isUnder18(r.reason),
      eventId: quiet ? null : r.eventId,
      target: quiet ? hidePicture(target(r), r.kind) : target(r),
      picture,
      // Whether there's a picture to lock (POST …/content-reports/:id { action: 'lock' }).
      canLock: r.kind === 'PHOTO' || Boolean(picture?.hidden) || Boolean(r.kind === 'MEMBER' ? memberById.get(r.targetId)?.avatarUrl : roomById.get(r.targetId)?.photoUrl),
      reporter: reporter ? { id: reporter.id, name: getDisplayName(reporter), handle: reporter.instagramHandle } : null,
      reason: r.reason,
      status: r.status,
      createdAt: r.createdAt
    };
  });
}

// The picture a report is about, if it was hidden when it was reported. `hidden`
// is false once an admin has put it back. Until it's `ready`, the photo service
// is still being told. Nobody looks at one that was locked, even by mistake, and
// `why` is there if that means it can't be put back.
function aboutPicture(held, wasLocked, why = null) {
  if (!held) return null;
  const hidden = !held.releasedAt;
  const ready = Boolean(held.hiddenAt);
  const isKept = Boolean(held.keptRef);
  // A gallery photo comes back only from its copy.
  return { hidden, ready, canPutBack: hidden && ready && !why && !held.removedAt && (held.kind !== 'GALLERY' || isKept), canLook: hidden && ready && isKept && !wasLocked && !held.wasLocked, ...(why ? { why } : {}) };
}

const hidePicture = (t, kind) => t && { ...t, imageUrl: null, href: kind === 'PHOTO' ? null : t.href };

const person = (u) => (u ? { id: u.id, name: getDisplayName(u), chatBanned: Boolean(u.chatBannedAt) } : null);

// Open chat reports grouped by message (as on /admin/chat-reports), plus
// members banned from chat. Act with POST /api/admin/chat-reports/:reportId.
// A reported photo (`photo`) is hidden already, and an admin may look at it if
// it's never been locked (`canLook`). One that's locked is only in
// `locked`, which an app from before then doesn't show.
export const GET = v1(
  async ({ user }) => {
    const { where } = await openReports();
    const [open, banned, contentReports, locked] = await Promise.all([
      prisma.chatReport.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        take: 100,
        select: {
          id: true,
          reason: true,
          createdAt: true,
          bodyAtReport: true,
          reporter: { select: PERSON },
          message: {
            select: {
              id: true,
              body: true,
              kind: true,
              imageUrl: true,
              createdAt: true,
              deletedAt: true,
              // Earlier versions, oldest first: a member can't edit a
              // reported message out of trouble.
              edits: { select: { body: true, editedAt: true }, orderBy: { editedAt: 'asc' } },
              user: { select: PERSON },
              room: { select: { kind: true, title: true, event: { select: { title: true } } } }
            }
          }
        }
      }),
      prisma.user.findMany({ where: { chatBannedAt: { not: null } }, select: PERSON, orderBy: { chatBannedAt: 'desc' } }),
      loadContentReports(),
      lockedPhotos(user.id)
    ]);
    const byMessage = new Map();
    for (const r of open) {
      const isPhoto = r.message.kind === 'IMAGE';
      const why = isPhoto && !byMessage.has(r.message.id) ? await whyNotBack(await heldPhotoFor(r.message.imageUrl)) : null;
      const entry = byMessage.get(r.message.id) || {
        message: {
          id: r.message.id,
          body: r.message.deletedAt ? null : r.message.body,
          photo: isPhoto,
          canLook: isPhoto && (await canLookAt(r.message.imageUrl)),
          // An app from before this shows the button, and the server refuses.
          canPutBack: isPhoto && !why,
          ...(why ? { why } : {}),
          sentAt: r.message.createdAt,
          // The text as first reported (null for reports from before edits
          // existed), and every earlier version.
          bodyAtReport: null,
          edits: r.message.edits,
          author: person(r.message.user),
          where:
            r.message.room.kind === 'EVENT'
              ? r.message.room.event?.title || 'Event chat'
              : r.message.room.kind === 'COMMUNITY'
                ? 'Community chat'
                : r.message.room.kind === 'GROUP'
                  ? r.message.room.title || 'Group chat'
                  : 'Direct message'
        },
        reports: []
      };
      entry.reports.push({ id: r.id, reason: r.reason, reportedAt: r.createdAt, bodyAtReport: r.bodyAtReport, reporter: person(r.reporter) });
      byMessage.set(r.message.id, entry);
    }
    for (const entry of byMessage.values()) entry.message.bodyAtReport = reportedBody(entry.reports);
    return { items: [...byMessage.values()], banned: banned.map(person), contentReports, locked };
  },
  { auth: 'admin' }
);
