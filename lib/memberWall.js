// The members wall's wording and filters, shared by the website's /members
// page and the app API (GET /api/v1/members). Pure functions, no database:
// tested in Node (test/memberWall.test.mjs).
import { londonParts } from './tonight.js';
import { NEW_MEMBER_DAYS } from './memberCounts.js';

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
  return Number.isFinite(joined) && now.getTime() - joined < NEW_MEMBER_DAYS * DAY;
}

// The line under a member's name on the wall: "New this week", "Joined in
// November", "4 nights", "On the team" or "No nights yet".
//   member  toPublicMember() shape (memberSince, isAdmin)
//   nights  past nights they've been to
export function wallNote(member, nights, now = new Date()) {
  const joined = new Date(member?.memberSince);
  const age = now.getTime() - joined.getTime();
  if (Number.isFinite(age)) {
    if (age < NEW_MEMBER_DAYS * DAY) return 'New this week';
    if (age < 31 * DAY) {
      const p = londonParts(joined);
      if (p) return `Joined in ${MONTHS[p.month - 1]}`;
    }
  }
  if (nights) return plural(nights, 'night', 'nights');
  return member?.isAdmin ? 'On the team' : 'No nights yet';
}

const hasLetter = (name) => /[\p{L}\p{N}]/u.test(String(name ?? ''));
// Names that are only punctuation ("…") go after the rest. A handle sorts
// under its first letter ("@dapperdave78" with the D's), as people read it.
const sortKey = (name) => String(name ?? '').replace(/^@/, '');
export const byName = (a, b) =>
  Number(!hasLetter(a)) - Number(!hasLetter(b)) || sortKey(a).localeCompare(sortKey(b), 'en-GB', { sensitivity: 'base' });

const nameKey = (name) => String(name ?? '').trim().toLocaleLowerCase('en-GB');

// A member's Instagram handle as the wall shows it ("@alex_m"), or null
// (no Instagram: those members have a stand-in handle).
export function wallHandle(member) {
  const handle = member?.instagram?.handle;
  return handle && !handle.startsWith('noinsta_') ? `@${handle}` : null;
}

function countBy(values) {
  const counts = new Map();
  for (const v of values) counts.set(nameKey(v), (counts.get(nameKey(v)) || 0) + 1);
  return counts;
}

// The name under each portrait, by member id, every one different:
//   1. the member's shown name ("Alex"),
//   2. their Instagram handle when that name is only punctuation ("…") or
//      another member on the same wall has it,
//   3. with no handle, the name and the month they joined ("Alex, joined
//      Nov 2026"), or the day when that clashes too ("Alex, joined
//      3 Nov 2026"), and a number on the rare one that still clashes.
//   members  toPublicMember() shapes (name, instagram, memberSince)
export function wallNames(members) {
  const list = members || [];
  const counts = countBy(list.map((m) => m.name));
  const first = list.map((m) => {
    const clash = !hasLetter(m.name) || counts.get(nameKey(m.name)) > 1;
    return { m, name: (clash && wallHandle(m)) || (hasLetter(m.name) ? m.name : 'A member') };
  });
  // Adds when they joined to the names that still clash.
  const joined = (list, withDay) => {
    const counts = countBy(list.map((f) => f.name));
    return list.map((f) => {
      if (counts.get(nameKey(f.name)) < 2 || f.base.startsWith('@')) return f;
      const p = londonParts(f.m.memberSince);
      if (!p) return f;
      return { ...f, name: `${f.base}, joined ${withDay ? `${p.day} ` : ''}${MONTHS[p.month - 1].slice(0, 3)} ${p.year}` };
    });
  };
  const second = joined(joined(first.map((f) => ({ ...f, base: f.name })), false), true);
  const secondCounts = countBy(second.map((f) => f.name));
  const seen = new Map();
  return new Map(
    second.map((f) => {
      const key = nameKey(f.name);
      if (secondCounts.get(key) < 2) return [f.m.id, f.name];
      const n = (seen.get(key) || 0) + 1;
      seen.set(key, n);
      return [f.m.id, n === 1 ? f.name : `${f.name} (${n})`];
    })
  );
}

// Wall order: members with a photo first (a wall of faces reads as a club),
// then newest first for the New filter, else by the name the wall shows
// (wallNames), so a handle sorts where it appears.
//   names  the wallNames() map, if the caller already has it
export function sortWall(members, filter, names = wallNames(members)) {
  const shown = (m) => (m.id != null && names.has(m.id) ? names.get(m.id) : m.name);
  return [...(members || [])].sort(
    (a, b) =>
      Number(Boolean(b.avatarUrl)) - Number(Boolean(a.avatarUrl)) ||
      (filter === 'new' ? new Date(b.memberSince) - new Date(a.memberSince) : byName(shown(a), shown(b)))
  );
}
