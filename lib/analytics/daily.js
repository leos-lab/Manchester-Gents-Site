// Once a day: clear out what's too old to keep, and save the day's totals. The
// site has no scheduled job, so this runs after the first counted visit or
// sign-in of each day.
import prisma from '@/lib/prisma';
import { ukDay, dayDate } from './clean';
import { countingOn } from './settings';
import { kindTotals } from './sums/kinds';
import { securityCountingOn } from '../securityCounts';

const RETRY_MS = 5 * 60 * 1000;
let asked = null; // the day this instance has already asked about
let retryAt = 0;

// Only the kind of error: its message could hold what was being saved.
const failed = (what, error) => console.error(`Analytics: the daily ${what} failed`, error?.code || error?.name);

// Who is in the numbers. ANALYTICS_SKIP names accounts to leave out that aren't
// marked as test members (the store reviewers'). Read on each call: Workers set
// the environment after modules load.
export const COUNTED_MEMBER = () => ({
  isTest: false,
  isPlaceholder: false,
  email: { notIn: (process.env.ANALYTICS_SKIP || '').split(',').map((email) => email.trim().toLowerCase()).filter(Boolean), mode: 'insensitive' }
});

// The same date some months earlier, or that month's last day if it's shorter.
function monthsBefore(date, months) {
  const year = date.getUTCFullYear();
  const month = date.getUTCMonth() - months;
  const last = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  const earlier = new Date(date);
  earlier.setUTCFullYear(year, month, Math.min(date.getUTCDate(), last));
  return earlier;
}

// The first day whose visits are kept.
export const visitsKeptSince = (now) => monthsBefore(dayDate(ukDay(now)), 13);

// Visits and joins are kept 13 months; sign-ins and installs 12 months after
// last use; refused sign-ins 30 days. One after another, as the page this runs behind has few database
// connections, and one failing doesn't stop the others.
async function cleanUp(now) {
  const oldDay = { day: { lt: visitsKeptSince(now) } };
  const unusedSince = monthsBefore(now, 12);
  const deletes = [
    () => prisma.pageVisit.deleteMany({ where: oldDay }),
    () => prisma.webJoin.deleteMany({ where: oldDay }),
    () => prisma.signIn.deleteMany({ where: { lastUsedAt: { lt: unusedSince } } }),
    () => prisma.appInstall.deleteMany({ where: { lastSeenAt: { lt: unusedSince } } }),
    // Its table comes with counting, so not before.
    ...(securityCountingOn() ? [() => prisma.securityCount.deleteMany({ where: { at: { lt: new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000) } } })] : [])
  ];
  for (const remove of deletes) {
    try {
      await remove();
    } catch (error) {
      failed('clean-up', error);
    }
  }
}

async function saveTotals(now) {
  // Anything in use was used in the last 30 days.
  const rows = await prisma.signIn.findMany({ where: { endedAt: null, lastUsedAt: { gte: new Date(now - 30 * 24 * 60 * 60 * 1000) } } });
  const members = await prisma.user.findMany({
    where: { ...COUNTED_MEMBER(), id: { in: [...new Set(rows.map((row) => row.userId))] } },
    select: { id: true }
  });
  const counted = new Set(members.map((member) => member.id));
  const totals = kindTotals(rows.filter((row) => counted.has(row.userId)), now);
  await prisma.activityDay.update({ where: { day: dayDate(ukDay(now)) }, data: totals });
}

// True for the one caller that did the day's work. Never throws.
export async function runDaily(now = new Date()) {
  const day = ukDay(now);
  if (asked === day || now.getTime() < retryAt) return false;
  asked = day;
  try {
    // Making the day's row claims it: only one instance can. The others skip it,
    // as Prisma would log an error for each row that's already there.
    const { count } = await prisma.activityDay.createMany({ data: [{ day: dayDate(day), webOnly: 0, appOnly: 0, both: 0 }], skipDuplicates: true });
    if (!count) return false;
  } catch (error) {
    // Such as the table not existing yet: not on every request.
    asked = null;
    retryAt = now.getTime() + RETRY_MS;
    failed('claim', error);
    return false;
  }
  await cleanUp(now).catch((error) => failed('clean-up', error));
  // While counting is off nobody's last use moves, so totals would fall as if
  // members were leaving. The day's zeros mean "no data".
  if (countingOn()) await saveTotals(now).catch((error) => failed('totals', error));
  return true;
}
