// The places of someone who's said they're under 18 (npm run test:unit): held,
// not cancelled, off the door list, and nobody can tick them off or add them
// while an admin checks.
import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { appToken, call, cookie, db, load, reset } from './helpers/site.mjs';
import { club, goes, inDays, night } from './helpers/club.mjs';

const { loadNight, addableMembers } = await load('lib/adminNight.js');
const { GET: appNight } = await load('app/api/v1/admin/events/[eventId]/route.js');
const { POST: door } = await load('app/api/v1/admin/events/[eventId]/door/route.js');
const { POST: add } = await load('app/api/admin/events/[eventId]/attendees/route.js');
const { PATCH: move, DELETE: takeOff } = await load('app/api/admin/events/[eventId]/attendees/[userId]/route.js');
const { default: DoorList } = await load('components/admin/DoorList.js');
const { default: GuestList } = await load('components/admin/GuestList.js');
const REFUSED = [409, 'Their account is blocked. Unblock them on their page first.'];

let it;
beforeEach(async () => {
  reset();
  it = await club();
  cookie.admin = { user: { id: 'archie', role: 'ADMIN' } };
});
const block = () => (it.alfie.under18At = new Date());
const place = (event = 'new-year-social') => db.eventSignup.rows.find((row) => row.eventId === event && row.userId === 'alfie');
const inApp = async (event = 'new-year-social') => (await call(appNight, { method: 'GET', params: { eventId: event }, token: await appToken(it.archie) })).json.attendees;
const answer = ({ status, json }) => [status, json.error];

test('the place is held: still theirs, still counted, and shown as held on the guest list', async () => {
  block();
  assert.equal(place().status, 'CONFIRMED', 'nothing is cancelled');
  const { rows, counts } = await loadNight('new-year-social');
  assert.deepEqual(rows.map((row) => [row.userId, row.status]), [['archie', 'CONFIRMED'], ['bertie', 'CONFIRMED'], ['alfie', 'HELD']]);
  assert.equal(counts.going, 3, 'places taken');
  const html = renderToStaticMarkup(createElement(GuestList, { event: { id: 'new-year-social', slug: 'new-year-social', title: 'New Year Social' }, rows, members: [] }));
  const [, held] = html.split('Place held');
  assert.match(held, /Alfie Example/);
  assert.doesNotMatch(held, />Remind<|to going|Put back/);
  assert.match(html.split('Place held')[0], /Going <span[^>]*>2</);
});

test('a night that was over when they said it stays as it was', async () => {
  block();
  assert.deepEqual((await loadNight('autumn-social')).rows.map((row) => row.status), ['CONFIRMED', 'CONFIRMED', 'CONFIRMED']);
  assert.deepEqual((await inApp('autumn-social')).map((row) => row.status), ['CONFIRMED', 'CONFIRMED', 'CONFIRMED']);
});

test('off the door list, on the website and in every version of the app', async () => {
  const list = async () => {
    const { rows } = await loadNight('new-year-social');
    return renderToStaticMarkup(createElement(DoorList, { eventId: 'new-year-social', eventTitle: 'New Year Social', rows, members: await addableMembers() }));
  };
  assert.match(await list(), /Alfie/);
  block();
  assert.doesNotMatch(await list(), /Alfie/);
  assert.match(await list(), /0 of 2 here/);
  // The app shows those with CONFIRMED, and so does a door page left open.
  assert.deepEqual((await inApp()).map((row) => [row.member.id, row.status]), [['archie', 'CONFIRMED'], ['bertie', 'CONFIRMED'], ['alfie', 'HELD']]);
});

test('nobody can tick them off, but a tick made before can be undone', async () => {
  block();
  const tick = async (arrived) => call(door, { params: { eventId: 'new-year-social' }, body: { userId: 'alfie', arrived }, token: await appToken(it.archie) });
  assert.deepEqual(answer(await tick(true)), REFUSED);
  assert.equal(place().checkedInAt, null);
  place().checkedInAt = new Date();
  assert.equal((await tick(false)).status, 200);
  assert.equal(place().checkedInAt, null);
});

test('nobody can add them to a night, or move them to going', async () => {
  const spring = await night('spring-social', inDays(40));
  await goes(it.alfie, spring, { status: 'WAITLISTED' });
  await night('summer-social', inDays(90));
  block();
  const to = (eventId) => ({ params: { eventId } });
  assert.deepEqual(answer(await call(add, { ...to('summer-social'), body: { userIds: ['alfie'] } })), REFUSED);
  assert.deepEqual(answer(await call(add, { ...to('summer-social'), body: { userIds: ['bertie', 'alfie'] } })), REFUSED);
  assert.deepEqual(answer(await call(add, { ...to('summer-social'), body: { instagramHandle: '@alfie.example' } })), REFUSED);
  assert.deepEqual(answer(await call(add, { ...to('spring-social'), body: { userIds: ['alfie'] } })), REFUSED);
  assert.deepEqual(answer(await call(move, { method: 'PATCH', params: { eventId: 'spring-social', userId: 'alfie' }, body: { status: 'CONFIRMED' } })), REFUSED);
  assert.equal(db.eventSignup.rows.filter((row) => row.eventId === 'summer-social').length, 0);
  assert.equal(place('spring-social').status, 'WAITLISTED');
});

test('pasting a list adds the others, and says who was left out', async () => {
  await night('summer-social', inDays(90));
  block();
  const { status, json } = await call(add, { params: { eventId: 'summer-social' }, body: { placeholderTable: 'Bertie, @bertie.example\nAlfie, @alfie.example' } });
  assert.equal(status, 201);
  assert.deepEqual(json.stats.added.map((user) => user.id), ['bertie']);
  assert.deepEqual(json.stats.skipped, [{ handle: 'alfie.example', reason: 'Their account is blocked. Unblock them on their page first.' }]);
  assert.deepEqual(db.eventSignup.rows.filter((row) => row.eventId === 'summer-social').map((row) => row.userId), ['bertie']);
});

test('an admin can still take them off a night', async () => {
  block();
  assert.equal((await call(takeOff, { method: 'DELETE', params: { eventId: 'new-year-social', userId: 'alfie' } })).status, 200);
  assert.equal(place(), undefined);
});

test('they aren’t among those to add', async () => {
  assert.equal((await addableMembers()).length, 3);
  block();
  assert.deepEqual((await addableMembers()).map((m) => m.id).sort(), ['archie', 'bertie']);
});
