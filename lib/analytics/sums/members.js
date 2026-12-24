// Joining, and how members use the club: website, app or both. Pure sums: no
// database here.
import { getDisplayName } from '../../displayName';
import { ukDay } from '../clean';
import { inUse, kindTotals } from './kinds';

// `members` are the people who signed up in the period, each with
// `emailVerifiedAt`, `welcomeEmailSentAt` and `eventsSignedUp: [{ status }]`.
// Each step includes the next. A place is only given to a confirmed email, and
// changing address clears `emailVerifiedAt` but not that they once confirmed
// (the welcome email, which members from before the check were marked with).
export function joiningSums({ members }) {
  const hasPlace = (member) => member.eventsSignedUp.some((signup) => signup.status === 'CONFIRMED');
  const confirmed = members.filter((member) => member.emailVerifiedAt || member.welcomeEmailSentAt || hasPlace(member));
  return { signedUp: members.length, confirmed: confirmed.length, firstNight: confirmed.filter(hasPlace).length };
}

const byNumber = new Intl.Collator('en-GB', { numeric: true }).compare;
const platform = (version) => version.split(' ')[0];
// iPhone then Android, each newest first.
const newestFirst = (a, b) => byNumber(platform(b).toLowerCase(), platform(a).toLowerCase()) || byNumber(b, a);
const COLUMNS = { IPHONE_APP: 'iphone', ANDROID_APP: 'android', APP: 'app', WEB: 'web' };

// The site's name for them, but never their handle, which the site falls back to.
const nameOf = (member) => getDisplayName({ ...member, instagramHandle: null }) || 'No name';

function listLine(member, rows) {
  const counts = { iphone: 0, android: 0, app: 0, web: 0 };
  for (const row of rows) counts[COLUMNS[row.kind]] += 1;
  const versions = rows.filter((row) => row.kind !== 'WEB' && row.osVersion).map((row) => row.osVersion);
  return {
    id: member.id,
    name: nameOf(member),
    ...counts,
    versions: [...new Set(versions)].sort(newestFirst),
    lastUsed: new Date(Math.max(...rows.map((row) => row.lastUsedAt.getTime()))).toISOString()
  };
}

// Members on each major version of iOS and Android, once each.
function versionTotals(rowsByMember) {
  const totals = new Map();
  for (const rows of rowsByMember) {
    const theirs = new Set(rows.filter((row) => row.kind !== 'WEB').map((row) => row.osVersion?.split('.')[0] || 'Unknown'));
    for (const name of theirs) totals.set(name, (totals.get(name) || 0) + 1);
  }
  return [...totals].map(([name, members]) => ({ name, members })).sort((a, b) => b.members - a.members || byNumber(a.name, b.name));
}

// Saved totals, and today's from the sign-ins (today's saved row was made at the
// start of the day). All zeros means no data, not no members.
function trendOf(activityDays, todays, now) {
  const today = ukDay(now);
  const saved = activityDays.map(({ day, webOnly, appOnly, both }) => ({ day: day.toISOString().slice(0, 10), webOnly, appOnly, both }));
  return [...saved.filter((row) => row.day !== today), { day: today, ...todays }]
    .filter((row) => row.webOnly || row.appOnly || row.both)
    .sort((a, b) => byNumber(a.day, b.day));
}

// `members` are everyone who's counted; sign-ins of anyone else are ignored.
export function memberSums({ members, signIns, activityDays, now }) {
  const byId = new Map(members.map((member) => [member.id, member]));
  const current = signIns.filter((row) => byId.has(row.userId) && inUse(row, now));
  const byMember = new Map();
  for (const row of current) {
    if (!byMember.has(row.userId)) byMember.set(row.userId, []);
    byMember.get(row.userId).push(row);
  }
  const list = [...byMember]
    .map(([id, rows]) => listLine(byId.get(id), rows))
    .sort((a, b) => byNumber(b.lastUsed, a.lastUsed) || byNumber(a.name, b.name) || byNumber(a.id, b.id));
  const totals = kindTotals(current, now);
  return {
    active: list.length,
    ...totals,
    list,
    versions: versionTotals(byMember.values()),
    trend: trendOf(activityDays, totals, now)
  };
}
