// src/lib/nights.js and src/lib/eveningsTally.js: which night leads, the
// cover's buttons and aside, strips, "Last time here", gents you've met.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  coverActions,
  coverAside,
  directionsUrl,
  lastTimeHere,
  mergeNights,
  nightsOverview,
  nightWhere,
  placesLine,
  rsvpStatus,
  stripStatus,
  whoYoullSee
} from '../src/lib/nights.js';
import { nightsBeenTo, nightsCount, tallyGentsMet } from '../src/lib/eveningsTally.js';
import { BOKEH, bokehBackground, bokehVariant } from '../src/lib/bokeh.js';

const at = (iso) => new Date(iso);
// Thursday 14 January 2027, 7pm GMT.
const january = { id: 'jan', title: 'January Social', location: 'The Lodge, Spinningfields', startTime: '2027-01-14T19:00:00Z', attendeeCount: 34, spotsLeft: 6 };
const burns = { id: 'burns', title: 'Burns Night', location: 'Albert’s Schloss', startTime: '2027-01-29T19:30:00Z', spotsLeft: 12 };
const december = { id: 'dec', title: 'December Social', location: 'The Lodge, Manchester', startTime: '2026-12-10T19:00:00Z' };

test('upcoming and past lists merge without repeats', () => {
  assert.deepEqual(mergeNights([january, burns], [january, december]).map((e) => e.id), ['jan', 'burns', 'dec']);
});

test('the overview leads with tonight, then lists later and past nights', () => {
  const o = nightsOverview([burns], [january, december], at('2027-01-14T20:00:00Z'));
  assert.equal(o.lead.event.id, 'jan');
  assert.equal(o.lead.phase, 'tonight');
  assert.deepEqual(o.later.map((e) => e.id), ['burns']);
  assert.deepEqual(o.past.map((e) => e.id), ['dec']);
});

test('the RSVP status from a list (string) or a detail ({ status })', () => {
  assert.equal(rsvpStatus({ myRsvp: 'CONFIRMED' }), 'CONFIRMED');
  assert.equal(rsvpStatus({ myRsvp: { status: 'WAITLISTED' } }), 'WAITLISTED');
  assert.equal(rsvpStatus({ myRsvp: { status: 'CANCELLED' } }), null);
  assert.equal(rsvpStatus(null), null);
});

test('cover buttons follow the moment', () => {
  const keys = (event, now, opts) => coverActions(event, { now: at(now), ...opts }).map((a) => a.label);
  assert.deepEqual(keys(january, '2026-12-29T10:00:00Z', {}), ['Count me in']);
  assert.deepEqual(keys(january, '2026-12-29T10:00:00Z', { status: 'CONFIRMED', canChat: true }), ['Open the event chat', 'Add to calendar']);
  assert.deepEqual(keys(january, '2027-01-14T15:00:00Z', { status: 'CONFIRMED', canChat: true }), ['Open the event chat', 'Directions']);
  assert.deepEqual(keys(january, '2027-01-14T20:00:00Z', { status: 'CONFIRMED', canChat: true }), ['Open the chat', 'Directions']);
  assert.deepEqual(keys(january, '2027-01-15T09:00:00Z', { status: 'CONFIRMED' }), ['See the photos']);
  assert.deepEqual(keys({ ...january, spotsLeft: 0 }, '2026-12-29T10:00:00Z', {}), []);
  assert.deepEqual(keys({ ...january, signupDeadline: '2026-12-01T00:00:00Z' }, '2026-12-29T10:00:00Z', {}), []);
});

test('the cover aside says where things stand', () => {
  assert.deepEqual(coverAside(january, { now: at('2026-12-29T10:00:00Z'), status: null }), { title: '34 going', text: '6 places left' });
  assert.deepEqual(coverAside(january, { now: at('2026-12-29T10:00:00Z'), status: 'CONFIRMED' }), { title: 'You’re going', text: '34 going' });
  assert.deepEqual(coverAside(january, { now: at('2027-01-15T09:00:00Z'), photos: 112 }), { title: '34 came', text: '112 photos' });
});

test('places, strips and where', () => {
  assert.equal(placesLine({ spotsLeft: 1 }), '1 place left');
  assert.equal(placesLine({ spotsLeft: 0 }), 'No places left');
  assert.equal(placesLine({ spotsLeft: null }), null);
  assert.deepEqual(stripStatus({ ...burns, myRsvp: 'CONFIRMED' }), { title: 'You’re going', highlight: true });
  assert.deepEqual(stripStatus({ title: 'March Social', startTime: '2027-03-18T19:00:00Z' }), { title: 'Save the date', text: 'Venue to be announced' });
  assert.equal(nightWhere(burns, at('2027-01-01T10:00:00Z')), 'Friday 29 January at Albert’s Schloss');
  assert.equal(nightWhere(burns, at('2026-12-01T10:00:00Z')), 'Friday 29 January 2027 at Albert’s Schloss');
  assert.equal(whoYoullSee(january, at('2027-01-11T10:00:00Z')), 'Who you’ll see on Thursday');
  assert.equal(whoYoullSee(january, at('2027-01-13T10:00:00Z')), 'Who you’ll see tomorrow');
});

test('last time here matches the venue loosely and picks the latest earlier night', () => {
  const older = { id: 'old', title: 'October Social', location: 'The Lodge', startTime: '2026-10-15T19:00:00Z' };
  assert.equal(lastTimeHere(january, [older, december, burns]).id, 'dec');
  assert.equal(lastTimeHere(burns, [older, december]), null);
});

test('directions open the phone’s maps app', () => {
  assert.equal(directionsUrl('The Lodge, Spinningfields', 'ios'), 'https://maps.apple.com/?q=The%20Lodge%2C%20Spinningfields');
  assert.match(directionsUrl('The Lodge', 'android'), /^https:\/\/www\.google\.com\/maps\/search\//);
  assert.equal(directionsUrl(null), null);
});

test('gents you’ve met: counted across your nights, most first', () => {
  const nights = nightsBeenTo([
    { id: 'a', startTime: '2026-10-01T19:00:00Z', myRsvp: 'CONFIRMED' },
    { id: 'b', startTime: '2026-12-01T19:00:00Z', myRsvp: 'CONFIRMED' },
    { id: 'c', startTime: '2026-11-01T19:00:00Z', myRsvp: null }
  ]);
  assert.deepEqual(nights.map((n) => n.id), ['b', 'a']);
  const details = new Map([
    ['a', { attendees: [{ id: 'me', name: 'Alfie' }, { id: 'bertie', name: 'Bertie' }, { id: 'sam', name: 'Sam' }] }],
    ['b', { attendees: [{ id: 'me', name: 'Alfie' }, { id: 'bertie', name: 'Bertie' }] }]
  ]);
  const met = tallyGentsMet(nights, details, 'me');
  assert.deepEqual(met.map((g) => [g.member.id, g.nights]), [['bertie', 2], ['sam', 1]]);
  assert.deepEqual(met[0].eventIds, ['b', 'a']);
  assert.equal(nightsCount(1), '1 night');
  assert.equal(nightsCount(4), '4 nights');
});

test('the night-time placeholder: eight variants, stable per night', () => {
  assert.equal(BOKEH.length, 8);
  assert.equal(bokehVariant('jan'), bokehVariant('jan'));
  const bg = bokehBackground('jan', 0.5);
  assert.match(bg, /^radial-gradient\(\d+(\.\d)?px \d+(\.\d)?px at \d+% \d+%, rgba\(/);
  assert.match(bg, /radial-gradient\(80% 70% at \d+% \d+%,#[0-9a-f]{6} 0%/);
});
