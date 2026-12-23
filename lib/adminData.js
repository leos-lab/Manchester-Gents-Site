// Server-side reads shared by the admin pages (app/admin/**, a night's admin
// pages). Kept small: each page loads what it shows.
import prisma from './prisma';
import { doorEvent } from './doorWindow';
import { getPhotoNoticeConfig } from './photoNoticeConfig';
import { getDisplayName } from './displayName';
import { openReports } from './heldPhotos';
import { photoSrc } from './memberPhotoRef';
import { isTestSite } from './siteStage';

// Android testers whose Google account hasn't been added in Play Console yet.
export const GOOGLE_WAITING = { googleEmail: { not: null }, googleAddedAt: null, userId: { not: null } };

// Badges in the admin menu: open chat reports (one per message), with any
// locked photos still to be reported to the authorities, and app
// access requests waiting for an answer. On dev and UAT, also new feedback from
// beta testers and Google accounts to add for them (null on the live site).
// `door`: whether a night's door list is open (openDoorNight).
export async function navCounts() {
  try {
    const testSite = await isTestSite();
    const [reports, beta, feedback, googleAccounts, door] = await Promise.all([
      openReports().then(async ({ where, waiting }) => (await prisma.chatReport.groupBy({ by: ['messageId'], where })).length + waiting),
      prisma.betaRequest.count({ where: { status: 'PENDING' } }),
      testSite ? prisma.betaFeedback.count({ where: { status: 'NEW' } }) : 0,
      testSite ? prisma.betaTester.count({ where: GOOGLE_WAITING }) : 0,
      openDoorNight()
    ]);
    return { reports, settings: beta, testers: testSite ? feedback + googleAccounts : null, door: Boolean(door) };
  } catch (error) {
    console.error('Admin menu counts failed', error);
    // The door page itself says when there's no list, so don't lose it.
    return { reports: 0, settings: 0, testers: null, door: true };
  }
}

// The night "On the door" opens, or null outside the week either side of one
// (lib/doorWindow.js).
export async function openDoorNight(now = new Date()) {
  const WEEK = 7 * 86_400_000;
  const events = await prisma.event.findMany({
    // Twice as far back: the week after counts from when it ended.
    where: { published: true, startTime: { gte: new Date(now.getTime() - 2 * WEEK), lte: new Date(now.getTime() + WEEK) } },
    select: { id: true, slug: true, title: true, startTime: true, endTime: true, published: true }
  });
  return doorEvent(events, now);
}

// { going, waiting, gaveBack, arrived } from a night's signups ({ status, checkedInAt }).
export function signupCounts(attendees = []) {
  const counts = { going: 0, waiting: 0, gaveBack: 0, arrived: 0 };
  for (const a of attendees) {
    if (a.status === 'CONFIRMED') {
      counts.going += 1;
      if (a.checkedInAt) counts.arrived += 1;
    } else if (a.status === 'WAITLISTED') counts.waiting += 1;
    else if (a.status === 'CANCELLED') counts.gaveBack += 1;
  }
  return counts;
}

// Event fields the admin night lists and covers need.
export const NIGHT_SELECT = {
  id: true,
  slug: true,
  title: true,
  subtitle: true,
  location: true,
  startTime: true,
  endTime: true,
  signupDeadline: true,
  capacity: true,
  published: true,
  chatEnabled: true,
  galleryUrl: true,
  coverImageUrl: true,
  coverFocus: true,
  featuredPhotoIds: true,
  isTest: true,
  createdAt: true,
  attendees: { select: { status: true, checkedInAt: true } }
};

// The latest photography notice and how many members have agreed to it.
// Agreeing before the notice was last changed doesn't count (that's how
// "Ask members to agree again" works: it bumps the notice's date).
export async function photoNoticeStats() {
  const config = await getPhotoNoticeConfig();
  const since = config.updatedAt || null;
  const [members, agreed] = await Promise.all([
    prisma.user.count({ where: { isPlaceholder: false } }),
    prisma.user.count({
      where: { isPlaceholder: false, photoNoticeAgreedAt: since ? { gte: since } : { not: null } }
    })
  ]);
  return { enabled: Boolean(config.enabled), updatedAt: since, members, agreed };
}

// Has this member agreed to the current notice?
export function agreedToLatest(agreedAt, noticeUpdatedAt) {
  if (!agreedAt) return false;
  if (!noticeUpdatedAt) return true;
  return new Date(agreedAt) >= new Date(noticeUpdatedAt);
}

// A person for the admin lists: name, handle, and the face to show (public
// avatar, else the private reference photo, which admins may see).
export function personFor(user) {
  if (!user) return null;
  return {
    id: user.id,
    name: getDisplayName(user) || 'A member',
    firstName: user.preferredName?.trim() || user.firstName?.trim() || getDisplayName(user) || 'him',
    // noinsta_… is a stand-in for members without Instagram: not a handle to show.
    handle: user.instagramHandle && !user.instagramHandle.startsWith('noinsta_') ? user.instagramHandle : null,
    face: user.avatarUrl || photoSrc(user.profilePhotoUrl, 'thumb') || null,
    href: `/admin/members/${encodeURIComponent(user.instagramHandle || user.id)}`
  };
}

export const PERSON_SELECT = {
  id: true,
  instagramHandle: true,
  firstName: true,
  lastName: true,
  preferredName: true,
  shareFirstName: true,
  name: true,
  avatarUrl: true,
  profilePhotoUrl: true
};
