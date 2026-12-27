// The whole of it (npm run test:unit): a member says they're under 18, and an
// admin unblocks them. Nothing's deleted in between, and what was held comes
// back.
import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { alerts, appToken, call, cookie, db, load, mail, notices, reset, stripe, stripeError } from './helpers/site.mjs';
import { club, goes, inDays, night } from './helpers/club.mjs';
import { atOnce } from './helpers/atOnce.mjs';

Object.assign(process.env, { STRIPE_SECRET_KEY: 'sk_test_madeup', LINK_PREVIEW_SECRET: 'between-us' });
const { PATCH } = await load('app/api/v1/me/route.js');
const { DELETE } = await load('app/api/admin/members/[userId]/under-18/route.js');
const { POST: everyFewMinutes } = await load('app/api/internal/report-reminders/route.js');
const { settled } = await load('lib/analytics/afterReply.js');

const NEXT = 'new-year-social';
let it;
beforeEach(async () => {
  reset();
  it = await club();
  cookie.admin = { user: { id: 'archie', role: 'ADMIN' } };
});
const say = async () => {
  const answer = await call(PATCH, { method: 'PATCH', body: { under18: true }, token: await appToken(it.alfie) });
  await settled();
  return answer;
};
const unblock = async (userId = 'alfie') => {
  const answer = await call(DELETE, { method: 'DELETE', params: { userId } });
  await settled();
  return answer;
};
const place = (event = NEXT) => db.eventSignup.rows.find((row) => row.eventId === event && row.userId === 'alfie')?.status;
async function support() {
  const end = Math.floor(inDays(20) / 1000);
  await db.supporter.create({ data: { userId: 'alfie', user: it.alfie, stripeCustomerId: 'cus_a', subscriptionId: 'sub_1', status: 'active', amountPence: 500, paidUntil: new Date(end * 1000) } });
  stripe.subscriptions.rows.push({ id: 'sub_1', customer: 'cus_a', status: 'active', start_date: Math.floor(inDays(-10) / 1000), cancel_at: null, cancel_at_period_end: false, metadata: { userId: 'alfie', stage: 'prod' }, items: { data: [{ id: 'si_1', current_period_end: end, price: { unit_amount: 500 } }] } });
}
const renews = () => !stripe.subscriptions.rows[0].cancel_at_period_end;

test('they say it: their payment stops renewing, and the card for links to their profile goes', async () => {
  await support();
  for (const id of ['alfie', 'bertie']) await db.linkPreview.create({ data: { url: `https://www.manchestergents.com/members/${id}`, kind: 'member', title: id } });
  assert.equal((await say()).status, 200);
  assert.equal(renews(), false);
  assert.deepEqual(db.linkPreview.rows.map((row) => row.title), ['bertie']);
  assert.deepEqual([alerts.length, mail.length], [1, 0]);
});

test('and nothing is deleted or cancelled', async () => {
  const before = JSON.stringify([db.user.rows.length, db.eventSignup.rows.map((row) => row.status), it.alfie.emailNews, it.alfie.firstName]);
  await say();
  assert.equal(JSON.stringify([db.user.rows.length, db.eventSignup.rows.map((row) => row.status), it.alfie.emailNews, it.alfie.firstName]), before);
});

test('trouble with Stripe doesn’t get in the way of blocking them, or of the alert', async (t) => {
  t.mock.method(console, 'error', () => {});
  await support();
  stripe.fail = stripeError('StripeConnectionError');
  assert.equal((await say()).status, 200);
  assert.ok(it.alfie.under18At);
  assert.equal(alerts.length, 1);
  assert.equal(renews(), true);
  // Tried again within minutes, when the chat server next calls.
  stripe.fail = null;
  const reply = await call(everyFewMinutes, { headers: { Authorization: 'Bearer between-us' } });
  assert.equal(reply.status, 200);
  await settled();
  assert.equal(renews(), false);
});

test('someone who answered before all this: their payment stops at the next of those calls, and nobody’s alerted', async () => {
  await support();
  it.alfie.under18At = inDays(-3);
  await call(everyFewMinutes, { headers: { Authorization: 'Bearer between-us' } });
  await settled();
  assert.equal(renews(), false);
  assert.equal(alerts.length, 0);
});

test('unblocked: their place comes back, and their payment carries on', async () => {
  await support();
  await say();
  notices.length = 0;
  const { status, json } = await unblock();
  assert.deepEqual([status, json], [200, { ok: true }]);
  assert.equal(it.alfie.under18At, null);
  assert.equal(place(), 'CONFIRMED');
  assert.equal(renews(), true);
  assert.deepEqual(notices, [{ type: 'user_changed', userId: 'alfie' }], 'so open chats have them again');
});

test('a night that’s full without them: they’re on the waiting list instead', async () => {
  await say();
  // Three are going, Alfie's held place among them.
  it.next.capacity = 3;
  await unblock();
  assert.equal(place(), 'CONFIRMED', 'it was kept for them');
  await say();
  it.next.capacity = 2;
  await unblock();
  assert.equal(place(), 'WAITLISTED');
});

test('a night that’s been and gone meanwhile: that place doesn’t come back, but nights they’d been to stay', async () => {
  await say();
  it.next.startTime = inDays(-2);
  it.alfie.under18At = inDays(-5);
  await unblock();
  assert.equal(place(), 'WAITLISTED');
  assert.equal(place('autumn-social'), 'CONFIRMED');
});

test('a place they’d given back or were waiting for stays that way', async () => {
  await goes(it.alfie, await night('spring-social', inDays(50)), { status: 'WAITLISTED' });
  await goes(it.alfie, await night('summer-social', inDays(90)), { status: 'CANCELLED' });
  await say();
  await unblock();
  assert.deepEqual([place('spring-social'), place('summer-social')], ['WAITLISTED', 'CANCELLED']);
});

test('pressed twice, or for someone who isn’t blocked: nothing more happens', async () => {
  await say();
  await unblock();
  it.next.capacity = 1;
  notices.length = 0;
  assert.equal((await unblock()).status, 200);
  assert.equal(place(), 'CONFIRMED');
  assert.equal((await unblock('nobody')).status, 404);
});

test('two admins at once: the same', async () => {
  const tried = await atOnce({
    db,
    arrange: async () => {
      reset();
      it = await club();
      cookie.admin = { user: { id: 'archie', role: 'ADMIN' } };
      await say();
      it.next.capacity = 3;
    },
    first: () => call(DELETE, { method: 'DELETE', params: { userId: 'alfie' } }),
    second: () => call(DELETE, { method: 'DELETE', params: { userId: 'alfie' } }),
    check: async ({ first, second, step }) => {
      assert.deepEqual([first.status, second.status, it.alfie.under18At, place()], [200, 200, null, 'CONFIRMED'], `step ${step}`);
    }
  });
  assert.ok(tried > 1);
});

test('Stripe is down when they’re unblocked: they are, and the admin’s told about the payment', async (t) => {
  t.mock.method(console, 'error', () => {});
  await support();
  await say();
  stripe.fail = stripeError('StripeConnectionError');
  const { status, json } = await unblock();
  assert.equal(status, 200);
  assert.equal(json.notice, 'They’re unblocked, but their support payment couldn’t be started again. They can do it on the Support the club page, until it ends.');
  assert.equal(it.alfie.under18At, null);
  assert.equal(place(), 'CONFIRMED');
});
