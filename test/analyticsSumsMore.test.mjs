// The numbers for app updates, nights and reach (lib/analytics/sums).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { load } from './helpers/site.mjs';

const { updateSums } = await load('lib/analytics/sums/updates.js');
const { nightSums, reachSums } = await load('lib/analytics/sums/nights.js');

const MIN = 60 * 1000;
const DAY = 24 * 60 * MIN;
const NOW = new Date('2027-03-31T12:00:00Z');
const ago = (days) => new Date(NOW - days * DAY);
const after = (date, minutes) => new Date(date.getTime() + minutes * MIN);

// ---- app updates ----

const update = (id, platform, publishedAt, message = id, runtimeVersion = `${platform}-1`) => ({ id, platform, runtimeVersion, publishedAt, message });
const install = (id, platform, rest = {}) => ({
  id, platform, runtimeVersion: `${platform}-1`, updateId: null, builtIn: false, onLatest: Boolean(rest.updateId) && !rest.builtIn,
  failedUpdateIds: [], firstSeenAt: ago(5), lastSeenAt: ago(1), ...rest
});
const sums = ({ installs = [], reached = [], updates = [] }) => updateSums({ installs, reached, updates, now: NOW });

test('no rows: nothing to say', () => {
  assert.deepEqual(sums({}), { latestPercent: null, latest: { on: 0, of: 0 }, needsStore: { ios: 0, android: 0 }, list: [] });
});

test('an install has an update if it reached that one or a later one', () => {
  const updates = [update('u1', 'ios', ago(30)), update('u2', 'ios', ago(20)), update('u3', 'ios', ago(10))];
  const installs = [
    install('on-newest', 'ios', { updateId: 'u3' }), // no history row: the current one counts
    install('on-middle', 'ios', { updateId: 'u2' }),
    install('was-on-middle', 'ios', { builtIn: true, updateId: 'embedded' }),
    install('built-in', 'ios', { builtIn: true })
  ];
  const { list, latestPercent, latest } = sums({ installs, updates, reached: [{ installId: 'was-on-middle', updateId: 'u2' }] });
  assert.deepEqual(list.map((line) => [line.message, line.ios]), [
    ['u3', { on: 1, of: 4, percent: 25 }],
    ['u2', { on: 3, of: 4, percent: 75 }],
    ['u1', { on: 3, of: 4, percent: 75 }]
  ]);
  assert.deepEqual([latestPercent, latest], [25, { on: 1, of: 4 }]);
});

test('only the same platform and runtime version, seen in the last 30 days', () => {
  const updates = [update('old', 'ios', ago(20), 'old', 'ios-0'), update('u1', 'ios', ago(10))];
  const installs = [
    install('yes', 'ios', { updateId: 'u1' }),
    install('thirty', 'ios', { lastSeenAt: ago(30) }),
    install('gone', 'ios', { updateId: 'u1', lastSeenAt: ago(31) }),
    install('droid', 'android', { updateId: 'u1' })
  ];
  const { list } = sums({ installs, updates });
  assert.deepEqual(list[0], { message: 'u1', publishedAt: ago(10).toISOString(), ios: { on: 1, of: 2, percent: 50 }, android: null, failed: 0 });
  assert.deepEqual(list[1].ios, { on: 0, of: 0, percent: null });
});

test('the headline adds up each platform’s own latest', () => {
  const updates = [update('i1', 'ios', ago(10), 'Fix'), update('a1', 'android', ago(10), 'Fix')];
  const installs = [
    install('1', 'ios', { updateId: 'i1' }),
    install('2', 'ios', { updateId: 'i1' }),
    install('3', 'android', { updateId: 'a1' }),
    install('4', 'android'),
    install('5', 'ios', { runtimeVersion: 'ios-9' }) // nothing published for it
  ];
  const { latestPercent, latest } = sums({ installs, updates });
  assert.deepEqual([latestPercent, latest], [75, { on: 3, of: 4 }]);
});

test('after a roll-back to the built-in version, a phone told so is on the latest', () => {
  const updates = [update('u1', 'ios', ago(10))];
  const installs = [
    install('rolled-back', 'ios', { builtIn: true, onLatest: true }),
    // Said before u1 was published, and not heard from since.
    install('stale', 'ios', { builtIn: true, onLatest: true, lastSeenAt: ago(11) })
  ];
  assert.deepEqual(sums({ installs, updates }).latest, { on: 1, of: 2 });
});

test('a phone still on a withdrawn update isn’t on the latest', () => {
  const updates = [update('u2', 'ios', ago(10))];
  const installs = [
    install('rolled-back', 'ios', { builtIn: true, onLatest: true }),
    install('still-on-u2', 'ios', { updateId: 'u2', onLatest: false }),
    install('never-took-it', 'ios', { builtIn: true })
  ];
  const { latest, list } = sums({ installs, updates, reached: [{ installId: 'rolled-back', updateId: 'u2' }] });
  assert.deepEqual(latest, { on: 1, of: 3 });
  assert.deepEqual(list[0].ios, { on: 2, of: 3, percent: 67 }); // the meter still says who had it
});

test('a newer update to one platform, after one to both', () => {
  const updates = [update('i1', 'ios', ago(10), 'Fix'), update('a1', 'android', ago(10), 'Fix'), update('i2', 'ios', ago(5), 'iPhone only')];
  const installs = [
    install('1', 'ios', { updateId: 'i2' }),
    install('2', 'ios', { updateId: 'i1' }),
    install('3', 'android', { updateId: 'a1' })
  ];
  const { list, latest } = sums({ installs, updates });
  assert.deepEqual(list.map((line) => [line.message, line.ios, line.android]), [
    ['iPhone only', { on: 1, of: 2, percent: 50 }, null],
    ['Fix', { on: 2, of: 2, percent: 100 }, { on: 1, of: 1, percent: 100 }]
  ]);
  assert.deepEqual(latest, { on: 2, of: 3 });
});

test('iPhone and Android share a line when published up to an hour apart with the same message', () => {
  const at = ago(10);
  const lines = (minutes) => sums({ updates: [update('i', 'ios', at, 'Fix'), update('a', 'android', after(at, minutes), 'Fix')] }).list;
  for (const minutes of [59, 60]) {
    assert.equal(lines(minutes).length, 1);
    assert.equal(lines(minutes)[0].publishedAt, at.toISOString());
    assert.ok(lines(minutes)[0].ios && lines(minutes)[0].android);
  }
  assert.equal(lines(61).length, 2);
});

test('one of each platform in a line, the nearest in time', () => {
  const at = ago(10);
  const updates = [update('i1', 'ios', at, 'Fix'), update('i2', 'ios', after(at, 40), 'Fix'), update('a1', 'android', after(at, 45), 'Fix')];
  const { list } = sums({ updates, installs: [install('x', 'ios', { updateId: 'i2' })] });
  assert.deepEqual(list.map((line) => [line.publishedAt, Boolean(line.ios), Boolean(line.android)]), [
    [after(at, 40).toISOString(), true, true],
    [at.toISOString(), true, false]
  ]);
});

test('different messages stay apart, and the list is the newest ten', () => {
  const updates = Array.from({ length: 12 }, (_, i) => update(`u${i}`, i % 2 ? 'ios' : 'android', ago(20 - i), `Update ${i}`));
  assert.deepEqual(sums({ updates }).list.map((line) => line.message), [11, 10, 9, 8, 7, 6, 5, 4, 3, 2].map((i) => `Update ${i}`));
});

test('failed counts phones seen lately that list either update', () => {
  const updates = [update('i', 'ios', ago(10), 'Fix'), update('a', 'android', ago(10), 'Fix')];
  const installs = [
    install('1', 'ios', { failedUpdateIds: ['i'] }),
    install('2', 'android', { failedUpdateIds: ['a', 'other'] }),
    install('3', 'ios', { failedUpdateIds: ['i'], lastSeenAt: ago(31) })
  ];
  assert.equal(sums({ installs, updates }).list[0].failed, 2);
});

const stored = (installs, updates, reached = []) => sums({ installs, updates, reached }).needsStore;
// A phone on another runtime, first seen that many days ago.
const on = (id, runtimeVersion, days, rest = {}) => install(id, 'ios', { runtimeVersion, firstSeenAt: ago(days), ...rest });

test('needs the store: on an older runtime than that platform’s newest update', () => {
  const updates = [update('old', 'ios', ago(20), 'old', 'ios-0'), update('new', 'ios', ago(10))];
  const installs = [
    on('current', 'ios-1', 2),
    on('behind', 'ios-0', 2), // its runtime started with `old`
    on('before-any-update', 'ios-early', 30),
    on('gone', 'ios-0', 40, { lastSeenAt: ago(31) }),
    install('no-android-updates', 'android', { runtimeVersion: 'android-0' })
  ];
  assert.deepEqual(stored(installs, updates), { ios: 2, android: 0 });
});

test('a newer store build with no update yet doesn’t need the store', () => {
  const updates = [update('u1', 'ios', ago(10))];
  assert.equal(stored([on('current', 'ios-1', 20), on('newer', 'ios-2', 3)], updates).ios, 0);
  assert.equal(stored([on('current', 'ios-1', 20), on('made-up', 'ios-nonsense', 0)], updates).ios, 0);
});

test('a runtime’s start counts phones not heard from lately', () => {
  const updates = [update('u1', 'ios', ago(10))];
  const installs = [on('behind', 'ios-0', 2), on('long-gone', 'ios-0', 90, { lastSeenAt: ago(60) })];
  assert.equal(stored(installs, updates).ios, 1);
});

test('one fix published to two runtimes: neither needs the store', () => {
  const at = ago(10);
  const installs = [on('a', 'ios-1', 20), on('b', 'ios-2', 15), on('older', 'ios-0', 40)];
  for (const [first, second] of [['ios-1', 'ios-2'], ['ios-2', 'ios-1']]) {
    const updates = [update('x', 'ios', at, 'Fix', first), update('y', 'ios', after(at, 30), 'Fix', second)];
    assert.equal(stored(installs, updates).ios, 1);
  }
  // More than an hour apart, they're two releases.
  const apart = [update('x', 'ios', at, 'Fix', 'ios-1'), update('y', 'ios', after(at, 61), 'Fix', 'ios-2')];
  assert.equal(stored(installs, apart).ios, 2);
});

test('the rows are left as they were', () => {
  const updates = [update('b', 'ios', ago(1)), update('a', 'ios', ago(2))];
  const before = structuredClone(updates);
  sums({ updates });
  assert.deepEqual(updates, before);
});

test('when each runtime version was first seen can come on its own, with only the recent installs', () => {
  const updates = [update('u1', 'ios', ago(10), 'Fix', 'new')];
  const installs = [
    install('old-gone', 'ios', { runtimeVersion: 'old', firstSeenAt: ago(90), lastSeenAt: ago(60) }),
    install('old', 'ios', { runtimeVersion: 'old', firstSeenAt: ago(4) }),
    install('new', 'ios', { runtimeVersion: 'new', updateId: 'u1' })
  ];
  const whole = updateSums({ installs, reached: [], updates, now: NOW });
  assert.equal(whole.needsStore.ios, 1);
  const runtimes = [{ platform: 'ios', runtimeVersion: 'old', firstSeenAt: ago(90) }, { platform: 'ios', runtimeVersion: 'new', firstSeenAt: ago(5) }];
  const recent = installs.slice(1).map(({ firstSeenAt, ...rest }) => rest);
  assert.deepEqual(updateSums({ installs: recent, runtimes, reached: [], updates, now: NOW }), whole);
});

// ---- nights ----

const night = (id, start, rest = {}) => ({ id, slug: `the-${id.toLowerCase()}`, title: id, startTime: new Date(start), endTime: null, published: true, isTest: false, ...rest });
const places = (eventId, users, rest = {}) =>
  users.map((id) => ({ eventId, user: { id, isPlaceholder: id.startsWith('guest') }, status: 'CONFIRMED', checkedInAt: null, ...rest }));
const ticked = (eventId, users) => places(eventId, users, { checkedInAt: NOW });
const nights = (events, signups = [], now = NOW) => nightSums({ events, signups, now });
const gents = (n) => Array.from({ length: n }, (_, i) => `gent${i}`);

test('no nights', () => {
  assert.deepEqual(nights([]), []);
});

test('turned up and no-shows come from the door list', () => {
  const [row] = nights([night('Drinks', '2027-03-01T19:00:00Z')], [...ticked('Drinks', gents(8)), ...places('Drinks', ['late', 'later'])]);
  assert.deepEqual(row, { id: 'Drinks', slug: 'the-drinks', title: 'Drinks', date: '2027-03-01T19:00:00.000Z', places: 10, waiting: 0, turnedUp: 8, noShows: 2, firstTimers: 8, cameBack: null });
});

test('guests without an account take places and are ticked off', () => {
  const guests = ['guest1', 'guest2', 'guest3', 'guest4'];
  const [row] = nights([night('Drinks', '2027-03-01T19:00:00Z')], [
    ...ticked('Drinks', gents(40)),
    ...places('Drinks', ['a', 'b', 'c', 'd', 'e', 'f']),
    ...ticked('Drinks', guests),
    ...places('Drinks', ['guest5'], { status: 'WAITLISTED' })
  ]);
  assert.deepEqual([row.places, row.waiting, row.turnedUp, row.noShows, row.firstTimers], [50, 1, 44, 6, 40]);
});

test('a door list with only guests ticked off was still used', () => {
  const events = [night('Jan', '2027-01-01T19:00:00Z'), night('Feb', '2027-02-01T19:00:00Z')];
  const signups = [...ticked('Jan', ['guest1']), ...places('Jan', ['a']), ...places('Feb', ['a', 'guest1'])];
  assert.deepEqual(nights(events, signups).map((row) => [row.id, row.turnedUp, row.noShows, row.firstTimers, row.cameBack]), [
    ['Feb', null, null, 1, null], // a wasn’t at January
    ['Jan', 1, 1, 0, 0] // and a guest is never counted as back
  ]);
});

test('nobody ticked off: not recorded', () => {
  const [row] = nights([night('Drinks', '2027-03-01T19:00:00Z')], places('Drinks', gents(3)));
  assert.deepEqual([row.places, row.turnedUp, row.noShows, row.firstTimers], [3, null, null, 3]);
});

test('waiting list is counted apart; cancelled places count nowhere', () => {
  const signups = [
    ...places('Drinks', ['a']),
    ...places('Drinks', ['b'], { status: 'WAITLISTED' }),
    // Ticked, then moved off the list.
    ...places('Drinks', ['c'], { status: 'CANCELLED', checkedInAt: NOW })
  ];
  const [row] = nights([night('Drinks', '2027-03-01T19:00:00Z')], signups);
  assert.deepEqual([row.places, row.waiting, row.turnedUp, row.firstTimers], [1, 1, null, 1]);
});

test('test nights and drafts count nowhere', () => {
  const events = [
    night('Test', '2027-01-01T19:00:00Z', { isTest: true }),
    night('Draft', '2027-02-01T19:00:00Z', { published: false }),
    night('Real', '2027-03-01T19:00:00Z')
  ];
  const rows = nights(events, ['Test', 'Draft', 'Real'].flatMap((id) => places(id, ['a'])));
  assert.deepEqual(rows.map((row) => [row.id, row.firstTimers]), [['Real', 1]]);
});

test('a gent is a first-timer once, and came back counts those at a later night', () => {
  const events = [night('Mar', '2027-03-01T19:00:00Z'), night('Jan', '2027-01-01T19:00:00Z'), night('Feb', '2027-02-01T19:00:00Z')];
  const signups = [...places('Jan', ['a', 'b', 'c']), ...places('Feb', ['a', 'd']), ...places('Mar', ['b', 'd'])];
  assert.deepEqual(nights(events, signups).map((row) => [row.id, row.firstTimers, row.cameBack]), [
    ['Mar', 0, null],
    ['Feb', 1, 1], // d; only d is at March
    ['Jan', 3, 2] // a and b
  ]);
});

test('where the door list was used, a no-show wasn’t there', () => {
  const events = [night('Jan', '2027-01-01T19:00:00Z'), night('Feb', '2027-02-01T19:00:00Z'), night('Mar', '2027-03-01T19:00:00Z')];
  const signups = [
    ...ticked('Jan', ['a']),
    ...places('Jan', ['noshow']),
    ...places('Feb', ['a', 'noshow']),
    ...ticked('Mar', ['b']),
    ...places('Mar', ['a'])
  ];
  assert.deepEqual(nights(events, signups).map((row) => [row.id, row.firstTimers, row.cameBack]), [
    ['Mar', 1, null],
    ['Feb', 1, 0],
    ['Jan', 1, 1]
  ]);
});

test('only the next night to come is listed, first, with no results yet', () => {
  const events = [night('June', '2027-06-01T18:00:00Z'), night('April', '2027-04-17T18:00:00Z'), night('March', '2027-03-01T19:00:00Z')];
  const rows = nights(events, [...places('April', ['a', 'b']), ...ticked('April', ['c']), ...places('March', ['a'])]);
  assert.deepEqual(rows.map((row) => row.id), ['April', 'March']);
  assert.deepEqual(rows[0], { id: 'April', slug: 'the-april', title: 'April', date: '2027-04-17T18:00:00.000Z', places: 3, waiting: 0, turnedUp: null, noShows: null, firstTimers: null, cameBack: null });
  assert.equal(rows[1].cameBack, null); // the latest night that has happened
});

test('a night in progress is listed along with the one after it', () => {
  const events = [night('May', '2027-05-01T18:00:00Z'), night('April', '2027-04-17T18:00:00Z'), night('Tonight', '2027-03-31T11:00:00Z')];
  const rows = nights(events, ticked('Tonight', ['a']));
  assert.deepEqual(rows.map((row) => [row.id, row.turnedUp, row.firstTimers]), [['April', null, null], ['Tonight', null, null]]);
});

test('a night is over at 6am the next morning, UK time', () => {
  // 7pm in British Summer Time.
  const events = [night('Drinks', '2027-04-10T18:00:00Z')];
  const signups = ticked('Drinks', ['a']);
  assert.equal(nights(events, signups, new Date('2027-04-11T04:59:00Z'))[0].turnedUp, null);
  assert.equal(nights(events, signups, new Date('2027-04-11T05:00:00Z'))[0].turnedUp, 1);
});

test('a night of several days is over once it has ended', () => {
  const events = [night('Weekend', '2027-03-29T18:00:00Z', { endTime: new Date('2027-04-01T12:00:00Z') })];
  assert.equal(nights(events, ticked('Weekend', ['a']))[0].turnedUp, null);
});

// ---- reach ----

const gent = (pushTokens, webPushSubscriptions, emailNews = false) => ({ emailNews, _count: { pushTokens, webPushSubscriptions } });

test('a gent with the app and a browser is reached once', () => {
  const members = [gent(2, 1, true), gent(1, 0), gent(0, 3), gent(0, 0, true)];
  assert.deepEqual(reachSums({ members }), { push: 3, emailNews: 2, members: 4 });
});

test('no members', () => {
  assert.deepEqual(reachSums({ members: [] }), { push: 0, emailNews: 0, members: 0 });
});
