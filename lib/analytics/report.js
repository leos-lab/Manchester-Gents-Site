// The club's numbers as one report, for the portal's page. It holds members'
// names: each query asks only for the columns the sums need, and nothing here
// writes. Every row in the period is read, which is fine for a club this size;
// past about 200,000 visits a year, move the visit totals into SQL.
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

// A saved `name` can be the member's handle (the site falls back to it), which
// stays out of the report.
const plain = (name) => name?.trim().replace(/^@/, '').toLowerCase();
const withoutHandle = ({ instagramHandle, ...member }) => ({ ...member, name: plain(member.name) === plain(instagramHandle) ? null : member.name });

// Sign-ups the website didn't count as its own. From the first day anything was
// counted, as before that a website sign-up left no trace; null if nothing was.
// Never below 0: a "joined" holds no member, so it can be a test member's.
function joinedInApp(joiners, visits, joins) {
  const since = [...visits, ...joins].reduce((first, { day }) => Math.min(first, day.getTime()), Infinity);
  if (since === Infinity) return null;
  const could = joiners.filter((member) => dayDate(ukDay(member.createdAt)).getTime() >= since);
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

  const [visits, joins, joiners, members, signIns, activityDays, installs, reached, updates, events, signups] = await Promise.all([
    prisma.pageVisit.findMany({
      where: inPeriod,
      select: { day: true, visitor: true, page: true, referrer: true, source: true, medium: true, campaign: true, country: true, region: true, city: true, device: true }
    }),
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
    // The whole history: a first-timer is someone who was at nothing before.
    prisma.event.findMany({ where: REAL_NIGHT, select: { id: true, slug: true, title: true, startTime: true, endTime: true, published: true, isTest: true } }),
    prisma.eventSignup.findMany({
      where: { user: countedAtNights, event: REAL_NIGHT },
      select: { eventId: true, status: true, checkedInAt: true, user: { select: { id: true, isPlaceholder: true } } }
    })
  ]);

  const visitNumbers = visitSums({ visits, joins, nights: events, from, to });
  const joining = { ...joiningSums({ members: joiners }), inApp: joinedInApp(joiners, visits, joins) };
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
      visitors: visitNumbers.visitors,
      joined: joining.signedUp,
      activeMembers: memberNumbers.active,
      latestPercent: updateNumbers.latestPercent
    },
    visits: visitNumbers,
    joining,
    members: memberNumbers,
    updates: updateNumbers,
    // Those in the period, and any still to come.
    nights: nightSums({ events, signups, now }).filter((night) => ukDay(new Date(night.date)) >= firstDay),
    reach: reachSums({ members })
  };
}
