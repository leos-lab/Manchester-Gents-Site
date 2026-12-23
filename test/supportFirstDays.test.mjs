// Cancelling in the first 14 days (npm run test:unit): it ends that day and
// everything's refunded, however they stop. Stripe is the stand-in from
// helpers/site.mjs.
import { beforeEach, mock, test } from 'node:test';
import assert from 'node:assert/strict';
import { alerts, db, load, reset, stripe, stripeError } from './helpers/site.mjs';

Object.assign(process.env, { STRIPE_SECRET_KEY: 'sk_test_madeup' });

const JOINED = new Date('2027-01-01T09:00:00Z');
const LAST_MOMENT = new Date('2027-01-15T23:59:59Z');
const DAY_15 = new Date('2027-01-16T00:00:00Z');
mock.timers.enable({ apis: ['Date'], now: JOINED });

const { SupportError, cancelSupport, changeAmount, endSupport } = await load('lib/support/service.js');
const { handleEvent } = await load('lib/support/messages.js');
const { getSupport } = await load('lib/support/members.js');
const { endedWords } = await load('components/support/CancelStep.js');

const seconds = (date) => Math.floor(date / 1000);
const FEB1 = seconds(new Date('2027-02-01T09:00:00Z'));

async function joins({ id = 'sub_1', start = JOINED, stage = 'prod', status = 'active', paid = 'paid' } = {}) {
  stripe.subscriptions.rows.push({
    id, customer: 'cus_cal', status, start_date: seconds(start), cancel_at: null, cancel_at_period_end: false, canceled_at: null,
    cancellation_details: { comment: null }, latest_invoice: `in_${id}`, metadata: { userId: 'cal', stage },
    items: { data: [{ id: `si_${id}`, current_period_end: FEB1, price: { unit_amount: 499 } }] }
  });
  stripe.invoices.rows.push({
    id: `in_${id}`, customer: 'cus_cal', status: paid, billing_reason: 'subscription_create', amount_paid: 499,
    parent: { subscription_details: { subscription: id, metadata: { userId: 'cal', stage } } }
  });
  stripe.invoicePayments.rows.push({ id: `inpay_${id}`, invoice: `in_${id}`, status: paid, payment: { payment_intent: `pi_${id}` } });
}

// A member with a row, and nothing at Stripe yet.
async function fresh() {
  reset();
  mock.timers.setTime(JOINED.getTime());
  await db.user.create({ data: { id: 'cal', firstName: 'Cal' } });
  await db.supporter.create({ data: { userId: 'cal', stripeCustomerId: 'cus_cal', subscriptionId: 'sub_1', status: 'active', amountPence: 499, since: JOINED, paidUntil: new Date(FEB1 * 1000) } });
}
beforeEach(fresh);

const theirs = () => stripe.subscriptions.rows[0];
const refunds = () => stripe.refunds.rows.map((refund) => refund.payment_intent);
const refused = (code) => (error) => error instanceof SupportError && error.status === 409 && error.code === code;
const message = (type, before) => handleEvent({ id: 'evt_1', type, data: { object: structuredClone(theirs()), previous_attributes: before } });
const REFUNDED = { support: null, payment: 'refunded' };

test('to the very end of the last day: ends today, refunded in full, once', async () => {
  await joins();
  mock.timers.setTime(LAST_MOMENT.getTime());
  assert.equal((await getSupport('cal')).refundable, true);
  assert.deepEqual(await cancelSupport('cal', { now: true, refund: true }), REFUNDED);
  assert.equal(theirs().status, 'canceled');
  assert.equal(await getSupport('cal'), null, 'no badge');
  mock.timers.setTime(DAY_15.getTime() + 60_000);
  assert.equal(await message('customer.subscription.deleted'), 'refunded');
  assert.equal(await message('customer.subscription.deleted'), 'refunded');
  assert.deepEqual(refunds(), ['pi_sub_1']);
  assert.deepEqual(alerts, []);
});

test('from the next day, cancelling keeps the month they’ve paid for', async () => {
  await joins();
  mock.timers.setTime(DAY_15.getTime());
  assert.equal((await getSupport('cal')).refundable, false);
  const { support, payment } = await cancelSupport('cal', { now: false });
  assert.deepEqual([support.state, payment], ['ending', null]);
  await message('customer.subscription.updated', { cancel_at_period_end: false });
  assert.deepEqual([theirs().status, refunds()], ['active', []]);
});

test('stopped just after midnight on day 15: they have the month, and nothing comes back when it ends', async () => {
  await joins();
  mock.timers.setTime(DAY_15.getTime() + 2 * 60_000);
  assert.equal((await cancelSupport('cal', { now: false })).support.state, 'ending');
  Object.assign(theirs(), { status: 'canceled', ended_at: FEB1 });
  mock.timers.setTime(FEB1 * 1000 + 5000);
  assert.equal(await message('customer.subscription.deleted'), 'synced');
  assert.deepEqual(refunds(), []);
});

test('a refund promised at the last second, and Stripe’s clock a little ahead: still refunded', async () => {
  await joins();
  mock.timers.setTime(LAST_MOMENT.getTime());
  stripe.failOn['refunds.create'] = stripeError('StripeConnectionError');
  assert.equal((await cancelSupport('cal', { now: true, refund: true })).payment, 'refund_due');
  theirs().canceled_at = seconds(DAY_15) + 2;
  delete stripe.failOn['refunds.create'];
  assert.equal(await message('customer.subscription.deleted'), 'refunded');
  assert.deepEqual(refunds(), ['pi_sub_1']);
});

test('set in Stripe on day 14 to end with the month, and we only hear on day 15: refunded', async () => {
  await joins();
  mock.timers.setTime(LAST_MOMENT.getTime() - 10 * 60_000);
  await stripe.subscriptions.update('sub_1', { cancel_at_period_end: true });
  const sent = structuredClone(theirs());
  mock.timers.setTime(DAY_15.getTime() + 20 * 60_000);
  assert.equal(await handleEvent({ type: 'customer.subscription.updated', data: { object: sent, previous_attributes: { cancel_at: null } } }), 'ended');
  assert.equal(await message('customer.subscription.deleted'), 'refunded');
  assert.deepEqual(refunds(), ['pi_sub_1']);
});

test('one made by hand in Stripe: no refund is promised, as none would be made', async () => {
  await joins({ stage: undefined });
  delete theirs().metadata.stage;
  await assert.rejects(cancelSupport('cal', { now: true, refund: true }), refused('ends_later'));
  assert.equal((await cancelSupport('cal', { now: false })).support.state, 'ending');
});

test('a page left open: asked again, never a refund promised and not given', async () => {
  await joins();
  await assert.rejects(cancelSupport('cal', { now: false }), refused('ends_now_refund'));
  await assert.rejects(cancelSupport('cal', { now: true }), refused('ends_now_refund'));
  mock.timers.setTime(DAY_15.getTime());
  await assert.rejects(cancelSupport('cal', { now: true, refund: true }), refused('ends_later'));
  theirs().status = 'past_due';
  await assert.rejects(cancelSupport('cal', { now: true, refund: true }), refused('ends_now_failed'));
  assert.equal(theirs().canceled_at, null);
  assert.deepEqual(refunds(), []);
});

test('the amount was changed: what they paid is what comes back', async () => {
  await joins();
  await changeAmount('cal', 1000);
  assert.deepEqual(await cancelSupport('cal', { now: true, refund: true }), REFUNDED);
  // No amount is named to Stripe: it gives back the whole payment.
  assert.deepEqual(stripe.calls.find(([name]) => name === 'refunds.create')[1], { payment_intent: 'pi_sub_1', metadata: { stage: 'prod', userId: 'cal', invoice: 'in_sub_1' } });
});

test('stopped another way in those days: refunded all the same', async () => {
  const ways = {
    'in Stripe, at once': () => stripe.subscriptions.cancel('sub_1'),
    'in Stripe, for the end of the month': async () => {
      await stripe.subscriptions.update('sub_1', { cancel_at_period_end: true });
      assert.equal(await message('customer.subscription.updated', { cancel_at_period_end: false, cancel_at: null }), 'ended');
    },
    'by deleting their account': () => endSupport('cal')
  };
  for (const [way, stop] of Object.entries(ways)) {
    await fresh();
    await joins();
    await stop();
    assert.equal(theirs().status, 'canceled', way);
    assert.equal(await message('customer.subscription.deleted'), 'refunded', way);
    assert.deepEqual(refunds(), ['pi_sub_1'], way);
  }
});

test('nothing back: later on, another stage’s, never paid, or they changed their mind', async () => {
  const cases = {
    'cancelled later': async () => {
      await joins();
      mock.timers.setTime(DAY_15.getTime());
      await stripe.subscriptions.cancel('sub_1');
      await message('customer.subscription.deleted');
    },
    'another stage’s': async () => {
      await joins({ stage: 'uat' });
      db.supporter.rows.length = 0;
      await stripe.subscriptions.cancel('sub_1');
      await message('customer.subscription.deleted');
    },
    'another stage’s, set to end': async () => {
      await joins({ stage: 'uat' });
      db.supporter.rows.length = 0;
      await stripe.subscriptions.update('sub_1', { cancel_at_period_end: true });
      await message('customer.subscription.updated', { cancel_at_period_end: false });
      assert.equal(theirs().status, 'active');
    },
    'the first payment never went through': async () => {
      await joins({ status: 'incomplete', paid: 'open' });
      await stripe.subscriptions.cancel('sub_1');
      await message('customer.subscription.deleted');
    },
    'set to end, then not, before we heard': async () => {
      await joins();
      await stripe.subscriptions.update('sub_1', { cancel_at_period_end: true });
      const late = structuredClone(theirs());
      await stripe.subscriptions.update('sub_1', { cancel_at_period_end: false });
      await handleEvent({ type: 'customer.subscription.updated', data: { object: late, previous_attributes: { cancel_at: null } } });
      assert.equal(theirs().status, 'active');
    }
  };
  for (const [why, setUp] of Object.entries(cases)) {
    await fresh();
    await setUp();
    assert.deepEqual([refunds(), alerts], [[], []], why);
  }
});

test('an older one going on too: that one keeps its month, and only the new one is refunded', async (t) => {
  t.mock.method(console, 'error', () => {}); // two live ones are logged
  await joins({ id: 'sub_old', start: new Date('2026-12-01T09:00:00Z') });
  await joins();
  assert.equal((await cancelSupport('cal', { now: false })).support.state, 'ending');
  assert.deepEqual(stripe.subscriptions.rows.map(({ status, cancel_at_period_end: ends }) => [status, ends]), [['active', true], ['canceled', false]]);
  assert.deepEqual(refunds(), ['pi_sub_1']);
});

test('they’ve asked their bank for it back: nobody promises to pay it twice', async (t) => {
  t.mock.method(console, 'error', () => {});
  await joins();
  stripe.failOn['refunds.create'] = stripeError('StripeInvalidRequestError', { code: 'charge_disputed' });
  const { payment } = await cancelSupport('cal', { now: true, refund: true });
  assert.equal(payment, 'disputed');
  assert.match(endedWords(payment, true), /it’ll come from them/);
  assert.equal(await message('customer.subscription.deleted'), 'disputed');
  assert.deepEqual(alerts.map((alert) => alert.title), ['A refund is waiting on a dispute']);
});

test('the refund can’t be made: they’re told so, and so are the admins', async (t) => {
  t.mock.method(console, 'error', () => {});
  await joins();
  stripe.failOn['refunds.create'] = stripeError('StripeInvalidRequestError', { code: 'charge_not_refundable' });
  const { payment } = await cancelSupport('cal', { now: true, refund: true });
  assert.equal(payment, 'refund_failed');
  assert.match(endedWords(payment, true), /couldn’t refund you automatically/);
  await message('customer.subscription.deleted');
  assert.deepEqual(alerts.map((alert) => alert.title), ['Refund didn’t go through']);
  // Whatever comes back, someone promised a refund is never told less than that.
  for (const answer of ['refunded', 'refund_due', null]) assert.match(endedWords(answer, true), /refund(ed)? you in full/);
});
