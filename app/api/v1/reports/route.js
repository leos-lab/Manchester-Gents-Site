import { z } from 'zod';
import prisma from '@/lib/prisma';
import { v1, ApiError } from '@/lib/apiV1';
import { notifyAdmins } from '@/lib/adminAlerts';
import { emailReport } from '@/lib/reportEmail';
import { evenIfTheyLeave } from '@/lib/analytics/afterReply';
import { holdPicture, isSettled, takeReports } from '@/lib/heldPictures';
import { HIDDEN_SINCE, REPORTED, UNDER_18_ALERT, alertWords, hidesPicture, isSexual, isUnder18, joinedReason, pickedReason } from '@/lib/reportReasons';
import { isRateLimited, tooManyRequests } from '@/lib/rateLimit';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const KINDS = { member: 'MEMBER', photo: 'PHOTO', room: 'ROOM' };

const schema = z.object({
  kind: z.enum(['member', 'photo', 'room']),
  targetId: z.string().trim().min(1).max(200),
  // The night a photo is from. Checked with the photo service.
  eventId: z.string().trim().max(200).nullable().optional(),
  // The address of the profile photo or group picture they were looking at.
  picture: z.string().trim().max(2000).nullable().optional(),
  reason: z.string().trim().max(600).nullable().optional()
});

// What a reason does to the picture: 2, it's locked; 1, it's hidden; 0, nothing.
const strength = (kind, reason) => (isUnder18(reason) ? 2 : hidesPicture(kind, reason) ? 1 : 0);
// Do they pick something their open report doesn't say yet? That counts if the
// picture is locked, as it's then never put back, or stays hidden, if that was a
// mistake (lib/lockedByMistake.js). That it's sexual counts before that too.
function adds(reason, report, isLocked) {
  const pick = pickedReason(reason).picked || reason;
  return Boolean(pick && !report.reason?.includes(pick) && (isLocked || isSexual(reason)));
}

// Report a member, a gallery photo or a group chat (chat messages are reported
// through the chat server). The team gets a push and an email straight away, and
// sees it on the chat reports page: the member's note is only there. One report
// per member per thing, though a picture has its own, apart from how someone
// behaves, and so does the next one.
// A gallery photo is hidden from everyone at once, and a profile photo or group
// picture if the reason is about the picture (lib/heldPictures.js): `hidden` in
// the reply is then true. "Someone may be under 18" also locks it.
export const POST = v1(async ({ request, user }) => {
  if (await isRateLimited(request, 'RL_UPLOAD', `report:${user.id}`)) return tooManyRequests();
  const body = schema.parse(await request.json().catch(() => ({})));
  const kind = KINDS[body.kind];
  if (kind === 'MEMBER') {
    if (body.targetId === user.id) throw new ApiError('You can’t report yourself.');
    const exists = await prisma.user.findUnique({ where: { id: body.targetId }, select: { id: true } });
    if (!exists) throw new ApiError('That member wasn’t found.', 404);
  }
  let room = null;
  if (kind === 'ROOM') {
    room = await prisma.chatRoom.findUnique({ where: { id: body.targetId }, select: { id: true, eventId: true } });
    if (!room) throw new ApiError('That chat wasn’t found.', 404);
  }
  return evenIfTheyLeave(() => report({ kind, body, user, room }));
}, { emailCheck: true });

async function report({ kind, body, user, room }) {
  const { targetId } = body;
  const does = strength(kind, body.reason);
  const already = () => new ApiError('You’ve already reported this. The team will look at it.', 409);
  // Theirs from before. Still open → "already reported"; dealt with or dismissed
  // → reopened, as it's happened again. One about a hidden picture stays with
  // that picture while there's something left to do about it, and once it's been
  // dealt with: what they say next is a report of its own. Nor are how someone
  // behaves and what their picture shows ever one report: putting the picture
  // back would close both.
  const mine = await prisma.contentReport.findMany({ where: { kind, targetId, OR: [{ reporterId: user.id }, { againById: user.id }] }, orderBy: { createdAt: 'asc' } });
  const pictures = mine.map((r) => r.heldPhotoId).filter(Boolean);
  const locked = new Set((pictures.length ? await prisma.heldPhoto.findMany({ where: { id: { in: pictures }, lockedAt: { not: null } }, select: { id: true } }) : []).map((h) => h.id));
  // A gallery photo is always the same picture.
  const free = kind === 'PHOTO' ? mine : mine.filter((r) => !r.heldPhotoId);
  const isAlike = (r) => kind === 'PHOTO' || Boolean(strength(kind, r.reason)) === Boolean(does);
  const isDone = (r) => r.status !== 'OPEN' && !r.heldPhotoId;
  const earlier = free.find((r) => r.status === 'OPEN' && isAlike(r)) || free.find(isDone) || null;
  const open = earlier?.status === 'OPEN' ? earlier : null;
  if (open && !does) throw already();

  // About a test night's photos or chat, or from a test member (User.isTest, the
  // e2e accounts): it's on the reports page, but no push or email (notifyAdmins
  // and emailReport skip test members), nor reminders. Which night a photo is
  // from is the photo service's word, not the request's: known further down.
  let testNight = room?.eventId ? await prisma.event.findUnique({ where: { id: room.eventId }, select: { isTest: true } }).then((e) => Boolean(e?.isTest), () => false) : false;
  const eventId = kind === 'PHOTO' ? body.eventId || null : room?.eventId || null;
  const about = { eventId, status: 'OPEN', resolvedAt: null, heldPhotoId: null };
  const fresh = { ...about, createdAt: new Date(), remindedHours: testNight ? 0 : null };
  let id = earlier?.id;
  const save = async (reason = body.reason || null) => {
    // Still open: its deadline and what was said first stay.
    const data = open ? { ...about, reason: joinedReason(reason, open.reason) } : { ...fresh, reason };
    const saved = id
      ? await prisma.contentReport.update({ where: { id }, data })
      : mine.length
        ? await prisma.contentReport.create({ data: { ...data, kind, targetId, againById: user.id } })
        : await prisma.contentReport.upsert({ where: { kind_targetId_reporterId: { kind, targetId, reporterId: user.id } }, update: data, create: { ...data, kind, targetId, reporterId: user.id } });
    id = saved.id;
  };
  // Saved before the photo service is asked anything, which can take a while. One
  // that has said as much already is only saved again if it's about a new picture.
  const said = Boolean(open && strength(kind, open.reason) >= does && !adds(body.reason, open, locked.has(open.heldPhotoId)));
  if (!said) await save();
  const { held = null, hidden = false, changed = false, night, finished } = does
    ? await hold({ kind, targetId, eventId, by: user.id, reason: body.reason || null, seen: body.picture, lock: does === 2 })
    : {};
  if (said && (!held || held.id === open.heldPhotoId)) throw already();
  // It's a picture they've reported before, and that's still open: it goes with
  // that. (As things are now: an admin may have dealt with it at this very
  // moment.) Once the authorities have been told, there's nothing to add.
  const same = held && (await prisma.contentReport.findMany({ where: { kind, targetId, heldPhotoId: held.id, id: { not: id }, OR: [{ reporterId: user.id }, { againById: user.id }] }, orderBy: { createdAt: 'asc' } })).find((r) => r.status === 'OPEN' || held.reportedAt);
  if (same) {
    if (!said) await (earlier ? prisma.contentReport.update({ where: { id }, data: asItWas(earlier) }) : prisma.contentReport.delete({ where: { id } }));
    if (same.status !== 'OPEN' || (strength(kind, same.reason) >= does && !adds(body.reason, same, Boolean(held.lockedAt)))) throw already();
    const { count } = await prisma.contentReport.updateMany({ where: { id: same.id, status: 'OPEN', reason: same.reason }, data: { reason: joinedReason(body.reason, same.reason) } });
    if (!count) return report({ kind, body, user, room });
    id = same.id;
  } else if (said) await save();
  if (changed) await save(`${body.reason}. The photo they saw had been changed by the time they reported it`);
  if (night !== undefined) {
    testNight = Boolean(night?.isTest);
    await prisma.contentReport.update({ where: { id }, data: { eventId: night?.id || null, ...(testNight ? { remindedHours: 0 } : {}) } });
  }
  const now = held && (await takeReports(held, { id, kind, targetId }));
  const reply = { reported: true, hidden };
  // Nothing is left to decide about it.
  if (testNight || (now && isSettled(now))) {
    await finished;
    return reply;
  }
  const since = hidden ? HIDDEN_SINCE[kind] : null;
  const isLocked = Boolean(held?.lockedAt);
  await notifyAdmins({
    ...(isLocked ? UNDER_18_ALERT : { title: 'New report', body: [alertWords(REPORTED[kind], body.reason), since].filter(Boolean).join(' ') }),
    // The app's reports screen; the website's notifications page opens
    // /admin/chat-reports for it (app/notifications/page.js webHref).
    path: '/admin/reports',
    urgent: true,
    from: user.id
  });
  await emailReport({ what: REPORTED[kind], reason: body.reason, locked: isLocked, hidden: since, from: user.id });
  await finished;
  return reply;
}

const asItWas = ({ eventId, status, resolvedAt, heldPhotoId, reason, createdAt, remindedHours }) => ({ eventId, status, resolvedAt, heldPhotoId, reason, createdAt, remindedHours });

// The report counts whatever happens here: with the picture still up, the team
// is told as usual.
async function hold(what) {
  try {
    return await holdPicture(what);
  } catch (error) {
    console.error('Hiding a reported picture failed', error?.code || error?.name, error?.message);
    return {};
  }
}
