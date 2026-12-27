// Dates and names the club's way, built on src/lib/tonight.js (the copy of
// the website's lib/tonight.js), so the app and the website say a date the
// same: London time, the weekday with no comma, "7pm" and "7.30pm".
import { clockTime as londonClock, dayLabel, londonParts } from './tonight.js';

const MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

// { weekday: 'Thu', day: '16', month: 'Jan' } for a date stamp.
export function eventDay(iso) {
  const p = londonParts(iso);
  if (!p) return { weekday: '', day: '', month: '' };
  return { weekday: p.weekday.slice(0, 3), day: String(p.day), month: MONTHS_SHORT[p.month - 1] };
}

// { date: 'Thursday 16 January 2027', time: '7pm to 11pm' }. The year is always
// there: these label a night on its own (admin lists, messages).
export function eventWhen(startIso, endIso) {
  const date = dayLabel(startIso, { now: new Date(0) });
  const start = londonClock(startIso);
  const end = endIso ? londonClock(endIso) : null;
  return { date, time: end ? `${start} to ${end}` : start };
}

// "8.52pm" today, "Yesterday", "Mon" this week, then "16 Jan" (the chat list, notifications).
export function messageTime(iso) {
  const p = londonParts(iso);
  const today = londonParts(new Date());
  if (!p || !today) return '';
  const days = today.dayNumber - p.dayNumber;
  if (days === 0) return londonClock(iso);
  if (days === 1) return 'Yesterday';
  if (days > 1 && days < 6) return p.weekday.slice(0, 3);
  return shortDate(p, today);
}

const shortDate = (p, today) => `${p.day} ${MONTHS_SHORT[p.month - 1]}${p.year !== today.year ? ` ${p.year}` : ''}`;

// In the notification inbox: "8.52pm" while the heading above names the day,
// "10 Jan" under the ones that don't ("Over a week ago", a month).
export function inboxTime(iso, now = new Date()) {
  const p = londonParts(iso);
  const today = londonParts(now);
  if (!p || !today) return '';
  return today.dayNumber - p.dayNumber < 7 ? clockTime(iso) : shortDate(p, today);
}

// The time inside a chat, where day dividers already say the day: "8.52pm".
export function clockTime(iso) {
  return londonClock(iso) || '';
}

// "Today", "Yesterday", then "Thursday 16 January" (with the year when it isn't this year).
export function dayDivider(iso) {
  const p = londonParts(iso);
  const today = londonParts(new Date());
  if (!p || !today) return '';
  const days = today.dayNumber - p.dayNumber;
  if (days === 0) return 'Today';
  if (days === 1) return 'Yesterday';
  return dayLabel(iso);
}

// "November 2026".
export function memberSince(iso) {
  const p = londonParts(iso);
  if (!p) return '';
  return new Date(Date.UTC(p.year, p.month - 1, 15)).toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' });
}

// "Bertie" from "Bertie Wooster", for action labels ("Make Bertie an admin").
export function firstName(name = '') {
  return name.trim().split(/\s+/)[0] || name;
}

// A member's letter for an avatar without a photo: the first letter of their
// name ("A" for Alfie), shown in Thelorin. Punctuation-only names get "M".
export function initial(name = '') {
  const match = String(name || '').match(/[\p{L}\p{N}]/u);
  return match ? match[0].toUpperCase() : 'M';
}

// Two letters for a members-wall tile without a photo, so the wall isn't
// runs of identical "A" tiles (H2): the initials of a name with two words
// ("Alex Rand" -> "AR"), else the first two letters of the name the wall
// shows ("@dapperdave78" -> "Da", "Alex" -> "Al").
//   member  { name, wallName }
export function wallInitials(member) {
  const words = (text) =>
    String(text || '')
      .replace(/^@/, '')
      .replace(/,.*$/, '') // "Alex, joined Nov 2026"
      .split(/[\s._-]+/)
      .map((w) => w.replace(/[^\p{L}\p{N}]/gu, ''))
      .filter(Boolean);
  const name = words(member?.name);
  if (name.length >= 2) return (name[0][0] + name[1][0]).toUpperCase();
  const shownWords = words(member?.wallName || member?.name);
  if (shownWords.length >= 2) return (shownWords[0][0] + shownWords[1][0]).toUpperCase();
  const shown = shownWords[0];
  if (!shown) return 'MG';
  return shown.length > 1 ? shown[0].toUpperCase() + shown[1].toLowerCase() : shown.toUpperCase();
}

// Two initials ("AE"), for places too small for a letter in Thelorin.
export function initials(name = '') {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return ((parts[0]?.[0] || '') + (parts[1]?.[0] || '')).toUpperCase() || 'MG';
}

// "3 November 2026".
export function longDate(iso) {
  const p = londonParts(iso);
  if (!p) return null;
  return dayLabel(iso, { now: new Date(0) }).replace(/^\S+ /, '');
}

// When they agreed to the community guidelines: to the latest version, and the
// first time, if that was another day. A website from before versions sends
// only the first.
export function guidelinesAgreed({ termsSignedAt, guidelinesAgreedAt }) {
  const first = termsSignedAt ? longDate(termsSignedAt) : null;
  const latest = guidelinesAgreedAt ? longDate(guidelinesAgreedAt) : first;
  if (!latest) return 'You’ve agreed to them.';
  return `You agreed to them on ${latest}${first && first !== latest ? `, and first on ${first}` : ''}.`;
}

// The same, for an admin looking at a member.
export function guidelinesAccepted({ termsAgreed, termsSignedAt, guidelinesAgreedAt }) {
  if (termsAgreed === false) return termsSignedAt ? `Accepted earlier ones on ${longDate(termsSignedAt)}, not the latest` : 'Not accepted yet';
  const latest = guidelinesAgreedAt || termsSignedAt;
  return latest ? `Accepted ${longDate(latest)}` : 'Accepted';
}
