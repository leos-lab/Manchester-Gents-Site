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

// "8.52pm" today, "Mon" this week, then "16 Jan" (the chat list, notifications).
export function messageTime(iso) {
  const p = londonParts(iso);
  const today = londonParts(new Date());
  if (!p || !today) return '';
  const days = today.dayNumber - p.dayNumber;
  if (days === 0) return londonClock(iso);
  if (days > 0 && days < 6) return p.weekday.slice(0, 3);
  return `${p.day} ${MONTHS_SHORT[p.month - 1]}${p.year !== today.year ? ` ${p.year}` : ''}`;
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
