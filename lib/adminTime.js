// Dates for the admin pages, in London time and plain words. Safe in client
// components (no database). Builds on lib/tonight.js.
import { londonParts, numberWords, clockTime } from './tonight.js';

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const pad = (n) => String(n).padStart(2, '0');

// "Thursday 16 January" (with the year when it isn't this year).
export function londonDateLabel(value, now = new Date()) {
  const p = londonParts(value);
  if (!p) return '';
  const year = p.year !== londonParts(now).year ? ` ${p.year}` : '';
  return `${p.weekday} ${p.day} ${MONTHS[p.month - 1]}${year}`;
}

// "16 January" this year, "March 2025" before.
export function shortDate(value, now = new Date()) {
  const p = londonParts(value);
  if (!p) return '';
  return p.year === londonParts(now).year ? `${p.day} ${MONTHS[p.month - 1]}` : `${MONTHS[p.month - 1]} ${p.year}`;
}

// "3 November 2026".
export function fullDate(value) {
  const p = londonParts(value);
  return p ? `${p.day} ${MONTHS[p.month - 1]} ${p.year}` : '';
}

// "Thursday 16 January, 7pm" (no "from").
export function dateAndTime(value, now = new Date()) {
  const label = londonDateLabel(value, now);
  return label ? `${label}, ${clockTime(value)}` : '';
}

// "just now", "two hours ago", "yesterday", "three days ago", then a date.
export function ago(value, now = new Date()) {
  const date = value ? new Date(value) : null;
  if (!date || Number.isNaN(date.getTime())) return '';
  const minutes = Math.round((now - date) / 60000);
  if (minutes < 2) return 'just now';
  if (minutes < 60) return `${numberWords(minutes)} minutes ago`;
  const hours = Math.round(minutes / 60);
  const days = londonParts(now).dayNumber - londonParts(date).dayNumber;
  if (days === 0) return hours === 1 ? 'an hour ago' : `${numberWords(hours)} hours ago`;
  if (days === 1) return 'yesterday';
  if (days < 7) return `${numberWords(days)} days ago`;
  return `on ${shortDate(date, now)}`;
}

// A London date and time as form values: { date: 'YYYY-MM-DD', time: 'HH:MM' }.
export function toLondonInputs(value) {
  const p = londonParts(value);
  if (!p) return { date: '', time: '' };
  return { date: `${p.year}-${pad(p.month)}-${pad(p.day)}`, time: `${pad(p.hour)}:${pad(p.minute)}` };
}

// Form values in London time back to an ISO string (handles BST/GMT).
export function fromLondonInputs(date, time = '00:00') {
  const d = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date || '');
  const t = /^(\d{1,2}):(\d{2})/.exec(time || '00:00');
  if (!d || !t) return null;
  const wanted = Date.UTC(Number(d[1]), Number(d[2]) - 1, Number(d[3]), Number(t[1]), Number(t[2]));
  let guess = wanted;
  for (let i = 0; i < 2; i += 1) {
    const p = londonParts(guess);
    const shown = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute);
    guess += wanted - shown;
  }
  return new Date(guess).toISOString();
}

// "34 of 40 places taken" style helpers.
export function plural(n, one, many = `${one}s`) {
  return `${n} ${n === 1 ? one : many}`;
}

// "Two members", "one gent": numberWords with a capital when it starts a sentence.
export function countWords(n, { capital = false } = {}) {
  const word = n <= 12 ? numberWords(n) : String(n);
  return capital ? word.charAt(0).toUpperCase() + word.slice(1) : word;
}
