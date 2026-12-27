// The app's admin words and cover focus logic (src/components/admin/overview.js
// and coverFocus.js): the overview's sentences, "Needs you", "Coming up",
// the night page's line, and the cover picker's crops and payload.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  adminNight,
  comingUp,
  comingUpLine,
  countWords,
  coverNote,
  goingLabel,
  lines,
  needsYou,
  needsYouSub,
  nightActions,
  nightHeaderLine,
  nightLine,
  nightOver,
  nightRowLines,
  placeWords,
  reportedText,
  reportSubject
} from '../src/components/admin/overview.js';
import { CENTRE, TALL, WIDE, coverPayload, cropBox, emptySourceText, firstSource, parseCoverFocus, tapToPoint } from '../src/components/admin/coverFocus.js';

const NOW = new Date('2027-01-01T12:00:00Z'); // a Friday, midday in London
const night = (over = {}) => ({
  id: 'n1',
  title: 'January Social',
  startTime: '2027-01-16T19:00:00Z',
  location: 'The Lodge, 3 Hardman Square',
  capacity: 40,
  confirmed: 34,
  waitlisted: 3,
  published: true,
  coverImageUrl: 'https://example.com/c.jpg',
  ...over
});

test('lines and counts never use middle dots', () => {
  assert.equal(lines('@alfie', null, 'First night'), '@alfie\nFirst night');
  assert.equal(countWords(3, { capital: true }), 'Three');
  assert.equal(countWords(40), '40');
  assert.equal(goingLabel({ confirmed: 1 }), '1 going');
  assert.equal(goingLabel({ confirmed: 34, capacity: 40 }), '34 of 40 going');
  assert.equal(goingLabel({ confirmed: 0 }), 'Nobody going yet');
});

test('the night line reads as a sentence, like the website', () => {
  const event = night();
  assert.equal(
    nightLine(event, 'announced', { going: 34, waiting: 3 }, { now: NOW }),
    'At The Lodge, 3 Hardman Square. 34 of 40 places are taken and three gents are on the waiting list. Reminders haven’t gone out yet.'
  );
  assert.match(nightLine(night({ capacity: null }), 'announced', { going: 0 }, { now: NOW }), /No one has said they’re coming yet\./);
  assert.equal(nightLine(event, 'tonight', { going: 34, arrived: 12, waiting: 1 }), '12 of 34 are here. One is on the waiting list.');
  assert.match(nightLine(event, 'after', { going: 34, arrived: 31 }), /^31 came\./);
});

test('reminders only lead in the week of the night', () => {
  const event = night();
  assert.deepEqual(
    nightActions(event, 'announced').map((a) => a.key),
    ['guests']
  );
  assert.deepEqual(
    nightActions(event, 'thisWeek').map((a) => a.key),
    ['remind', 'guests']
  );
  assert.deepEqual(
    nightActions(event, 'tonight').map((a) => a.key),
    ['door', 'guests']
  );
  assert.deepEqual(
    nightActions(event, 'after').map((a) => a.key),
    ['photos', 'guests']
  );
});

test('needs you: reports, app requests, free places, covers and new members', () => {
  const events = [night(), night({ id: 'n2', title: 'Burns Night', startTime: '2027-01-24T19:00:00Z', coverImageUrl: null, confirmed: 28, waitlisted: 0 })];
  const current = adminNight(events, NOW);
  assert.equal(current.event.id, 'n1');
  const todo = needsYou({
    reports: {
      items: [{ message: { id: 'm1', author: { name: 'Bertie Wooster' }, where: 'January Social' }, reports: [{ id: 'r1' }, { id: 'r2' }] }],
      contentReports: [{ id: 'c1', kind: 'member', status: 'OPEN', reporter: { name: 'Alfie E2E' }, target: { name: 'Sam', handle: 'sam' } }]
    },
    beta: [
      { instagramHandle: 'a', platform: 'IOS' },
      { instagramHandle: 'b', platform: 'ANDROID' }
    ],
    events,
    night: current,
    newMembers: [
      { memberSince: '2026-12-30T10:00:00Z', referencePhotoUrl: null },
      { memberSince: '2026-12-29T10:00:00Z', referencePhotoUrl: 'x' },
      { memberSince: '2026-12-01T10:00:00Z', referencePhotoUrl: null }
    ],
    now: NOW
  });
  assert.deepEqual(
    todo.map((t) => t.text),
    [
      'Two members reported a message from Bertie in the January Social chat.',
      'Alfie reported Sam (@sam).',
      'Two gents are waiting for the app.',
      'Six places are free for January Social, and three gents are waiting.',
      'Burns Night doesn’t have a cover yet.',
      'Two gents joined this week, and one hasn’t added a reference photo.'
    ]
  );
  assert.equal(todo.find((t) => t.key === 'beta').action, 'Review');
  assert.equal(todo.find((t) => t.key === 'beta').href, '/home/admin/beta');
  for (const t of todo) assert.doesNotMatch(t.text, /·/);
  assert.equal(needsYouSub(todo.length), 'Six things, most urgent first.');
  assert.equal(needsYouSub(0), 'Nothing right now. Reports, app requests and new members will show here.');
});

test('needs you: a locked photo comes first until it’s reported, and a reported photo is called one', () => {
  const reports = {
    items: [{ message: { id: 'm1', photo: true, author: { name: 'Bertie Wooster' }, where: 'January Social' }, reports: [{ id: 'r1' }] }],
    locked: [{ id: 'h1', reportedAt: null }, { id: 'h2', reportedAt: '2026-12-30T10:00:00Z' }]
  };
  const todo = needsYou({ reports, now: NOW });
  assert.equal(todo[0].text, 'Urgent: a photo is locked, because someone in it may be under 18. Report it today.');
  assert.equal(todo[1].text, 'A member reported a photo from Bertie in the January Social chat.');
});

test('free places with a waiting list ask to move them', () => {
  const current = { event: night({ confirmed: 38, waitlisted: 3 }), phase: 'thisWeek' };
  const [move] = needsYou({ reports: null, events: [], night: current, now: NOW });
  assert.equal(move.text, 'Two places are free for January Social, and three gents are waiting.');
  assert.equal(move.action, 'Move them');
});

test('report subjects for members, photos and group chats', () => {
  assert.equal(reportSubject({ kind: 'photo', target: { name: 'A photo from Dev test' } }), 'a photo from Dev test');
  assert.equal(reportSubject({ kind: 'room', target: { name: 'Cigar club' } }), 'the group chat “Cigar club”');
  assert.equal(reportSubject({ kind: 'member', target: null }), 'a member');
});

test('coming up lists the nights after the one at the top, drafts included', () => {
  const events = [night(), night({ id: 'd', title: 'Valentine’s Drinks', startTime: '2027-02-13T20:00:00Z', published: false })];
  const list = comingUp(events, { event: events[0] }, NOW);
  assert.deepEqual(
    list.map((e) => e.id),
    ['d']
  );
  assert.equal(comingUpLine(list[0], NOW), 'Saturday 13 February at The Lodge. A draft, so only admins can see it.');
  assert.equal(
    comingUpLine(night({ location: null, coverImageUrl: null, capacity: null, confirmed: 1 }), NOW),
    'Saturday 16 January. No venue yet. 1 going. No cover yet.'
  );
});

test('the night page line and the Nights list rows', () => {
  assert.equal(nightHeaderLine(night(), { going: 34, waiting: 3 }, NOW), 'Saturday 16 January, 7pm, at The Lodge. 34 of 40 places taken, three waiting.');
  assert.equal(
    nightHeaderLine(night({ published: false, capacity: null }), { going: 1 }, NOW),
    'Saturday 16 January, 7pm, at The Lodge. 1 going. A draft, so only admins can see it.'
  );
  assert.equal(nightRowLines(night(), NOW), 'Saturday 16 January, 7pm, at The Lodge\n34 of 40 going, three waiting.');
});

test('cover focus: parse, payload, crops and taps', () => {
  assert.deepEqual(parseCoverFocus(null), { focus: CENTRE, mobile: null });
  assert.deepEqual(parseCoverFocus({ x: 20, y: 30, mobile: { x: 60, y: 40 } }), { focus: { x: 20, y: 30 }, mobile: { x: 60, y: 40 } });
  assert.deepEqual(coverPayload(null), { coverImageUrl: null, coverFocus: null });
  assert.deepEqual(coverPayload({ url: 'u', focus: { x: 10, y: 90 }, mobile: null }), { coverImageUrl: 'u', coverFocus: { x: 10, y: 90, mobile: null } });
  // A 3:2 photo in the wide frame keeps its full width; in the tall frame, its full height.
  const wide = cropBox(1.5, WIDE, CENTRE);
  assert.equal(wide.width, 100);
  assert.ok(wide.height < 100);
  const tall = cropBox(1.5, TALL, { x: 0, y: 50 });
  assert.equal(tall.height, 100);
  assert.equal(tall.left, 0);
  assert.deepEqual(tapToPoint(50, 150, 200, 200), { x: 25, y: 75 });
  assert.deepEqual(tapToPoint(-5, 500, 200, 200), { x: 0, y: 100 });
});

test('cover sources: the first with photos, and why one is empty', () => {
  assert.equal(firstSource({ night: [], venue: [1], promo: [] }), 'venue');
  assert.equal(firstSource({ night: [], venue: [], promo: [] }), 'promo');
  assert.match(emptySourceText('venue', { location: '' }), /Add the venue/);
});

test('what a night without its own cover uses meanwhile (N3)', () => {
  const bare = night({ id: 'n3', title: 'Burns Night', coverImageUrl: null, startTime: '2027-01-24T19:00:00Z' });
  assert.equal(coverNote(night(), null), null);
  assert.equal(coverNote(bare, null), 'No cover yet.');
  assert.equal(coverNote(bare, { source: 'club' }), 'Using the home page photo until you choose one.');
  assert.equal(coverNote(bare, { source: 'venue', from: { title: 'January Social' } }), 'Using the cover from January Social until you choose one.');
  const todo = needsYou({ events: [bare], coverOf: () => ({ source: 'club' }), now: NOW });
  assert.equal(todo[0].text, 'Burns Night doesn’t have a cover yet. Until you choose one, it uses the home page photo.');
  assert.match(comingUpLine(bare, NOW, { source: 'club' }), /Using the home page photo until you choose one\.$/);
});

// Round 3 (M10, M11, M14): links that land on what they name, and test nights.
test('Open the guest list lands on the guest list; See who opens this week’s', () => {
  const event = night();
  assert.equal(nightActions(event, 'announced')[0].href, '/home/admin/event/n1?focus=guests');
  const todo = needsYou({ newMembers: [{ memberSince: '2026-12-30T10:00:00Z' }], now: NOW });
  assert.equal(todo.find((t) => t.key === 'new-members').href, '/home/admin/members?filter=new');
});

test('a test night never leads the overview or asks for a cover', async () => {
  const { markTestNights, realNights, testNightIds } = await import('../src/lib/testNights.js');
  const e2e = night({ id: 'e2e', title: 'E2E test event (ignore)', startTime: '2027-01-05T19:00:00Z', published: true, coverImageUrl: null });
  const real = night({ id: 'real', startTime: '2027-01-16T19:00:00Z', published: true });
  const ids = testNightIds({
    events: [
      { id: 'e2e', isTest: true },
      { id: 'real', isTest: false }
    ]
  });
  const marked = markTestNights([e2e, real], ids);
  assert.equal(marked[0].isTest, true);
  assert.equal(marked[1].isTest, undefined);
  assert.deepEqual(
    realNights(marked).map((e) => e.id),
    ['real']
  );
  assert.equal(adminNight(marked, NOW)?.event.id, 'real');
  assert.ok(!needsYou({ events: marked, now: NOW }).some((t) => t.key === 'cover-e2e'));
  assert.deepEqual(markTestNights([real], new Set()), [real]);
});

test('Coming up says when a night is a test night (round 3 L-R1)', () => {
  assert.match(comingUpLine(night({ isTest: true }), NOW), /A test night: members can see it, but it never leads\.$/);
});

test('the test-site warning only goes when everyone is a test member', async () => {
  const { isTestMember, onlyTestMembers } = await import('../src/components/admin/testMembers.js');
  assert.equal(isTestMember({ user: { isTest: true } }), true);
  assert.equal(isTestMember({ isTest: true }), true);
  assert.equal(isTestMember({ member: { isTest: true } }), true);
  assert.equal(isTestMember({ user: { isTest: false }, isTest: true }), false);
  assert.equal(isTestMember({ member: { isTest: false }, user: { isTest: true } }), false);
  assert.equal(isTestMember({ user: {} }), false);
  assert.equal(onlyTestMembers([{ user: { isTest: true } }, { isTest: true }]), true);
  assert.equal(onlyTestMembers([{ user: { isTest: true } }, { user: { isTest: false } }]), false);
  assert.equal(onlyTestMembers([]), false);
  assert.equal(onlyTestMembers(undefined), false);
});

test('a night in progress isn’t over until its end, or 06:00 the morning after', () => {
  const start = '2027-01-08T19:00:00Z'; // 7pm in London (GMT)
  const at = (iso) => new Date(iso);
  assert.equal(nightOver({ startTime: start }, at('2027-01-08T18:00:00Z')), false); // still to come
  assert.equal(nightOver({ startTime: start }, at('2027-01-08T22:30:00Z')), false); // on now
  assert.equal(nightOver({ startTime: start }, at('2027-01-09T05:59:00Z')), false); // small hours
  assert.equal(nightOver({ startTime: start }, at('2027-01-09T06:00:00Z')), true);
  // With an end time, that's when it's over.
  assert.equal(nightOver({ startTime: start, endTime: '2027-01-08T23:00:00Z' }, at('2027-01-08T22:59:00Z')), false);
  assert.equal(nightOver({ startTime: start, endTime: '2027-01-08T23:00:00Z' }, at('2027-01-08T23:01:00Z')), true);
  // A daytime start: not over later that morning.
  assert.equal(nightOver({ startTime: '2027-01-08T10:00:00Z' }, at('2027-01-08T11:00:00Z')), false);
  assert.equal(nightOver({ startTime: 'nonsense' }, at('2027-01-08T11:00:00Z')), false);
});

test('a reported message shows "As reported" only when it has changed since', () => {
  assert.equal(reportedText({ body: 'Something harmless', bodyAtReport: 'Rude words' }), 'Rude words');
  assert.equal(reportedText({ body: 'Rude words', bodyAtReport: 'Rude words' }), null);
  assert.equal(reportedText({ body: null, bodyAtReport: 'Rude words' }), 'Rude words', 'removed since');
  assert.equal(reportedText({ body: 'Anything', bodyAtReport: null }), null, 'reported before edits existed');
  assert.equal(reportedText({ body: 'Anything' }), null, 'an older server');
});

test('how someone stands at a night, a held place among them, on their page and the night’s', () => {
  assert.deepEqual(['CONFIRMED', 'HELD', 'WAITLISTED', 'CANCELLED'].map((status) => placeWords({ status })), [
    'Going',
    'Place held',
    'On the waiting list',
    'Gave his place back'
  ]);
  // A member's page has it beside the status, for the sake of older apps.
  assert.equal(placeWords({ status: 'CONFIRMED', held: true }), 'Place held');
  assert.equal(placeWords({ status: 'CONFIRMED', held: false }), 'Going');
  assert.equal(placeWords({ status: 'NEW_ONE' }), 'NEW_ONE');
});
