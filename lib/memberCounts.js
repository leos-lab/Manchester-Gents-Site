// One definition for the head counts organisers see, so every screen agrees
// (the website admin, the app's admin API and the reminder routes).
// Pure Prisma `where` objects, no database calls.
//
//   a member          anyone who has signed up. Placeholders (profiles the team
//                     added for gents not signed up yet) are left out; test
//                     members and organisers count like everyone else.
//   new member        a member who signed up in the last 7 days ("this week")
//   written to        a member who isn't blocked for having said they're under 18
//                     (lib/under18.js): messages, news and reminders
//   hasn't replied    one of those with no place and no waiting-list place at
//                     the night
import { SEEN_BY_MEMBERS } from './under18.js';

export const NEW_MEMBER_DAYS = 7;
const DAY = 86_400_000;

export const MEMBER_WHERE = { isPlaceholder: false };
export const WRITE_TO_WHERE = SEEN_BY_MEMBERS;

// When "new this week" starts, counted back from now.
export function newMemberSince(now = new Date()) {
  return new Date(now.getTime() - NEW_MEMBER_DAYS * DAY);
}

export function isNewMember(user, now = new Date()) {
  if (!user || user.isPlaceholder) return false;
  const joined = new Date(user.createdAt ?? user.memberSince).getTime();
  return Number.isFinite(joined) && joined >= newMemberSince(now).getTime();
}

export function newMembersWhere(now = new Date()) {
  return { ...MEMBER_WHERE, createdAt: { gte: newMemberSince(now) } };
}

export function notRepliedWhere(eventId) {
  return { ...WRITE_TO_WHERE, eventsSignedUp: { none: { eventId, status: { in: ['CONFIRMED', 'WAITLISTED'] } } } };
}
