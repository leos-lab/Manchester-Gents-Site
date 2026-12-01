// The members wall's wording and filters, shared by the website's /members
// page and the app API (GET /api/v1/members). Pure functions, no database:
// tested in Node (test/memberWall.test.mjs).
import { londonParts } from './tonight.js';

export const DAY = 86_400_000;
export const NEW_WINDOW_DAYS = 30; // the "New" filter
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

// Filters: everyone | new (joined in the last 30 days) | met (been to a night
// with you) | going (going to the next night). The website's ?show=next is
// the API's filter=going.
export const WALL_FILTERS = ['everyone', 'new', 'met', 'going'];

export function wallFilter(value) {
  const v = String(value || '').toLowerCase();
  if (v === 'next') return 'going';
  return WALL_FILTERS.includes(v) ? v : 'everyone';
}

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

// "November 2026": the month a member joined, in London time.
export function joinedLabel(memberSince) {
  const p = londonParts(memberSince);
  return p ? `${MONTHS[p.month - 1]} ${p.year}` : null;
}

export function isNewThisWeek(memberSince, now = new Date()) {
  const joined = new Date(memberSince).getTime();
  return Number.isFinite(joined) && now.getTime() - joined < 7 * DAY;
}

// The line under a member's name on the wall: "New this week", "Joined in
// November", "4 nights", "On the team" or "No nights yet".
//   member  toPublicMember() shape (memberSince, isAdmin)
//   nights  past nights they've been to
export function wallNote(member, nights, now = new Date()) {
  const joined = new Date(member?.memberSince);
  const age = now.getTime() - joined.getTime();
  if (Number.isFinite(age)) {
    if (age < 7 * DAY) return 'New this week';
    if (age < 31 * DAY) {
      const p = londonParts(joined);
      if (p) return `Joined in ${MONTHS[p.month - 1]}`;
    }
  }
  if (nights) return plural(nights, 'night', 'nights');
  return member?.isAdmin ? 'On the team' : 'No nights yet';
}

const hasLetter = (name) => /[\p{L}\p{N}]/u.test(String(name ?? ''));
// Names that are only punctuation ("…") go after the rest.
const byName = (a, b) =>
  Number(!hasLetter(a)) - Number(!hasLetter(b)) || String(a).localeCompare(String(b), 'en-GB', { sensitivity: 'base' });

// Wall order: members with a photo first (a wall of faces reads as a club),
// then newest first for the New filter, else by name (as people read it).
export function sortWall(members, filter) {
  return [...(members || [])].sort(
    (a, b) =>
      Number(Boolean(b.avatarUrl)) - Number(Boolean(a.avatarUrl)) ||
      (filter === 'new' ? new Date(b.memberSince) - new Date(a.memberSince) : byName(a.name, b.name))
  );
}

const nameKey = (name) => String(name ?? '').trim().toLocaleLowerCase('en-GB');

// A member's Instagram handle as the wall shows it ("@alex_m"), or null
// (no Instagram: those members have a stand-in handle).
export function wallHandle(member) {
  const handle = member?.instagram?.handle;
  return handle && !handle.startsWith('noinsta_') ? `@${handle}` : null;
}

// The name under each portrait, by member id. A member's shown name, except
// when it's only punctuation ("…") or another member on the same wall has the
// same name ("Alex"): then their Instagram handle, so each tile is someone.
//   members  toPublicMember() shapes (name, instagram)
export function wallNames(members) {
  const counts = new Map();
  for (const m of members || []) counts.set(nameKey(m.name), (counts.get(nameKey(m.name)) || 0) + 1);
  return new Map(
    (members || []).map((m) => {
      const clash = !hasLetter(m.name) || counts.get(nameKey(m.name)) > 1;
      return [m.id, (clash && wallHandle(m)) || (hasLetter(m.name) ? m.name : 'A member')];
    })
  );
}
