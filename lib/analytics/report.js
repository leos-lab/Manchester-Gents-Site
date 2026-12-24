// The club's numbers as one report, for the portal's page. It holds members'
// names: each query asks only for the columns the sums need, and nothing here
// writes.
import prisma from '@/lib/prisma';
import { fromLondonInputs } from '@/lib/adminTime';
import { dayDate, ukDay } from './clean';
import { COUNTED_MEMBER, visitsKeptSince } from './daily';
import { appCountingOn, countingOn, MOST_VISITS_A_DAY } from './settings';
import { joiningSums, memberSums } from './sums/members';
import { nightSums, reachSums } from './sums/nights';
import { updateSums } from './sums/updates';
import { visitSums } from './sums/visits';

const DAY_MS = 24 * 60 * 60 * 1000;
const REAL_NIGHT = { published: true, isTest: false };

// A Worker has 128 MB, and running out can't be caught. Anyone can send visits,
// so they're read a few days at a time, and there's a limit to how many in all.
// Needing more than this, move the visit totals into SQL.
const MOST_AT_ONCE = MOST_VISITS_A_DAY;
const MOST_VISITS = 300_000;
export const TOO_MANY_VISITS = 'TOO_MANY_VISITS';
// Nor can made-up update checks be told from real ones: far more than the club's
// phones, and what those have run.
const MOST_INSTALLS = 5000;
const MOST_REACHED = 50_000;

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
// days that aren't whole: we stopped keeping their visits, or can't read them all.
async function addVisits(totals, counts) {
  for (const { from, to, rows } of batchesOf(counts)) {
    const cut = rows > MOST_AT_ONCE;
    totals.add(
      await prisma.pageVisit.findMany({
        where: { day: { gte: from, lte: to } },
        select: { day: true, visitor: true, page: true, referrer: true, source: true, medium: true, campaign: true, country: true, region: true, city: true, device: true },
        // A cut day's first rows, the same ones each time. Otherwise all of them,
        // and room for a few written since they were counted, but not for a flood.
        ...(cut ? { orderBy: [{ visitor: 'asc' }, { id: 'asc' }], take: MOST_AT_ONCE } : { take: rows + 1000 })
      })
    );
  }
  return counts.filter(({ _count }) => _count._all >= MOST_VISITS_A_DAY).map(({ day }) => day.toISOString().slice(0, 10)).sort();
}

// Visitors in the same number of days just before the period, counted by the
// database as the sums count them: one code on one day. Null when that can't be
// compared with the period: counting began during those days, some are older than
// visits are kept, or one of them isn't whole.
async function visitorsBefore({ from, days, firstVisit, now }) {
  const start = new Date(from.getTime() - days * DAY_MS);
  if (!firstVisit || firstVisit.day > start || start < visitsKeptSince(now)) return null;
  const [first, end] = [start, from].map((day) => day.toISOString().slice(0, 10));
  try {
    const [{ visitors, busiest }] = await prisma.$queryRaw`
      SELECT COALESCE(SUM(visitors), 0)::int AS visitors, COALESCE(MAX(visits), 0)::int AS busiest
      FROM (
        SELECT COUNT(DISTINCT "visitor") AS visitors, COUNT(*) AS visits
        FROM "PageVisit" WHERE "day" >= ${first}::date AND "day" < ${end}::date GROUP BY "day"
      ) AS each_day`;
    return busiest >= MOST_VISITS_A_DAY ? null : { visitors };
  } catch (error) {
    // The report is worth having without it. For raw SQL `code` only says it
    // failed; `meta.code` is the database's own reason.
    console.error('Analytics: counting the visitors before failed', error?.code || error?.name, ...(error?.meta?.code ? [error.meta.code] : []));
    return null;
  }
}

// What the update sums need of the installs: those seen in the last 30 days, the
// last seen first, and what they've run. `cut`: there were more than we read.
async function readInstalls({ updates, now }) {
  const recent = { lastSeenAt: { gte: new Date(now.getTime() - 30 * DAY_MS) } };
  const [installs, reached] = await Promise.all([
    prisma.appInstall.findMany({
      where: recent,
      select: { id: true, platform: true, runtimeVersion: true, updateId: true, builtIn: true, onLatest: true, failedUpdateIds: true, lastSeenAt: true },
      orderBy: [{ lastSeenAt: 'desc' }, { id: 'asc' }],
      take: MOST_INSTALLS + 1
    }),
    prisma.appInstallUpdate.findMany({
      where: { install: recent, updateId: { in: updates.map(({ id }) => id) } },
      select: { installId: true, updateId: true },
      orderBy: [{ firstSeenAt: 'desc' }, { installId: 'asc' }, { updateId: 'asc' }],
      take: MOST_REACHED + 1
    })
  ]);
  const cut = installs.length > MOST_INSTALLS || reached.length > MOST_REACHED;
  installs.splice(MOST_INSTALLS);
  reached.splice(MOST_REACHED);
  // Older installs matter only for when a runtime version was first seen.
  const starts = await prisma.appInstall.groupBy({
    by: ['platform', 'runtimeVersion'],
    where: { runtimeVersion: { in: [...new Set([...installs, ...updates].map(({ runtimeVersion }) => runtimeVersion))] } },
    _min: { firstSeenAt: true }
  });
  return { installs, reached, runtimes: starts.map(({ _min, ...runtime }) => ({ ...runtime, ..._min })), cut };
}

// A saved `name` can be the member's handle (the site falls back to it), which
// stays out of the report.
const plain = (name) => name?.trim().replace(/^@/, '').toLowerCase();
const withoutHandle = ({ instagramHandle, ...member }) => ({ ...member, name: plain(member.name) === plain(instagramHandle) ? null : member.name });

// Sign-ups the website didn't count as its own, from the day counting began, as
// before that a website sign-up left no trace. Null if it never has. Never below
// 0: a "joined" holds no member, so it can be a test member's.
function joinedInApp(joiners, joins, firstVisit) {
  if (!firstVisit) return null;
  const could = joiners.filter((member) => dayDate(ukDay(member.createdAt)) >= firstVisit.day);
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

  const [counts, firstVisit, events, updates] = await Promise.all([
    prisma.pageVisit.groupBy({ by: ['day'], where: inPeriod, _count: { _all: true } }),
    // When counting began, as far as we can tell. Not the first ActivityDay: a day
    // is saved with counting off too.
    prisma.pageVisit.findFirst({ orderBy: { day: 'asc' }, select: { day: true } }),
    // The whole history: a first-timer is someone who was at nothing before.
    prisma.event.findMany({ where: REAL_NIGHT, select: { id: true, slug: true, title: true, startTime: true, endTime: true, published: true, isTest: true } }),
    prisma.appUpdate.findMany({ select: { id: true, platform: true, runtimeVersion: true, publishedAt: true, message: true } })
  ]);
  if (counts.reduce((sum, { _count }) => sum + _count._all, 0) > MOST_VISITS) {
    throw Object.assign(new Error('Too many visits to add up.'), { code: TOO_MANY_VISITS });
  }

  const visitTotals = visitSums({ nights: events, from, to });
  const [cutDays, before, installRows, joins, joiners, members, signIns, activityDays, signups] = await Promise.all([
    addVisits(visitTotals, counts),
    visitorsBefore({ from, days, firstVisit, now }),
    readInstalls({ updates, now }),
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
    prisma.eventSignup.findMany({
      where: { user: countedAtNights, event: REAL_NIGHT },
      select: { eventId: true, status: true, checkedInAt: true, user: { select: { id: true, isPlaceholder: true } } }
    })
  ]);

  // With a day of its own cut, the period can't be compared either.
  const visits = { ...visitTotals.finish({ joins }), before: cutDays.length ? null : before, cutDays };
  const joining = { ...joiningSums({ members: joiners }), inApp: joinedInApp(joiners, joins, firstVisit) };
  const memberNumbers = memberSums({ members: members.map(withoutHandle), signIns, activityDays, now });
  const { cut, ...installNumbers } = installRows;
  const updateNumbers = { ...updateSums({ ...installNumbers, updates, now }), cut };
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
