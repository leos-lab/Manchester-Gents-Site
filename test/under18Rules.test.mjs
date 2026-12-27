// What an admin is told about someone who's said they're under 18, and which
// places are held for them (npm run test:unit). lib/under18.js, no database.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isPlaceHeld, paymentStopped, under18Box } from '../lib/under18.js';

const SAID = new Date('2026-12-26T16:12:00Z');
const night = (startTime, more) => ({ startTime: new Date(startTime), endTime: null, ...more });
const place = (event, more) => ({ status: 'CONFIRMED', checkedInAt: null, event, ...more });
const box = (more) => under18Box({ firstName: 'Alfie', under18At: SAID, placesHeld: true, paymentStopped: true, ...more });

test('the words, as agreed', () => {
  assert.deepEqual(box(), {
    at: '2026-12-26T16:12:00.000Z',
    title: 'Alfie told us they’re under 18',
    lead: 'On Saturday 26 December at 4.12pm. Nothing has been deleted. While you check:',
    points: [
      'They’re signed out, and can’t sign in.',
      'They’re hidden from other members.',
      'Their places at nights are held, and they’re off the door list.',
      'Club emails have stopped, and their support payment won’t renew.'
    ],
    mistake: 'If it was a mistake, you can unblock them.',
    remove: 'If they are under 18, or you can’t tell by 25 January, remove them.',
    unblock: {
      label: 'Unblock Alfie',
      title: 'Unblock Alfie?',
      body: 'Only if you’re sure Alfie is 18 or over. Alfie can sign in again, and is asked again when they do. Their profile comes back, and so do their places at any night that isn’t full.'
    }
  });
});

test('it only claims what’s so: no places to hold, no support payment', () => {
  const [, , third, fourth] = box().points;
  assert.deepEqual(box({ placesHeld: false }).points.filter((p) => p === third), []);
  assert.ok(box({ placesHeld: false }).points.includes(fourth));
  assert.deepEqual(box({ paymentStopped: false }).points.at(-1), 'Club emails have stopped.');
});

test('the time and the date are UK ones, 30 days on, whatever the season', () => {
  const at = (iso) => box({ under18At: new Date(iso) });
  assert.match(at('2027-06-30T23:30:00Z').lead, /^On Thursday 1 July at 12\.30am\./);
  assert.match(at('2027-06-30T23:30:00Z').remove, /by 31 July,/);
  // Over the change to winter time, when 30 days is an hour more than 30 x 24.
  assert.match(at('2026-10-01T23:30:00Z').remove, /by 1 November,/);
  assert.match(at('2027-02-10T12:00:00Z').remove, /by 12 March,/);
});

test('a place is held at any night that wasn’t over when they said it', () => {
  const held = (startTime, more, event) => isPlaceHeld(place(night(startTime, event), more), SAID);
  assert.equal(held('2027-01-16T19:00:00Z'), true);
  assert.equal(held('2026-12-26T19:00:00Z'), true, 'tonight');
  assert.equal(held('2026-12-26T14:00:00Z'), true, 'it had begun, and they hadn’t come');
  assert.equal(held('2026-12-25T19:00:00Z'), false, 'last night');
  assert.equal(held('2026-12-25T19:00:00Z', {}, { endTime: new Date('2026-12-27T12:00:00Z') }), true, 'a weekend away that isn’t over');
  assert.equal(held('2026-10-10T18:00:00Z'), false);
  assert.equal(held('2026-10-10T18:00:00Z', { checkedInAt: new Date('2026-10-10T18:30:00Z') }), false);
  assert.equal(held('2026-12-26T14:00:00Z', { checkedInAt: new Date('2026-12-26T14:30:00Z') }), false, 'they came');
  for (const status of ['WAITLISTED', 'CANCELLED']) assert.equal(held('2027-01-16T19:00:00Z', { status }), false, status);
  assert.equal(isPlaceHeld(place(night('2027-01-16T19:00:00Z')), null), false, 'not blocked');
});

test('a support payment has stopped if it’s ending, or ended since they said it', () => {
  const later = new Date('2027-01-10T00:00:00Z');
  const before = new Date('2026-05-10T00:00:00Z');
  const row = (more) => ({ status: 'active', endsAt: null, paidUntil: later, ...more });
  assert.equal(paymentStopped(null, SAID), false, 'never had one');
  assert.equal(paymentStopped(row({ status: null, paidUntil: null }), SAID), false, 'opened the page, never paid');
  assert.equal(paymentStopped(row(), SAID), false, 'still renews');
  assert.equal(paymentStopped(row({ endsAt: later }), SAID), true);
  assert.equal(paymentStopped(row({ status: 'canceled', endsAt: later }), SAID), true);
  assert.equal(paymentStopped(row({ status: 'canceled', paidUntil: before, endsAt: before }), SAID), false, 'over long before');
});
