// The monthly support of someone who's said they're under 18 (npm run
// test:unit): it stops renewing while an admin checks, without a refund or an
// email, and carries on if they're unblocked before it ends. Stripe is the
// stand-in from helpers/site.mjs.
import { beforeEach, mock, test } from 'node:test';
import assert from 'node:assert/strict';
import { alerts, db, load, mail, reset, stripe, stripeError } from './helpers/site.mjs';

// Their fifth day as a supporter: within the 14 days when stopping is a refund.
const NOW = new Date('2027-03-06T12:00:00Z');
mock.timers.enable({ apis: ['Date'], now: NOW });
Object.assign(process.env, { STRIPE_SECRET_KEY: 'sk_test_madeup' });

const { holdSupport, holdWhatRenews, releaseSupport } = await load('lib/support/hold.js');
const { endSupport, resumeSupport } = await load('lib/support/service.js');
const { handleEvent } = await load('lib/support/messages.js');
const { paymentStopped } = await load('lib/under18.js');

const secs = (iso) => Date.parse(iso) / 1000;
const START = secs('2027-03-01T12:00:00Z');
const END = secs('2027-04-01T12:00:00Z');
const DOWN = stripeError('StripeConnectionError', { message: 'No answer about alfie@example.org' });

const sub = (more = {}) => ({
  id: 'sub_1',
  customer: 'cus_a',
  status: 'active',
  start_date: START,
  cancel_at: null,
  cancel_at_period_end: false,
  canceled_at: null,
  cancellation_details: { comment: null },
  latest_invoice: 'in_1',
  metadata: { userId: 'alfie', stage: 'prod' },
  items: { data: [{ id: 'si_1', current_period_end: END, price: { unit_amount: 500 } }] },
  ...more
});
const invoice = (id, status, billing_reason, of = 'sub_1') => {
  stripe.invoices.rows.push({ id, customer: 'cus_a', status, billing_reason, amount_paid: status === 'paid' ? 500 : 0, parent: { subscription_details: { subscription: of, metadata: { userId: 'alfie', stage: 'prod' } } } });
  stripe.invoicePayments.rows.push({ id: `inpay_${id}`, invoice: id, status: status === 'paid' ? 'paid' : 'open', payment: { type: 'payment_intent', payment_intent: `pi_${id}` } });
};
const theirs = () => stripe.subscriptions.rows[0];
const row = () => db.supporter.rows.find((each) => each.userId === 'alfie');
const user = () => db.user.rows.find((each) => each.id === 'alfie');
async function supporter(more) {
  await db.supporter.create({ data: { userId: 'alfie', user: user(), stripeCustomerId: 'cus_a', subscriptionId: 'sub_1', status: more?.status || 'active', amountPence: 500, paidUntil: new Date(END * 1000) } });
  stripe.subscriptions.rows.push(sub(more));
  invoice('in_1', 'paid', 'subscription_create');
}
const did = (...names) => stripe.calls.filter(([name]) => names.includes(name)).map(([name]) => name);
// Stripe tells us of a change of ours, with what it was before.
const told = (before = { cancel_at: null, cancel_at_period_end: false }) => handleEvent({ type: 'customer.subscription.updated', data: { object: structuredClone(theirs()), previous_attributes: before } });
const toldEnded = () => handleEvent({ type: 'customer.subscription.deleted', data: { object: structuredClone(theirs()) } });
// The month they've paid for runs out.
const runOut = () => Object.assign(theirs(), { status: 'canceled', ended_at: END });

beforeEach(async () => {
  mock.timers.setTime(NOW.getTime());
  reset();
  stripe.emails.cus_a = 'alfie@example.org';
  await db.user.create({ data: { id: 'alfie', firstName: 'Alfie', email: 'alfie@example.org', isPlaceholder: false, under18At: NOW, createdAt: new Date('2025-03-01') } });
});

test('it’s set to end with the month they’ve paid for: nothing ends today, nothing’s refunded', async () => {
  await supporter();
  await holdSupport('alfie');
  assert.equal(theirs().status, 'active');
  assert.equal(theirs().cancel_at_period_end, true);
  assert.equal(row().endsAt.getTime(), END * 1000);
  assert.equal(paymentStopped(row(), NOW), true);
  assert.deepEqual(did('subscriptions.cancel', 'refunds.create'), []);
});

test('Stripe’s message about it: no refund for the first 14 days, no email, nothing to the admins', async () => {
  await supporter();
  await holdSupport('alfie');
  await told();
  assert.equal(theirs().status, 'active', 'it hasn’t been ended early');
  mock.timers.setTime(END * 1000);
  runOut();
  await toldEnded();
  assert.deepEqual(did('subscriptions.cancel', 'refunds.create'), []);
  assert.deepEqual([mail.length, alerts.length], [0, 0]);
  assert.equal(paymentStopped(row(), NOW), true);
});

test('stopping it themselves in the first 14 days still refunds, as before', async () => {
  await supporter({ cancel_at_period_end: true, cancel_at: END, canceled_at: NOW.getTime() / 1000 });
  await told();
  await toldEnded();
  assert.deepEqual(did('subscriptions.cancel', 'refunds.create'), ['subscriptions.cancel', 'refunds.create']);
});

test('removed by an admin while it’s held: it ends as it does for anyone they remove', async () => {
  await supporter();
  await holdSupport('alfie');
  await endSupport('alfie');
  await toldEnded();
  assert.equal(stripe.refunds.rows.length, 1, 'still in their first 14 days');
  assert.equal(mail.length, 1);

  // And after them, no refund, though we stopped it within them.
  reset();
  await db.user.create({ data: { id: 'alfie', firstName: 'Alfie', isPlaceholder: false, under18At: NOW, createdAt: new Date('2025-03-01') } });
  await supporter();
  await holdSupport('alfie');
  mock.timers.setTime(Date.parse('2027-03-25T12:00:00Z'));
  await endSupport('alfie');
  await toldEnded();
  assert.equal(stripe.refunds.rows.length, 0);
});

test('unblocked before it ends: it carries on as it was', async () => {
  await supporter();
  await holdSupport('alfie');
  user().under18At = null;
  assert.equal(await releaseSupport('alfie'), true);
  assert.deepEqual([theirs().status, theirs().cancel_at_period_end, theirs().cancel_at], ['active', false, null]);
  assert.deepEqual(theirs().metadata, { userId: 'alfie', stage: 'prod' }, 'and nothing’s left of it');
  assert.equal(row().endsAt, null);
  await told({ cancel_at: END, cancel_at_period_end: true });
  assert.equal(mail.length, 0);
});

test('unblocked after it has ended: it doesn’t start again', async () => {
  await supporter();
  await holdSupport('alfie');
  runOut();
  user().under18At = null;
  stripe.calls.length = 0;
  assert.equal(await releaseSupport('alfie'), true);
  assert.equal(theirs().status, 'canceled');
  assert.deepEqual(did('subscriptions.update', 'subscriptions.create', 'checkout.sessions.create'), []);
});

test('one they’d already stopped themselves is left alone, and stays stopped when they’re unblocked', async () => {
  await supporter({ cancel_at_period_end: true, cancel_at: END, start_date: secs('2026-08-01T12:00:00Z') });
  await holdSupport('alfie');
  assert.deepEqual(did('subscriptions.update', 'subscriptions.cancel'), []);
  assert.equal(paymentStopped(row(), NOW), true);
  user().under18At = null;
  await releaseSupport('alfie');
  assert.equal(theirs().cancel_at_period_end, true);
});

test('a payment that’s failing, or about to be taken, ends now so that it isn’t taken', async () => {
  for (const scene of ['failing', 'about to be']) {
    reset();
    stripe.emails.cus_a = 'alfie@example.org';
    await db.user.create({ data: { id: 'alfie', firstName: 'Alfie', isPlaceholder: false, under18At: NOW, createdAt: new Date('2025-03-01') } });
    await supporter({ status: scene === 'failing' ? 'past_due' : 'active', start_date: secs('2026-08-01T12:00:00Z'), latest_invoice: 'in_2' });
    invoice('in_2', scene === 'failing' ? 'open' : 'draft', 'subscription_cycle');
    await holdSupport('alfie');
    assert.equal(theirs().status, 'canceled', scene);
    assert.notEqual(stripe.invoices.rows[1].status, 'open', scene);
    await toldEnded();
    assert.deepEqual([stripe.refunds.rows.length, mail.length, alerts.length], [0, 0, 0], scene);
    assert.equal(paymentStopped(row(), NOW), true, scene);
  }
});

test('a payment page left open is closed, and whoever never paid is left as they are', async () => {
  await db.supporter.create({ data: { userId: 'alfie', user: user(), stripeCustomerId: 'cus_a', checkoutAt: NOW } });
  stripe.checkout.sessions.rows.push({ id: 'cs_1', customer: 'cus_a', status: 'open' });
  await holdSupport('alfie');
  assert.equal(stripe.checkout.sessions.rows[0].status, 'expired');
  assert.equal(paymentStopped(row(), NOW), false);
  // And no call to Stripe at all for someone who never opened one.
  db.supporter.rows.length = 0;
  stripe.calls.length = 0;
  await holdSupport('alfie');
  assert.equal(stripe.calls.length, 0);
});

test('if Stripe couldn’t be reached, it’s stopped a few minutes later, and only once', async () => {
  await supporter();
  stripe.fail = DOWN;
  await assert.rejects(() => holdSupport('alfie'));
  await holdWhatRenews(); // still down: tried, and nothing thrown
  assert.equal(paymentStopped(row(), NOW), false, 'so nobody’s told that it has');
  stripe.fail = null;
  await holdWhatRenews();
  assert.equal(theirs().cancel_at_period_end, true);
  assert.equal(paymentStopped(row(), NOW), true);
  stripe.calls.length = 0;
  await holdWhatRenews();
  assert.equal(stripe.calls.length, 0);
});

test('nobody else’s is touched, and someone who isn’t blocked any more keeps theirs', async () => {
  await supporter();
  user().under18At = null;
  await holdWhatRenews();
  assert.equal(stripe.calls.length, 0);
  // Unblocked while it was being stopped.
  await holdSupport('alfie');
  assert.equal(theirs().cancel_at_period_end, false);
  user().under18At = NOW;
  stripe.failOn['subscriptions.update'] = () => { user().under18At = null; };
  await holdSupport('alfie');
  assert.equal(theirs().cancel_at_period_end, false);
});

test('unblocked while Stripe is down: it says so, rather than failing', async (t) => {
  t.mock.method(console, 'error', () => {});
  await supporter();
  await holdSupport('alfie');
  stripe.fail = DOWN;
  user().under18At = null;
  assert.equal(await releaseSupport('alfie'), false);
  // So they carry it on themselves, and nothing's left of ours.
  stripe.fail = null;
  await resumeSupport('alfie');
  assert.deepEqual([theirs().cancel_at_period_end, theirs().metadata], [false, { userId: 'alfie', stage: 'prod' }]);
  assert.doesNotMatch(JSON.stringify(console.error.mock.calls.map((c) => c.arguments)), /example\.org/);
});
