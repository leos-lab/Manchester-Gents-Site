import { z } from 'zod';
import prisma from '@/lib/prisma';
import { v1, ApiError } from '@/lib/apiV1';
import { notifyAdmins } from '@/lib/adminAlerts';
import { emailReport } from '@/lib/reportEmail';
import { holdPicture, takeReports } from '@/lib/heldPictures';
import { HIDDEN_SINCE, REPORTED, UNDER_18_ALERT, hidesPicture, isUnder18 } from '@/lib/reportReasons';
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

// Report a member, a gallery photo or a group chat (chat messages are reported
// through the chat server). The team gets a push and an email straight away, and
// sees it on the chat reports page. One report per member per thing.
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
  // One report per member per thing: still open → "already reported"; dealt
  // with or dismissed earlier → reopened, as it's happened again.
  const key = { kind_targetId_reporterId: { kind, targetId: body.targetId, reporterId: user.id } };
  const earlier = await prisma.contentReport.findUnique({ where: key, select: { status: true, reason: true, heldPhotoId: true } });
  const open = earlier?.status === 'OPEN' ? earlier : null;
  const does = strength(kind, body.reason);
  const already = () => new ApiError('You’ve already reported this. The team will look at it.', 409);
  if (open && !does) throw already();
  // About a test night's photos or chat, or from a test member (User.isTest, the
  // e2e accounts): it's on the reports page, but no push or email (notifyAdmins
  // and emailReport skip test members), nor reminders. Which night a photo is
  // from is the photo service's word, not the request's: known further down.
  let testNight = room?.eventId ? await prisma.event.findUnique({ where: { id: room.eventId }, select: { isTest: true } }).then((e) => Boolean(e?.isTest), () => false) : false;
  const eventId = kind === 'PHOTO' ? body.eventId || null : room?.eventId || null;
  const about = { eventId, status: 'OPEN', resolvedAt: null, heldPhotoId: null };
  const fresh = { ...about, reason: body.reason || null, createdAt: new Date(), remindedHours: testNight ? 0 : null };
  const save = (reason = body.reason || null) =>
    prisma.contentReport.upsert({
      where: key,
      // Still open: its deadline and what was said first stay.
      update: open ? { ...about, reason: [reason, open.reason && `Reported before that: ${open.reason}`].filter(Boolean).join('. ') } : { ...fresh, reason },
      create: { ...fresh, reason, kind, targetId: body.targetId, reporterId: user.id }
    });
  // Saved before the photo service is asked anything, which can take a while:
  // a report is never lost because someone closed the app. One that has said as
  // much already is only saved again if it's about a new picture.
  const said = Boolean(open && strength(kind, open.reason) >= does);
  if (!said) await save();
  const { held = null, hidden = false, changed = false, night, finished } = does
    ? await hold({ kind, targetId: body.targetId, eventId, by: user.id, reason: body.reason || null, seen: body.picture, lock: does === 2 })
    : {};
  if (said && (!held || held.id === open.heldPhotoId)) throw already();
  if (said) await save();
  if (changed) await save(`${body.reason}. The photo they saw had been changed by the time they reported it`);
  if (night !== undefined) {
    testNight = Boolean(night?.isTest);
    await prisma.contentReport.update({ where: key, data: { eventId: night?.id || null, ...(testNight ? { remindedHours: 0 } : {}) } });
  }
  if (held) await takeReports(held, { kind, targetId: body.targetId });
  const reply = { reported: true, hidden };
  // Once the authorities have been told, there's nothing left to do about it.
  if (testNight || held?.reportedAt) {
    await finished;
    return reply;
  }
  const locked = Boolean(held?.lockedAt);
  const since = hidden ? HIDDEN_SINCE[kind] : null;
  await notifyAdmins({
    ...(locked ? UNDER_18_ALERT : { title: 'New report', body: [`Someone reported ${REPORTED[kind]}${body.reason ? `: ${body.reason.slice(0, 120)}` : ''}.`, since].filter(Boolean).join(' ') }),
    // The app's reports screen; the website's notifications page opens
    // /admin/chat-reports for it (app/notifications/page.js webHref).
    path: '/admin/reports',
    urgent: true,
    from: user.id
  });
  await emailReport({ what: REPORTED[kind], reason: body.reason, locked, hidden: since, from: user.id });
  await finished;
  return reply;
}, { emailCheck: true });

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
