// Someone who's said they're under 18 gets nothing from the club while an admin
// checks (npm run test:unit): no messages, news or reminders. Emails about their
// account still go.
import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { renderToStaticMarkup } from 'react-dom/server';
import { appToken, call, cookie, db, load, mail, reset } from './helpers/site.mjs';
import { club, inDays, night, person } from './helpers/club.mjs';

const { POST: announce } = await load('app/api/v1/admin/announcements/route.js');
const { GET: toRemind } = await load('app/api/v1/admin/reminders/route.js');
const { POST: remind } = await load('app/api/admin/rsvp-reminders/send/route.js');
const { POST: forgot } = await load('app/api/auth/forgot-password/route.js');
const { default: MessagesPage } = await load('components/admin/MessagesPage.js');

let it;
let soon; // a night nobody has replied to
beforeEach(async () => {
  reset();
  it = await club();
  soon = await night('spring-social', inDays(10));
  await person('charlie');
  cookie.admin = { user: { id: 'archie', role: 'ADMIN' } };
  cookie.session = { user: { id: 'archie', role: 'ADMIN', emailVerified: true } };
});
const block = () => (it.alfie.under18At = new Date());
const send = async (body) => call(announce, { body: { title: 'Hello', body: 'Some news.', email: true, ...body }, token: await appToken(it.archie) });
const written = () => mail.map(({ to }) => String(to).split('@')[0].replace(/^.*</, '')).sort();

for (const [who, body, others] of [
  ['everyone', { audience: 'ALL' }, ['archie', 'bertie', 'charlie']],
  ['those going', { audience: 'GOING', eventId: 'new-year-social' }, ['archie', 'bertie']],
  ['those who haven’t replied', { audience: 'NOT_RSVPED', eventId: 'spring-social' }, ['archie', 'bertie', 'charlie']]
]) {
  test(`a message to ${who} doesn’t go to them, by email or in their notifications`, async () => {
    await send(body);
    assert.deepEqual(written(), ['alfie', ...others].sort(), 'before');
    mail.length = 0;
    db.notification.rows.length = 0;
    block();
    const { json } = await send(body);
    assert.deepEqual(written(), others);
    assert.equal(json.recipients, others.length);
    assert.deepEqual(db.notification.rows.map((row) => row.userId).sort(), others);
  });
}

test('they aren’t among those to remind, and the numbers beside a message leave them out', async () => {
  const list = async () => (await call(toRemind, { method: 'GET', token: await appToken(it.archie) })).json.members.map((m) => m.id).sort();
  const html = async (preset) => renderToStaticMarkup(await MessagesPage({ preset }));
  assert.deepEqual(await list(), ['alfie', 'archie', 'bertie', 'charlie']);
  assert.match(await html({ audience: 'ALL' }), /Send to 4 gents/);
  assert.match(await html({ audience: 'GOING', nightId: 'new-year-social' }), /Send to 3 gents/);
  block();
  assert.deepEqual(await list(), ['archie', 'bertie', 'charlie']);
  assert.match(await html({ audience: 'ALL' }), /Send to 3 gents/);
  assert.match(await html({ audience: 'GOING', nightId: 'new-year-social' }), /Send to 2 gents/);
  const notReplied = await html({ audience: 'NOT_RSVPED', nightId: 'spring-social' });
  assert.match(notReplied, /Send to 3 gents/);
  assert.doesNotMatch(notReplied, /Alfie/);
});

test('a reminder to them alone is refused, whether they’re going or haven’t replied', async () => {
  const one = (body) => call(remind, { body: { userId: 'alfie', ...body } });
  assert.equal((await one({ eventId: 'spring-social' })).status, 200);
  assert.equal((await one({ eventId: 'new-year-social', kind: 'going' })).status, 200);
  mail.length = 0;
  block();
  for (const body of [{ eventId: 'spring-social' }, { eventId: 'new-year-social', kind: 'going' }]) {
    const { status, json } = await one(body);
    assert.deepEqual([status, json.error], [409, 'Their account is blocked. Unblock them on their page first.']);
  }
  assert.equal(mail.length, 0);
});

test('emails about their account still go, and what they chose about club emails is kept', async () => {
  block();
  assert.equal((await call(forgot, { body: { identifier: 'alfie@example.org' } })).status, 200);
  assert.deepEqual(written(), ['alfie']);
  assert.equal(it.alfie.emailNews, true);
});
