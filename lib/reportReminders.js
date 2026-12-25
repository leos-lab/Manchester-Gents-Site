// Members are told we aim to look at every report within 24 hours, and always
// within 48. While one is still open, admins get a notification and the club an
// email 12, 6, 2 and 1 hours before the first 24 are up. The chat server asks
// for the check every few minutes (app/api/internal/report-reminders): the
// website has no clock of its own.
import prisma from './prisma';
import { notifyAdmins } from './adminAlerts';
import { sendReportReminderEmail } from './email';
import { REPORTED, isUnder18 } from './reportReasons';

const HOUR = 3600_000;
const DEADLINE = 24;
const REMIND_AT = [12, 6, 2, 1]; // hours left

const hoursLeft = (createdAt, now) => DEADLINE - (now - createdAt) / HOUR;

// The latest reminder a report this old should have had: 12, 6, 2, 1 or null.
export function reminderDue(createdAt, now) {
  const left = hoursLeft(createdAt, now);
  if (left <= 0) return null;
  return REMIND_AT.filter((hours) => left <= hours).at(-1) ?? null;
}

// Says what's really left, as a reminder can be late after an outage.
function timeLeft(left) {
  if (left < 0.75) return 'under an hour';
  const hours = Math.ceil(left);
  return `${hours} hour${hours === 1 ? '' : 's'}`;
}

// Marks a reminder as sent, once, however many checks run at the same time.
async function claim({ table, id, due }) {
  const { count } = await table.updateMany({
    where: { id, status: 'OPEN', OR: [{ remindedHours: null }, { remindedHours: { gt: due } }] },
    data: { remindedHours: due }
  });
  return count === 1;
}

// Sends one reminder for everything that's due. Returns how many things that was.
export async function remindAboutReports(now = new Date()) {
  const where = { status: 'OPEN', createdAt: { lte: new Date(now - (DEADLINE - REMIND_AT[0]) * HOUR) } };
  // The e2e accounts' reports alert nobody. One whose member has left still does.
  const real = { reporter: { isTest: false } };
  const [chat, content] = await Promise.all([
    prisma.chatReport.findMany({ where: { ...where, OR: [{ reporterId: null }, real] }, select: { id: true, createdAt: true, reason: true, messageId: true, message: { select: { imageUrl: true } } } }),
    prisma.contentReport.findMany({ where: { ...where, OR: [real, { reporterId: null, againById: null }, { againBy: { isTest: false } }] }, select: { id: true, createdAt: true, reason: true, kind: true, targetId: true, heldPhotoId: true } })
  ]);
  const reports = [
    ...chat.map((r) => ({ ...r, table: prisma.chatReport, about: r.messageId, what: r.message?.imageUrl ? REPORTED.CHAT_PHOTO : REPORTED.CHAT_MESSAGE })),
    ...content.map((r) => ({ ...r, table: prisma.contentReport, about: r.heldPhotoId || `${r.kind}:${r.targetId}`, what: REPORTED[r.kind] }))
  ].sort((a, b) => a.createdAt - b.createdAt);

  // Locked by an admin, though no member said why.
  const heldIds = content.map((r) => r.heldPhotoId).filter(Boolean);
  const locked = new Set((heldIds.length ? await prisma.heldPhoto.findMany({ where: { id: { in: heldIds }, lockedAt: { not: null } }, select: { id: true } }) : []).map((h) => h.id));

  // Several members can report the same thing: the first report sets its deadline.
  // Each picture of a member's or a group's that was hidden is a thing of its own.
  const things = new Map();
  for (const report of reports) {
    const under18 = isUnder18(report.reason) || locked.has(report.heldPhotoId);
    const thing = things.get(report.about);
    if (thing) thing.under18 ||= under18;
    else things.set(report.about, { ...report, under18 });
  }

  const sending = [];
  for (const thing of things.values()) {
    const due = reminderDue(thing.createdAt, now);
    if (due && (await claim({ ...thing, due }))) sending.push(thing);
  }
  if (!sending.length) return 0;

  const [first] = sending;
  const within = timeLeft(hoursLeft(first.createdAt, now));
  const under18 = sending.some((thing) => thing.under18);
  const heading = sending.length === 1 ? `Report due in ${within}` : `${sending.length} reports due, the first in ${within}`;
  const waiting = sending.length === 1 ? `Nobody has dealt with the report about ${first.what} yet.` : 'Nobody has dealt with them yet.';
  // Neither says who, or quotes a member's note: that's on the reports page.
  await Promise.all([
    notifyAdmins({
      title: under18 ? `Urgent: ${heading.replace(/^R/, 'r')}` : heading,
      body: under18 ? `${waiting} Someone may be under 18.` : waiting,
      path: '/admin/reports',
      urgent: true
    }),
    sendReportReminderEmail({ heading, waiting, under18 }).catch((error) => console.error('Report reminder email failed', error?.message || error))
  ]);
  return sending.length;
}
