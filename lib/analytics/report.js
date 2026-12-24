// The club's numbers as one report, for the portal's page. It holds members'
// names: each query asks only for the columns the sums need, and nothing here
// writes.
import prisma from '@/lib/prisma';
import { fromLondonInputs } from '@/lib/adminTime';
import { dayDate, ukDay } from './clean';
import { COUNTED_MEMBER } from './daily';
import { appCountingOn, countingOn } from './settings';
import { joiningSums, memberSums } from './sums/members';
import { nightSums, reachSums } from './sums/nights';
import { updateSums } from './sums/updates';
import { visitSums } from './sums/visits';

const DAY_MS = 24 * 60 * 60 * 1000;
const REAL_NIGHT = { published: true, isTest: false };

// A Worker has 128 MB, and running out can't be caught. Anyone can send visits,
// so they're read a few days at a time, and there's a limit to how many in all.
// Needing more than this, move the visit totals into SQL.
const MOST_AT_ONCE = 20_000;
const MOST_VISITS = 300_000;
export const TOO_MANY_VISITS = 'TOO_MANY_VISITS';

// Whole days, oldest first, in batches of at most MOST_AT_ONCE rows. A day over
// that on its own is a batch by itself.
function batchesOf(counts) {
  const batches = [];
  for (const { day, _count } of [...counts].sort((a, b) => a.day - b.day)) {
    const last = batches.at(-1);
    if (last && last.rows + _count._all <= MOST_AT_ONCE) Object.assign(last, { to: day, rows: last.rows + _count._all });
    else batches.push({ from: day, to: day, rows: _count._all });
  }
  return batches;
}

// Adds the period's visits to `totals`, one batch after another, and gives the
// days that were too big to read whole.
async function addVisits(totals, counts) {
  const cutDays = [];
  for (const { from, to, rows } of batchesOf(counts)) {
    const cut = rows > MOST_AT_ONCE;
    if (cut) cutDays.push(from.toISOString().slice(0, 10));
    totals.add(
      await prisma.pageVisit.findMany({
        where: { day: { gte: from, lte: to } },
        select: { day: true, visitor: true, page: true, referrer: true, source: true, medium: true, campaign: true, country: true, region: true, city: true, device: true },
        // Its first rows, the same ones each time.
        ...(cut ? { orderBy: [{ visitor: 'asc' }, { id: 'asc' }], take: MOST_AT_ONCE } : {})
      })
    );
  }
  return cutDays;
}

// A saved `name` can be the member's handle (the site falls back to it), which
// stays out of the report.
const plain = (name) => name?.trim().replace(/^@/, '').toLowerCase();
const withoutHandle = ({ instagramHandle, ...member }) => ({ ...member, name: plain(member.name) === plain(instagramHandle) ? null : member.name });

// Sign-ups the website didn't count as its own, from the day counting began, as
// before that a website sign-up left no trace. Null if it never has. Never below
// 0: a "joined" holds no member, so it can be a test member's.
function joinedInApp(joiners, joins, firstDays) {
  const began = Math.min(...firstDays.filter(Boolean).map(({ day }) => day.getTime()));
  if (began === Infinity) return null;
  const could = joiners.filter((member) => dayDate(ukDay(member.createdAt)).getTime() >= began);
  return Math.max(0, could.length - joins.length);
}

// `days` UK days, today included. `stage`: which copy of the site this is.
export async function analyticsReport({ days, stage, now = new Date() }) {
  const to = dayDate(ukDay(now));
  const from = new Date(to.getTime() - (days - 1) * DAY_MS);
  const firstDay = from.toISOString().slice(0, 10);
  const inPeriod = { day: { gte: from, lte: to } };
  const counted = COUNTED_MEMBER();
  // Guests without an account were at the night too.
  const { isPlaceholder: _, ...countedAtNights } = counted;

  const [counts, events] = await Promise.all([
    prisma.pageVisit.groupBy({ by: ['day'], where: inPeriod, _count: { _all: true } }),
    // The whole history: a first-timer is someone who was at nothing before.
    prisma.event.findMany({ where: REAL_NIGHT, select: { id: true, slug: true, title: true, startTime: true, endTime: true, published: true, isTest: true } })
  ]);
  if (counts.reduce((sum, { _count }) => sum + _count._all, 0) > MOST_VISITS) {
    throw Object.assign(new Error('Too many visits to add up.'), { code: TOO_MANY_VISITS });
  }

  const visitTotals = visitSums({ nights: events, from, to });
  // The first of each ever: a day is saved as soon as anything is counted, and
  // kept for longer than the visits.
  const first = { orderBy: { day: 'asc' }, select: { day: true } };
  const [cutDays, firstVisit, firstActivity, joins, joiners, members, signIns, activityDays, installs, reached, updates, signups] = await Promise.all([
    addVisits(visitTotals, counts),
    prisma.pageVisit.findFirst(first),
    prisma.activityDay.findFirst(first),
    prisma.webJoin.findMany({ where: inPeriod, select: { day: true, referrer: true, source: true, medium: true, campaign: true } }),
    prisma.user.findMany({
      where: { ...counted, createdAt: { gte: new Date(fromLondonInputs(firstDay)) } },
      select: { createdAt: true, emailVerifiedAt: true, welcomeEmailSentAt: true, eventsSignedUp: { where: { event: REAL_NIGHT }, select: { status: true } } }
    }),
    prisma.user.findMany({
      where: counted,
      select: {
        id: true,
        // What getDisplayName reads. Without `shareFirstName`, a name its owner
        // hides would show.
        shareFirstName: true,
        preferredName: true,
        firstName: true,
        lastName: true,
        name: true,
        instagramHandle: true,
        emailNews: true,
        _count: { select: { pushTokens: true, webPushSubscriptions: true } }
      }
    }),
    // Anything in use was used in the last 30 days.
    prisma.signIn.findMany({
      where: { endedAt: null, lastUsedAt: { gte: new Date(now.getTime() - 30 * DAY_MS) } },
      select: { userId: true, kind: true, osVersion: true, signedInAt: true, lastUsedAt: true, endedAt: true }
    }),
    prisma.activityDay.findMany({ where: inPeriod, select: { day: true, webOnly: true, appOnly: true, both: true } }),
    // All of these, however old: they date each runtime version.
    prisma.appInstall.findMany({
      select: { id: true, platform: true, runtimeVersion: true, updateId: true, builtIn: true, onLatest: true, failedUpdateIds: true, firstSeenAt: true, lastSeenAt: true }
    }),
    prisma.appInstallUpdate.findMany({ select: { installId: true, updateId: true } }),
    prisma.appUpdate.findMany({ select: { id: true, platform: true, runtimeVersion: true, publishedAt: true, message: true } }),
    prisma.eventSignup.findMany({
      where: { user: countedAtNights, event: REAL_NIGHT },
      select: { eventId: true, status: true, checkedInAt: true, user: { select: { id: true, isPlaceholder: true } } }
    })
  ]);

  const visits = { ...visitTotals.finish({ joins }), cutDays };
  const joining = { ...joiningSums({ members: joiners }), inApp: joinedInApp(joiners, joins, [firstVisit, firstActivity]) };
  const memberNumbers = memberSums({ members: members.map(withoutHandle), signIns, activityDays, now });
  const updateNumbers = updateSums({ installs, reached, updates, now });
  return {
    madeAt: now.toISOString(),
    from: firstDay,
    to: to.toISOString().slice(0, 10),
    days,
    stage,
    counting: countingOn(),
    apps: appCountingOn(),
    headline: {
      visitors: visits.visitors,
      joined: joining.signedUp,
      activeMembers: memberNumbers.active,
      latestPercent: updateNumbers.latestPercent
    },
    visits,
    joining,
    members: memberNumbers,
    updates: updateNumbers,
    // Those in the period, and any still to come.
    nights: nightSums({ events, signups, now }).filter((night) => ukDay(new Date(night.date)) >= firstDay),
    reach: reachSums({ members })
  };
}
