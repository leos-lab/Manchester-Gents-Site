// Unit tests for lib/tonight.js (npm run test:unit). Times are written in UTC;
// the comments give London time.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  nightPhase,
  nightSentence,
  nightHeadline,
  nightDateLabel,
  nightShortDate,
  currentNight,
  numberWords,
  timeWords,
  clockTime,
  venueShortName,
  nightName,
  daysUntil,
  dayLabel,
  FAR_AHEAD_DAYS
} from '../lib/tonight.js';

// Thursday 14 January 2027, 7pm (GMT).
const january = {
  title: 'January Social',
  location: 'The Lodge, Spinningfields',
  startTime: '2027-01-14T19:00:00Z',
  createdAt: '2026-11-01T10:00:00Z'
};
const at = (iso) => new Date(iso);

test('number words: one to twenty-one, then digits', () => {
  assert.equal(numberWords(1), 'one');
  assert.equal(numberWords(16), 'sixteen');
  assert.equal(numberWords(21), 'twenty-one');
  assert.equal(numberWords(22), '22');
  assert.equal(numberWords(140), '140');
});

test('time words', () => {
  assert.equal(timeWords('2027-01-14T19:00:00Z'), 'seven');
  assert.equal(timeWords('2027-01-14T19:30:00Z'), 'half past seven');
  assert.equal(timeWords('2027-01-14T20:00:00Z'), 'eight');
  assert.equal(timeWords('2027-01-14T19:15:00Z'), 'quarter past seven');
  assert.equal(timeWords('2027-01-14T19:45:00Z'), 'quarter to eight');
  assert.equal(timeWords('2027-01-14T23:45:00Z'), 'quarter to midnight');
  assert.equal(timeWords('2027-01-14T12:00:00Z'), 'midday');
  assert.equal(timeWords('2027-01-14T19:10:00Z'), '7.10pm');
  // Summer time: 18:30 UTC is 7.30pm in London.
  assert.equal(timeWords('2027-07-08T18:30:00Z'), 'half past seven');
  assert.equal(clockTime('2027-07-08T18:30:00Z'), '7.30pm');
  assert.equal(clockTime('2027-07-08T11:00:00Z'), 'midday');
  assert.equal(clockTime('2027-07-08T23:00:00Z'), 'midnight');
  assert.equal(clockTime('2027-07-08T23:57:00Z'), '12.57am');
});

test('venue short name and night name', () => {
  assert.equal(venueShortName('The Lodge, 3 Hardman Square, Spinningfields'), 'The Lodge');
  assert.equal(venueShortName('Albert’s Schloss'), 'Albert’s Schloss');
  assert.equal(venueShortName('  '), null);
  assert.equal(venueShortName(null), null);
  assert.equal(nightName('January Social'), 'the January Social');
  assert.equal(nightName('Burns Night'), 'Burns Night');
  assert.equal(nightName('Valentine’s Drinks'), 'Valentine’s Drinks');
  assert.equal(nightName("New Year's Eve"), "New Year's Eve");
  assert.equal(nightName('The Christmas Party'), 'The Christmas Party');
  assert.equal(nightName('Halloween'), 'Halloween');
  assert.equal(nightName('Halloween Party'), 'the Halloween Party');
});

test('date labels in London time', () => {
  assert.equal(nightDateLabel(january), 'Thursday 14 January, from 7pm');
  assert.equal(nightDateLabel(january, { year: true }), 'Thursday 14 January 2027, from 7pm');
  assert.equal(nightDateLabel(january, { time: false }), 'Thursday 14 January');
  assert.equal(nightShortDate(january), '14 Jan');
  // 11.30pm UTC on 30 June is 12.30am on 1 July in London.
  assert.equal(nightDateLabel({ startTime: '2027-06-30T23:30:00Z' }), 'Thursday 1 July, from 12.30am');
  assert.equal(nightDateLabel({ startTime: '2027-07-08T18:30:00Z' }), 'Thursday 8 July, from 7.30pm');
  assert.equal(nightDateLabel({}), '');
});

test('announced: weeks before, counted in words', () => {
  const s = nightSentence(january, at('2026-12-29T10:00:00Z'));
  assert.equal(s.phase, 'announced');
  assert.equal(s.sentence, 'Sixteen days until the January Social.');
  // Next year, so the year is in the line underneath.
  assert.equal(s.sub, 'Thursday 14 January 2027 at The Lodge, Spinningfields, from seven.');

  assert.equal(nightSentence(january, at('2026-12-24T10:00:00Z')).sentence, 'Twenty-one days until the January Social.');
  assert.equal(nightSentence(january, at('2026-12-23T10:00:00Z')).sentence, '22 days until the January Social.');
  assert.equal(
    nightSentence(january, at('2027-01-07T08:00:00Z'), { firstName: 'Alfie' }).sentence,
    'Seven days until the January Social, Alfie.'
  );
  const sameYear = nightSentence(january, at('2027-01-01T10:00:00Z'));
  assert.equal(sameYear.sub, 'Thursday 14 January at The Lodge, Spinningfields, from seven.');
});

test('announced more than a month ahead: the date, not a countdown', () => {
  assert.equal(FAR_AHEAD_DAYS, 30);
  // 31 days before (14 December 2026): next year, so with the year.
  const far = nightSentence(january, at('2026-12-14T10:00:00Z'), { firstName: 'Alfie' });
  assert.equal(far.phase, 'announced');
  assert.equal(far.sentence, 'Next: the January Social, Thursday 14 January 2027.');
  assert.equal(far.sub, 'At The Lodge, Spinningfields, from seven.');
  // Same year, months ahead.
  const summer = { title: 'Summer Garden Party', location: null, startTime: '2027-07-22T18:30:00Z' };
  const s = nightSentence(summer, at('2027-04-01T10:00:00Z'));
  assert.equal(s.sentence, 'Next: the Summer Garden Party, Thursday 22 July.');
  assert.equal(s.sub, 'From half past seven.');
  // 30 days is still a countdown.
  assert.equal(nightSentence(january, at('2026-12-15T10:00:00Z')).sentence, '30 days until the January Social.');
});

test('day labels: weekday with no comma, the year only when it isn’t this year', () => {
  const now = at('2027-01-01T10:00:00Z');
  assert.equal(dayLabel('2027-01-14T19:00:00Z', { now }), 'Thursday 14 January');
  assert.equal(dayLabel('2030-01-01T19:00:00Z', { now }), 'Tuesday 1 January 2030');
  assert.equal(dayLabel('2027-01-14T19:30:00Z', { now, time: true }), 'Thursday 14 January, 7.30pm');
  assert.equal(dayLabel('2027-07-08T18:00:00Z', { now, time: true }), 'Thursday 8 July, 7pm');
  assert.equal(dayLabel(null), '');
});

test('this week: within six days, not yet tonight', () => {
  const s = nightSentence(january, at('2027-01-11T10:00:00Z'));
  assert.equal(s.phase, 'thisWeek');
  assert.equal(s.sentence, 'This Thursday: the January Social.');
  assert.equal(s.sub, 'Doors at seven at The Lodge.');
  assert.equal(nightSentence(january, at('2027-01-13T22:00:00Z')).sentence, 'Tomorrow: the January Social.');
  // The morning of the night.
  const morning = nightSentence(january, at('2027-01-14T11:59:00Z'));
  assert.equal(morning.phase, 'thisWeek');
  assert.equal(morning.sentence, 'Tonight: the January Social.');
});

test('tonight: from midday until six the next morning', () => {
  assert.equal(nightPhase(january, at('2027-01-14T12:00:00Z')), 'tonight');
  assert.equal(nightPhase(january, at('2027-01-14T23:59:00Z')), 'tonight');
  assert.equal(nightPhase(january, at('2027-01-15T05:59:00Z')), 'tonight');
  assert.equal(nightPhase(january, at('2027-01-15T06:00:00Z')), 'after');
  const s = nightSentence(january, at('2027-01-14T17:00:00Z'));
  assert.equal(s.sentence, 'Tonight at The Lodge, from seven.');
  assert.equal(s.sub, 'Doors at seven, The Lodge, Spinningfields.');
  const noVenue = nightSentence({ ...january, location: null }, at('2027-01-14T17:00:00Z'));
  assert.equal(noVenue.sentence, 'The January Social is tonight, from seven.');
  const half = nightSentence({ ...january, title: 'Burns Night', location: 'Albert’s Schloss, Peter Street', startTime: '2027-01-22T19:30:00Z' }, at('2027-01-22T15:00:00Z'));
  assert.equal(half.sentence, 'Tonight at Albert’s Schloss, from half past seven.');
});

test('after: the morning after until three days later', () => {
  const s = nightSentence(january, at('2027-01-15T09:00:00Z'));
  assert.equal(s.phase, 'after');
  assert.equal(s.sentence, 'Last night: the January Social.');
  assert.equal(
    nightSentence(january, at('2027-01-15T09:00:00Z'), { photoCount: 112 }).sentence,
    'Last night: 112 photos from the January Social.'
  );
  assert.equal(nightSentence(january, at('2027-01-15T09:00:00Z'), { photoCount: 1 }).sentence, 'Last night: 1 photo from the January Social.');
  assert.equal(nightSentence(january, at('2027-01-15T09:00:00Z'), { photoCount: 0 }).sentence, 'Last night: the January Social.');
  assert.equal(nightSentence(january, at('2027-01-17T12:00:00Z')).sentence, 'On Thursday: the January Social.');
  assert.equal(nightPhase(january, at('2027-01-18T05:59:00Z')), 'after');
  assert.equal(nightPhase(january, at('2027-01-18T06:00:00Z')), null);
  assert.equal(nightSentence(january, at('2027-01-20T12:00:00Z')), null);
});

test('spring forward: the phase follows London clocks (BST from 28 March 2027)', () => {
  // Thursday 1 April 2027, 7.30pm BST = 18:30 UTC.
  const april = { title: 'April Social', location: 'The Lodge', startTime: '2027-04-01T18:30:00Z' };
  assert.equal(nightDateLabel(april), 'Thursday 1 April, from 7.30pm');
  // Saturday 27 March, still GMT: five days before.
  assert.equal(nightSentence(april, at('2027-03-27T12:00:00Z')).sentence, 'This Thursday: the April Social.');
  assert.equal(daysUntil(april, at('2027-03-27T23:30:00Z')), 5);
  // Midday BST is 11:00 UTC.
  assert.equal(nightPhase(april, at('2027-04-01T10:59:00Z')), 'thisWeek');
  assert.equal(nightPhase(april, at('2027-04-01T11:00:00Z')), 'tonight');
  // Six the next morning BST is 05:00 UTC.
  assert.equal(nightPhase(april, at('2027-04-02T04:59:00Z')), 'tonight');
  assert.equal(nightPhase(april, at('2027-04-02T05:00:00Z')), 'after');
  assert.equal(nightSentence(april, at('2027-04-01T17:00:00Z')).sentence, 'Tonight at The Lodge, from half past seven.');
});

test('fall back: the clocks go back during the night after (31 October 2027)', () => {
  // Saturday 30 October 2027, 8pm BST = 19:00 UTC. Clocks go back at 2am BST.
  const halloween = { title: 'Halloween Party', location: 'The Lodge', startTime: '2027-10-30T19:00:00Z' };
  assert.equal(nightSentence(halloween, at('2027-10-30T12:00:00Z')).sentence, 'Tonight at The Lodge, from eight.');
  // 05:30 UTC on the 31st is 5.30am GMT: still tonight.
  assert.equal(nightPhase(halloween, at('2027-10-31T05:30:00Z')), 'tonight');
  // 06:00 UTC is 6am GMT.
  assert.equal(nightPhase(halloween, at('2027-10-31T06:00:00Z')), 'after');
  assert.equal(nightSentence(halloween, at('2027-10-31T09:00:00Z')).sentence, 'Last night: the Halloween Party.');
});

test('year boundary: New Year’s Eve into New Year’s Day', () => {
  const nye = { title: "New Year's Eve", location: 'Cloud 23, Beetham Tower', startTime: '2026-12-31T20:00:00Z' };
  assert.equal(nightSentence(nye, at('2026-12-31T13:00:00Z')).sentence, 'Tonight at Cloud 23, from eight.');
  assert.equal(nightPhase(nye, at('2027-01-01T03:00:00Z')), 'tonight');
  assert.equal(nightSentence(nye, at('2027-01-01T10:00:00Z')).sentence, "Last night: New Year's Eve.");
  assert.equal(nightSentence(nye, at('2026-12-25T10:00:00Z')).sentence, "This Thursday: New Year's Eve.");
  assert.equal(nightSentence(nye, at('2026-12-01T10:00:00Z')).sentence, "30 days until New Year's Eve.");
  // Counting across the year: 20 December 2026 to 14 January 2027.
  assert.equal(daysUntil(january, at('2026-12-20T10:00:00Z')), 25);
});

test('no start time, no phase', () => {
  assert.equal(nightPhase({ title: 'Mystery' }, new Date()), null);
  assert.equal(nightPhase(null, new Date()), null);
  assert.equal(nightSentence({ title: 'Mystery', startTime: 'not a date' }, new Date()), null);
});

test('currentNight: which night a page leads with', () => {
  const december = { id: 'dec', title: 'December Social', startTime: '2026-12-10T19:00:00Z', createdAt: '2026-10-01T10:00:00Z' };
  const jan = { ...january, id: 'jan' };

  // Morning after December: December, since January was announced before it.
  assert.equal(currentNight([jan, december], at('2026-12-11T09:00:00Z')).event.id, 'dec');
  assert.equal(currentNight([jan, december], at('2026-12-11T09:00:00Z')).phase, 'after');
  // Once the after phase ends, January.
  assert.equal(currentNight([jan, december], at('2026-12-14T09:00:00Z')).event.id, 'jan');
  // January announced after December: it takes over straight away.
  const announcedLater = { ...jan, createdAt: '2026-12-11T08:00:00Z' };
  assert.equal(currentNight([announcedLater, december], at('2026-12-11T09:00:00Z')).event.id, 'jan');
  // A night on tonight beats everything.
  const tonight = { id: 'pop', title: 'Pop-up drinks', startTime: '2026-12-12T19:00:00Z' };
  assert.equal(currentNight([jan, december, tonight], at('2026-12-12T15:00:00Z')).event.id, 'pop');
  assert.equal(currentNight([], new Date()), null);
  assert.equal(currentNight([december], at('2027-02-01T10:00:00Z')), null);
});

test('currentNight never leads with a test night', () => {
  const now = new Date('2026-12-01T12:00:00Z');
  const test = { id: 't', startTime: '2026-12-03T19:00:00Z', isTest: true, createdAt: '2026-11-01T00:00:00Z' };
  const real = { id: 'r', startTime: '2026-12-10T19:00:00Z', createdAt: '2026-11-01T00:00:00Z' };
  assert.equal(currentNight([test, real], now)?.event.id, 'r');
  assert.equal(currentNight([test], now), null);
});

test('a night’s cover: its name, one-liner, then when and where for the moment', () => {
  const night = { ...january, subtitle: ' Back to Business ' };
  const details = (now, options, event = night) => nightHeadline(event, at(now), options).details;
  const far = nightHeadline(night, at('2026-12-14T10:00:00Z'));
  assert.equal(far.phase, 'announced');
  assert.equal(far.title, 'January Social');
  assert.equal(far.tagline, 'Back to Business');
  assert.equal(far.details, 'Thursday 14 January 2027, from 7pm, at The Lodge, Spinningfields.');
  assert.equal(details('2026-12-29T10:00:00Z'), 'Sixteen days to go: Thursday 14 January 2027, from 7pm, at The Lodge, Spinningfields.');
  assert.equal(details('2027-01-11T10:00:00Z'), 'This Thursday, from 7pm, at The Lodge, Spinningfields.');
  assert.equal(details('2027-01-13T10:00:00Z'), 'Tomorrow, from 7pm, at The Lodge, Spinningfields.');
  assert.equal(details('2027-01-14T09:00:00Z'), 'Tonight, from 7pm, at The Lodge, Spinningfields.');
  assert.equal(details('2027-01-14T18:30:00Z'), 'Tonight, from 7pm, at The Lodge, Spinningfields.');
  assert.equal(details('2027-01-15T09:00:00Z', { photoCount: 112 }), 'Last night at The Lodge, with 112 photos so far.');
  assert.equal(details('2027-01-15T09:00:00Z', { photoCount: 1 }), 'Last night at The Lodge, with 1 photo so far.');
  assert.equal(details('2027-01-17T09:00:00Z', { photoCount: 0 }), 'On Thursday at The Lodge.');
  // No one-liner or venue: those parts are left out.
  const bare = { ...january, subtitle: '', location: null };
  assert.equal(nightHeadline(bare, at('2027-01-11T10:00:00Z')).tagline, null);
  assert.equal(details('2027-01-11T10:00:00Z', {}, bare), 'This Thursday, from 7pm.');
  assert.equal(details('2027-01-15T09:00:00Z', {}, bare), 'Last night.');
  assert.equal(nightHeadline(night, at('2027-01-20T12:00:00Z')), null);
});
