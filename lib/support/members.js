// What pages read about supporters. Website only: none of this goes to the app.
import prisma from '../prisma.js';
import { PUBLIC_MEMBER_SELECT, toPublicMember } from '../publicProfile.js';
import { byName, wallNames } from '../memberWall.js';
import { isSupportOpen } from './config.js';
import { runningCosts } from './costs.js';
import { supportSummary } from './money.js';
import { SUPPORTING, supportView } from './rules.js';

export async function getSupport(userId) {
  return supportView(await prisma.supporter.findUnique({ where: { userId } }));
}

// The home page's invitation: { count } of supporters, or null for a member who
// is one, and while supporting is off. The page does without it if this fails.
export async function supportInvite(userId) {
  if (!isSupportOpen()) return null;
  try {
    if (await getSupport(userId)) return null;
    return { count: (await supportBoard()).count };
  } catch (error) {
    console.error('Support: couldn’t read supporters for the home page:', error);
    return null;
  }
}

// Which of these members get the badge.
export async function shownSupporterIds(userIds) {
  if (!userIds.length || !isSupportOpen()) return new Set();
  const rows = await prisma.supporter.findMany({
    where: { userId: { in: userIds }, shown: true, status: { in: SUPPORTING } },
    select: { userId: true }
  });
  return new Set(rows.map((row) => row.userId));
}

// The thank-you wall and the total. Everyone counts; only those who show their
// badge are named, A to Z so nobody ranks above anyone, and nobody who's hidden
// (lib/under18.js). No one's amount leaves here.
export async function supportBoard(now = new Date()) {
  const rows = await prisma.supporter.findMany({ where: { status: { in: SUPPORTING } } });
  const users = await prisma.user.findMany({
    where: { id: { in: rows.map((row) => row.userId) }, isPlaceholder: false },
    select: { ...PUBLIC_MEMBER_SELECT, under18At: true }
  });
  const hidden = new Set(users.filter((user) => user.under18At).map((user) => user.id));
  const members = new Map(users.map((user) => [user.id, toPublicMember(user)]));
  const counted = rows.filter((row) => members.has(row.userId));

  const shown = counted.filter((row) => row.shown && !hidden.has(row.userId)).map((row) => members.get(row.userId));
  const names = wallNames(shown);
  const named = shown
    .map(({ id, avatarUrl }) => ({ id, name: names.get(id), avatarUrl }))
    .sort((a, b) => byName(a.name, b.name));

  const costs = runningCosts(now);
  const paying = counted.filter((row) => row.status === 'active').map((row) => row.amountPence);
  return {
    count: counted.length,
    named,
    quiet: counted.length - named.length,
    summary: supportSummary({ count: counted.length, paying, running: costs.pence }),
    costs
  };
}
