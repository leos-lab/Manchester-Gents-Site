// A small club for tests about a member the others may not see: Archie (an
// admin), Bertie and Alfie, who were all at the Autumn Social and are all going
// to the New Year Social. Relations are on the rows themselves, as the test
// database (site.mjs) wants them.
import { db } from './site.mjs';

const DAY = 24 * 60 * 60 * 1000;
export const inDays = (days) => new Date(Date.now() + days * DAY);

const EVERYONE = { role: 'MEMBER', isPlaceholder: false, isTest: false, shareFirstName: true, preferredName: null, avatarUrl: null, emailNews: true, emailVerifiedAt: new Date('2025-03-01'), whatsNewSeenAt: new Date('2026-12-01'), ageConfirmedAt: new Date('2026-12-01'), under18At: null, createdAt: new Date('2025-03-01') };

export async function person(id, more = {}) {
  const row = await db.user.create({
    data: { ...EVERYONE, id, firstName: id[0].toUpperCase() + id.slice(1), lastName: 'Example', instagramHandle: `${id}.example`, email: `${id}@example.org`, eventsSignedUp: [], chatRooms: [], pushTokens: [], betaRequests: [], ...more }
  });
  return Object.defineProperty(row, '_count', { enumerable: true, get: () => ({ eventsSignedUp: row.eventsSignedUp.length }) });
}

export async function night(id, startTime, more = {}) {
  const row = await db.event.create({ data: { id, slug: id, title: id.split('-').map((w) => w[0].toUpperCase() + w.slice(1)).join(' '), startTime, capacity: null, featuredPhotoIds: [], attendees: [], location: 'The Albert, Manchester', ...more } });
  // For what's read whole, where Prisma would count the places.
  return Object.defineProperty(row, '_count', { enumerable: true, get: () => ({ attendees: row.attendees.filter((each) => each.status === 'CONFIRMED').length }) });
}

export async function goes(user, event, more = {}) {
  const row = await db.eventSignup.create({ data: { eventId: event.id, userId: user.id, status: 'CONFIRMED', checkedInAt: null, specialRequests: null, ...more } });
  // The very rows, so a change to one shows everywhere.
  Object.assign(row, { user, event });
  user.eventsSignedUp.push(row);
  event.attendees.push(row);
  return row;
}

export async function club() {
  const archie = await person('archie', { role: 'ADMIN' });
  const bertie = await person('bertie');
  const alfie = await person('alfie');
  const past = await night('autumn-social', inDays(-60));
  const next = await night('new-year-social', inDays(20), { capacity: 10 });
  for (const each of [archie, bertie, alfie]) {
    await goes(each, past, { checkedInAt: past.startTime });
    await goes(each, next);
  }
  return { archie, bertie, alfie, past, next };
}
