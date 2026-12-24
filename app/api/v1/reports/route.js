import { z } from 'zod';
import prisma from '@/lib/prisma';
import { v1, ApiError } from '@/lib/apiV1';
import { notifyAdmins } from '@/lib/adminAlerts';
import { emailReport } from '@/lib/reportEmail';
import { REPORTED } from '@/lib/reportReasons';
import { isRateLimited, tooManyRequests } from '@/lib/rateLimit';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const KINDS = { member: 'MEMBER', photo: 'PHOTO', room: 'ROOM' };

const schema = z.object({
  kind: z.enum(['member', 'photo', 'room']),
  targetId: z.string().trim().min(1).max(200),
  eventId: z.string().trim().max(200).nullable().optional(),
  reason: z.string().trim().max(600).nullable().optional()
});

// Report a member, a gallery photo or a group chat (chat messages are reported
// through the chat server). The team gets a push and an email straight away, and
// sees it on the chat reports page. One report per member per thing.
export const POST = v1(async ({ request, user }) => {
  if (await isRateLimited(request, 'RL_UPLOAD', `report:${user.id}`)) return tooManyRequests();
  const body = schema.parse(await request.json().catch(() => ({})));
  const kind = KINDS[body.kind];
  if (kind === 'MEMBER') {
    if (body.targetId === user.id) throw new ApiError('You can’t report yourself.');
    const exists = await prisma.user.findUnique({ where: { id: body.targetId }, select: { id: true } });
    if (!exists) throw new ApiError('That member wasn’t found.', 404);
  }
  let roomEventId = null;
  if (kind === 'ROOM') {
    const room = await prisma.chatRoom.findUnique({ where: { id: body.targetId }, select: { id: true, eventId: true } });
    if (!room) throw new ApiError('That chat wasn’t found.', 404);
    roomEventId = room.eventId;
  }
  // One report per member per thing: still open → "already reported"; dealt
  // with or dismissed earlier → reopened, as it's happened again.
  const key = { kind_targetId_reporterId: { kind, targetId: body.targetId, reporterId: user.id } };
  const earlier = await prisma.contentReport.findUnique({ where: key, select: { status: true } });
  if (earlier?.status === 'OPEN') throw new ApiError('You’ve already reported this. The team will look at it.', 409);
  // About a test night (its photos, chat or guests), or from a test member
  // (User.isTest, the e2e accounts): it's on the reports page, but no push or
  // email (notifyAdmins and emailReport skip test members), nor reminders.
  const eventId = body.eventId || roomEventId;
  const testNight = eventId
    ? await prisma.event.findUnique({ where: { id: eventId }, select: { isTest: true } }).then(
        (e) => Boolean(e?.isTest),
        () => false
      )
    : false;
  const data = { eventId: body.eventId || null, reason: body.reason || null, status: 'OPEN', resolvedAt: null, createdAt: new Date(), remindedHours: testNight ? 0 : null };
  await prisma.contentReport.upsert({
    where: key,
    update: data,
    create: { ...data, kind, targetId: body.targetId, reporterId: user.id }
  });
  if (testNight) return { reported: true };
  await notifyAdmins({
    title: 'New report',
    body: `Someone reported ${REPORTED[kind]}${body.reason ? `: ${body.reason.slice(0, 120)}` : '.'}`,
    // The app's reports screen; the website's notifications page opens
    // /admin/chat-reports for it (app/notifications/page.js webHref).
    path: '/admin/reports',
    urgent: true,
    from: user.id
  });
  await emailReport({ what: REPORTED[kind], reason: body.reason, from: user.id });
  return { reported: true };
});
