// The door list's pure logic (src/lib/door.js): who's going, the count,
// search and filters, optimistic ticks with rollback, and "on the night".
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  applyArrival,
  doorCount,
  doorCountLabel,
  doorEvent,
  doorGuests,
  filterDoor,
  addableMembers,
  isDoorTime,
  keepNewerTicks,
  listStatuses,
  markPending,
  settlePending,
  withPending
} from '../src/lib/door.js';

const attendee = (id, name, status = 'CONFIRMED', checkedInAt = null, extra = {}) => ({
  status,
  checkedInAt,
  specialRequests: null,
  member: { id, name, instagramHandle: name.toLowerCase().replace(/\s+/g, '_'), ...extra }
});

const attendees = [
  attendee('c', 'Claude Rains', 'CONFIRMED', '2027-01-08T20:10:00Z'),
  attendee('a', 'alfie Moon'),
  attendee('w', 'Walter Waitlist', 'WAITLISTED'),
  attendee('b', 'Bertie Wooster'),
  attendee('x', 'Xavier Cancelled', 'CANCELLED')
];

test('door guests are the going members, in name order, with their check-in time', () => {
  const guests = doorGuests(attendees);
  assert.deepEqual(
    guests.map((g) => g.id),
    ['a', 'b', 'c']
  );
  assert.equal(guests[2].checkedInAt, '2027-01-08T20:10:00Z');
  assert.equal(guests[0].checkedInAt, null);
});

test('count and label: "1 of 3 here"', () => {
  const count = doorCount(doorGuests(attendees));
  assert.deepEqual(count, { here: 1, total: 3 });
  assert.equal(doorCountLabel(count), '1 of 3 here');
  assert.equal(doorCountLabel(doorCount([])), 'Nobody to tick off yet');
});

test('search by name or @handle, and the here / to come filters', () => {
  const guests = doorGuests(attendees);
  assert.deepEqual(
    filterDoor(guests, 'bert').map((g) => g.id),
    ['b']
  );
  assert.deepEqual(
    filterDoor(guests, '@claude_').map((g) => g.id),
    ['c']
  );
  assert.deepEqual(
    filterDoor(guests, '', 'here').map((g) => g.id),
    ['c']
  );
  assert.deepEqual(
    filterDoor(guests, '', 'waiting').map((g) => g.id),
    ['a', 'b']
  );
  assert.deepEqual(filterDoor(guests, 'nobody'), []);
});

test('a tick shows at once, and goes back if the call fails', () => {
  const guests = doorGuests(attendees);
  let pending = markPending({}, 'b', '2027-01-08T20:30:00Z', 1);
  const shown = withPending(guests, pending);
  assert.equal(shown.find((g) => g.id === 'b').checkedInAt, '2027-01-08T20:30:00Z');
  assert.deepEqual(doorCount(shown), { here: 2, total: 3 });
  // The server said no: dropping the pending tick restores the loaded value.
  pending = settlePending(pending, 'b', 1);
  assert.deepEqual(pending, {});
  assert.equal(withPending(guests, pending).find((g) => g.id === 'b').checkedInAt, null);
});

test('an undo shows at once; success stores the server time', () => {
  let guests = doorGuests(attendees);
  let pending = markPending({}, 'c', null, 2);
  assert.equal(withPending(guests, pending).find((g) => g.id === 'c').checkedInAt, null);
  guests = applyArrival(guests, 'c', null);
  pending = settlePending(pending, 'c', 2);
  assert.equal(withPending(guests, pending).find((g) => g.id === 'c').checkedInAt, null);
  assert.deepEqual(doorCount(withPending(guests, pending)), { here: 0, total: 3 });
});

test('a finished older call leaves a newer pending tick in place', () => {
  const pending = markPending(markPending({}, 'a', 'T1', 1), 'a', null, 2);
  assert.deepEqual(settlePending(pending, 'a', 1), pending);
  assert.deepEqual(settlePending(pending, 'a', 2), {});
});

test('a reload under a pending tick keeps showing the tick', () => {
  const pending = markPending({}, 'a', 'T', 3);
  const reloaded = doorGuests(attendees); // server hasn't seen it yet
  assert.equal(withPending(reloaded, pending).find((g) => g.id === 'a').checkedInAt, 'T');
});

test('a reload that started before a tick finished keeps that tick', () => {
  // Step 1: the reload starts. Step 2: Alfie's tick finishes (server: here).
  const current = applyArrival(doorGuests(attendees), 'a', '2027-01-08T20:30:00Z');
  const stale = doorGuests(attendees); // read before the tick landed
  const merged = keepNewerTicks(stale, current, { a: 2 }, 1);
  assert.equal(merged.find((g) => g.id === 'a').checkedInAt, '2027-01-08T20:30:00Z');
  // Everyone else comes from the reload.
  assert.equal(merged.find((g) => g.id === 'c').checkedInAt, '2027-01-08T20:10:00Z');
});

test('a reload that started after the tick finished wins, and adds new guests', () => {
  const current = applyArrival(doorGuests(attendees), 'a', '2027-01-08T20:30:00Z');
  const fresh = doorGuests([...attendees, attendee('d', 'Dan Door')]); // another admin undid Alfie
  const merged = keepNewerTicks(fresh, current, { a: 2 }, 3);
  assert.equal(merged.find((g) => g.id === 'a').checkedInAt, null);
  assert.ok(merged.some((g) => g.id === 'd'));
  assert.equal(keepNewerTicks(fresh, null, { a: 9 }, 0), fresh); // the first load
});

test('adding gents: only those going are left out of the search', () => {
  const statuses = listStatuses(attendees);
  assert.equal(statuses.get('w'), 'WAITLISTED');
  const members = ['a', 'c', 'w', 'x', 'new'].map((id) => ({ id }));
  assert.deepEqual(
    addableMembers(members, statuses).map((m) => m.id),
    ['w', 'x', 'new']
  );
});

test('on the night: from 6 hours before the start to 10 hours after', () => {
  const start = Date.parse('2027-01-08T19:00:00Z');
  const h = 3600 * 1000;
  assert.equal(isDoorTime('2027-01-08T19:00:00Z', start - 7 * h), false);
  assert.equal(isDoorTime('2027-01-08T19:00:00Z', start - 5 * h), true);
  assert.equal(isDoorTime('2027-01-08T19:00:00Z', start + 9 * h), true);
  assert.equal(isDoorTime('2027-01-08T19:00:00Z', start + 11 * h), false);
  assert.equal(isDoorTime('not a date', start), false);
});

test('the admin home offers the nearest published night whose door list is open', () => {
  const now = Date.parse('2027-01-08T21:00:00Z');
  const events = [
    { id: 'next-week', startTime: '2027-01-15T19:00:00Z', published: true },
    { id: 'tonight', startTime: '2027-01-08T19:00:00Z', published: true },
    { id: 'draft', startTime: '2027-01-08T20:30:00Z', published: false }
  ];
  assert.equal(doorEvent(events, now).id, 'tonight');
  assert.equal(doorEvent([events[0]], now).id, 'next-week');
  assert.equal(doorEvent([events[0]], now - 2 * 86_400_000), null); // nine days ahead
  assert.equal(doorEvent([events[2]], now), null);
  assert.equal(doorEvent(undefined, now), null);
});

test('someone whose place is held isn’t on the door list, and a blocked member can’t be added', () => {
  const list = [...attendees, attendee('h', 'Harry Held', 'HELD')];
  assert.ok(!doorGuests(list).some((g) => g.id === 'h'));
  assert.deepEqual(
    addableMembers([{ id: 'h', blocked: true }, { id: 'z', blocked: true }, { id: 'y', blocked: false }, { id: 'q' }], listStatuses(list)).map((m) => m.id),
    ['y', 'q']
  );
});
