// End-to-end: supporting the club, against Stripe's real sandbox. Joining,
// changing the amount, the badge and the wall, cancelling here and at Stripe,
// a renewal's first hour, a failing card, leaving, and Stripe's own messages.
//
// Stripe's form can't be filled in by a script, so joining asks the site for it,
// then makes the same subscription through Stripe's API with a test card.
// A month passes on Stripe's test clocks. Their time isn't the site's: the site
// only compares its own clock with when someone last opened the form.
//
// It makes its own members in the site's database (DATABASE_URL in .env, whose
// name must end in _dev or _uat), and removes them and everything of theirs at
// Stripe at the end. The site it tests alerts and emails nobody, but the
// deployed dev site may hear from Stripe about them too (e2e/README.md). So
// nothing here counts on a site not knowing something yet.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import bcrypt from 'bcryptjs';
import Stripe from 'stripe';
import { stageFromHost } from '../lib/stage.js';
import { loadSettings, api, login, webSignIn } from './lib.mjs';

try {
  process.loadEnvFile(new URL('../.env', import.meta.url));
} catch {} // no .env: skipped below
const { STRIPE_SECRET_KEY: key, STRIPE_WEBHOOK_SECRET: webhookSecret, STRIPE_PRODUCT_ID: product } = process.env;
// Before anything else: never real money.
if (key && !/^(sk|rk)_test_/.test(key)) throw new Error('Refusing: STRIPE_SECRET_KEY isn’t a test key.');

const SANDBOX = 'acct_1UpWY3JSoLD7MrTe'; // the club's own (documentation/ENVIRONMENTS.md)
const s = loadSettings();
const host = new URL(s.baseUrl).host;
const local = host.startsWith('localhost');
const stage = stageFromHost(host);

// A deployed site may not have support switched on yet. A local one must.
const isOff = async () => (await fetch(`${s.baseUrl}/api/support/webhook`, { method: 'POST' })).status === 404;
const skip = !key ? 'STRIPE_SECRET_KEY not set' : !local && (await isOff()) && `support is off on ${host}`;
// Only the local site has the webhook secret that .env has.
const skipMessages = skip || (!local && 'only a local site takes messages signed here');
const noAdmin = !s.adminReady && `admin test member not set in ${s.file}`;

const stripe = key && new Stripe(key, { maxNetworkRetries: 2 });
const HOUR = 60 * 60; // Stripe counts in seconds
const DAY = 24 * HOUR;
const started = Math.floor(Date.now() / 1000);
const PASSWORD = randomBytes(12).toString('hex');
const PREFIX = 'e2e-support-';
let prisma;
const members = [];
const clocks = [];
const customers = new Set();

const price = (pence) => ({ currency: 'gbp', product, recurring: { interval: 'month' }, unit_amount: pence });
const rowOf = ({ id }) => prisma.supporter.findUnique({ where: { userId: id } });
const subscriptionOf = async (member) => (await stripe.subscriptions.list({ customer: member.customer, status: 'all' })).data[0];
const invoicesOf = async (member) => (await stripe.invoices.list({ customer: member.customer })).data; // newest first
const chargesOf = async (member) => (await stripe.charges.list({ customer: member.customer })).data.filter((charge) => charge.paid);

// Calls as the website makes them, signed in with its cookie.
const callAs = (cookie) => async (method, path, body) => {
  const res = await fetch(`${s.baseUrl}${path}`, {
    method,
    headers: { cookie, Origin: s.baseUrl, 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  });
  return { status: res.status, json: await res.json().catch(() => null) };
};

async function makeMember(word) {
  const unique = `${word}_${Date.now()}`;
  const email = `${PREFIX}${unique}@example.com`;
  const now = new Date();
  const { id } = await prisma.user.create({
    data: {
      email,
      passwordHash: await bcrypt.hash(PASSWORD, 10),
      firstName: 'Sidney',
      lastName: 'E2E',
      shareFirstName: true,
      instagramHandle: `e2e_support_${unique}`,
      betaApprovedAt: now,
      emailVerifiedAt: now,
      welcomeEmailSentAt: now,
      termsAgreed: true,
      termsConsentCulture: true,
      termsSafeSpace: true,
      termsNoHate: true,
      termsPrivacy: true,
      termsGuidelines: true,
      termsSignedAt: now,
      photoNoticeAgreedAt: now,
      avatarPromptDoneAt: now,
      bio: 'Automated test account. Please ignore.',
      isTest: true
    },
    select: { id: true }
  });
  const member = { id, email };
  members.push(member);
  const { cookie } = await webSignIn(s.baseUrl, email, PASSWORD);
  member.call = callAs(cookie);
  // What the page shows: its scripts hold the same words again.
  member.page = async (path) => {
    const res = await fetch(`${s.baseUrl}${path}`, { headers: { cookie }, redirect: 'manual' });
    assert.equal(res.status, 200, `${path} → ${res.status} ${res.headers.get('location') || ''}`);
    return (await res.text()).replace(/<script[\s\S]*?<\/script>/g, '');
  };
  return member;
}

const support = (member, body) => member.call('PATCH', '/api/support', body);
async function useCard(member, card) {
  const { id } = await stripe.paymentMethods.attach(card, { customer: member.customer });
  await stripe.customers.update(member.customer, { invoice_settings: { default_payment_method: id } });
}
// `daysAgo`: when they joined, for whoever is past their first 14 days. They pay
// today, and that starts their month.
async function subscribe(member, pence, { daysAgo = 0 } = {}) {
  await useCard(member, 'pm_card_visa');
  const sub = await stripe.subscriptions.create({
    customer: member.customer,
    items: [{ price_data: price(pence) }],
    metadata: { userId: member.id, stage },
    ...(daysAgo && { backdate_start_date: started - daysAgo * DAY, proration_behavior: 'none' })
  });
  assert.equal(sub.status, 'active');
  return sub;
}

async function openForm(member, pence) {
  const { status, json } = await member.call('POST', '/api/support', { amountPence: pence });
  assert.equal(status, 200, JSON.stringify(json));
  member.customer = (await rowOf(member)).stripeCustomerId;
  customers.add(member.customer);
  return json.clientSecret.split('_secret_')[0];
}
async function join(word, pence, options) {
  const member = await makeMember(word);
  const form = await stripe.checkout.sessions.retrieve(await openForm(member, pence));
  assert.deepEqual([form.status, form.mode, form.amount_total, form.currency], ['open', 'subscription', pence, 'gbp']);
  const sub = await subscribe(member, pence, options);
  return Object.assign(member, { sub, monthEnds: sub.items.data[0].current_period_end });
}

const newClock = async () => {
  const clock = await stripe.testHelpers.testClocks.create({ frozen_time: started, name: PREFIX });
  clocks.push(clock.id);
  return clock.id;
};
// Someone whose months pass on a test clock: a customer has to be made on it,
// so theirs is made here and put on their row. Three to a clock at most.
async function joinOnClock(clock, word) {
  const member = await makeMember(word);
  const { id } = await stripe.customers.create({ email: member.email, test_clock: clock, metadata: { userId: member.id, stage } });
  member.customer = id;
  await prisma.supporter.create({ data: { userId: member.id, stripeCustomerId: id } });
  member.sub = await subscribe(member, 499);
  await member.page('/support-the-club?thanks=1');
  assert.equal((await rowOf(member)).status, 'active');
  return Object.assign(member, { monthEnds: member.sub.items.data[0].current_period_end });
}
async function moveClock(clock, to) {
  await stripe.testHelpers.testClocks.advance(clock, { frozen_time: to });
  for (const giveUp = Date.now() + 240_000; Date.now() < giveUp; ) {
    const { status } = await stripe.testHelpers.testClocks.retrieve(clock);
    if (status === 'ready') return;
    assert.equal(status, 'advancing');
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }
  throw new Error('Stripe’s test clock took too long.');
}

// Nothing of theirs can be paid any more, and only their first month ever was.
async function nothingTaken(member, status) {
  assert.equal((await subscriptionOf(member)).status, 'canceled');
  assert.deepEqual((await invoicesOf(member)).map((invoice) => invoice.status), [status, 'paid']);
  assert.equal((await chargesOf(member)).length, 1, 'charged after it ended');
}

// Stripe's own record of a message, once it has one.
async function stripeEvent(member, type, isIt = () => true) {
  for (let tries = 0; tries < 20; tries += 1) {
    for await (const event of stripe.events.list({ types: [type], created: { gte: started - 60 }, limit: 100 })) {
      if (event.data.object.customer === member.customer && isIt(event.data.object)) return event;
    }
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }
  throw new Error(`Stripe has no ${type} for ${member.customer}`);
}
async function send(event, secret = webhookSecret) {
  const payload = JSON.stringify(event);
  const signature = stripe.webhooks.generateTestHeaderString({ payload, secret });
  const res = await fetch(`${s.baseUrl}/api/support/webhook`, { method: 'POST', headers: { 'stripe-signature': signature }, body: payload });
  return [res.status, (await res.json()).result];
}

const dayOf = (seconds) => new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', day: 'numeric', month: 'long' }).format(seconds * 1000);
const hasBadge = async (member) => (await member.page(`/members/${member.id}`)).includes('Supporter');
const isOnWall = async (member) =>
  (await member.page('/support-the-club')).match(/<a [^>]*>/g).some((tag) => tag.includes(`"/members/${member.id}"`) && tag.includes(', Supporter"'));

// Members, and whatever they have at Stripe. Tries everything, then says what
// couldn't be removed.
async function remove(who, clockIds, customerIds = []) {
  const left = [];
  const attempt = (what, work) => work().catch((error) => error.code === 'resource_missing' || left.push(`${what}: ${error.code || error.name}`));
  for (const id of clockIds) await attempt(id, () => stripe.testHelpers.testClocks.del(id)); // its customers go with it
  const theirs = new Set(customerIds);
  for (const member of who) {
    await attempt(member.id, async () => {
      const row = await rowOf(member);
      if (row) theirs.add(row.stripeCustomerId);
      for (const { id } of (await stripe.customers.list({ email: member.email, limit: 100 })).data) theirs.add(id);
    });
  }
  // Ends their subscriptions too. A form they left open can't be paid on after
  // this, and expires within 31 minutes.
  for (const id of theirs) await attempt(id, () => stripe.customers.del(id));
  await attempt('members', () => prisma.user.deleteMany({ where: { id: { in: who.map(({ id }) => id) }, isTest: true } }));
  assert.deepEqual(left, [], 'left behind');
}

before(async () => {
  if (skip) return;
  assert.equal((await stripe.rawRequest('GET', '/v1/account')).id, SANDBOX, 'STRIPE_SECRET_KEY is another account’s');
  const { createPrismaClient } = await import('../lib/prisma.js');
  const client = createPrismaClient();
  const [{ db }] = await client.$queryRaw`select current_database()::text as db`;
  if (!/_(dev|uat)$/.test(db)) {
    await client.$disconnect();
    throw new Error(`Refusing to run against database "${db}".`);
  }
  prisma = client;
  assert.equal(await isOff(), false, 'support is off here: are all four Stripe settings in .env?');

  // Anything a run that was stopped half way left behind.
  const old = await prisma.user.findMany({
    where: { isTest: true, email: { startsWith: PREFIX, endsWith: '@example.com' }, createdAt: { lt: new Date(Date.now() - HOUR * 1000) } },
    select: { id: true, email: true }
  });
  const { data } = await stripe.testHelpers.testClocks.list({ limit: 100 });
  await remove(old, data.filter((clock) => clock.name === PREFIX && clock.created < started - HOUR).map(({ id }) => id));
});

after(async () => {
  if (!prisma) return;
  try {
    await remove(members, clocks, customers);
  } finally {
    await prisma.$disconnect();
  }
});

for (const [pence, words] of [
  [499, '£4.99'],
  [750, '£7.50']
]) {
  test(`joining at ${words}: the next payment and the badge`, { skip }, async () => {
    const member = await join(`join${pence}`, pence);
    const page = await member.page('/support-the-club?thanks=1');
    assert.ok(page.includes(`Your next payment of ${words} is on ${dayOf(member.monthEnds)}.`), 'the next payment');
    assert.equal(await hasBadge(member), true);
    assert.equal(await isOnWall(member), true);
    const again = await member.call('POST', '/api/support', { amountPence: pence });
    assert.deepEqual([again.status, again.json.code], [409, 'already_supporter']);
  });
}

test('£1.99 is refused, and nothing is made at Stripe', { skip }, async () => {
  const member = await makeMember('least');
  const { status, json } = await member.call('POST', '/api/support', { amountPence: 199 });
  assert.deepEqual([status, json.code], [400, 'bad_amount']);
  assert.equal(await rowOf(member), null);
  assert.equal((await stripe.customers.list({ email: member.email })).data.length, 0);
});

test('the app can’t reach any of it', { skip }, async () => {
  const member = await makeMember('app');
  const { token } = await login(s.baseUrl, member.email, PASSWORD);
  assert.equal((await api(s.baseUrl, token)('POST', '/api/support', { amountPence: 499 })).status, 404);
  assert.equal(await rowOf(member), null);
});

test('opening the form again closes the earlier one', { skip }, async () => {
  const member = await makeMember('twice');
  const first = await openForm(member, 499);
  const { customer } = member;
  const second = await openForm(member, 1000);
  assert.equal(member.customer, customer);
  const statuses = await Promise.all([first, second].map(async (id) => (await stripe.checkout.sessions.retrieve(id)).status));
  assert.deepEqual(statuses, ['expired', 'open']);
});

test('changing to £10 changes the price at Stripe, and charges nothing now', { skip }, async () => {
  const member = await join('change', 499);
  const { status, json } = await support(member, { amountPence: 1000 });
  assert.deepEqual([status, json.support.amountPence, json.support.state], [200, 1000, 'active'], JSON.stringify(json));
  const { items } = await subscriptionOf(member);
  assert.deepEqual(
    items.data.map((item) => [item.price.unit_amount, item.price.product, item.quantity, item.current_period_end]),
    [[1000, product, 1, member.monthEnds]]
  );
  assert.equal((await invoicesOf(member)).length, 1, 'a new invoice');
  assert.ok((await member.page('/support-the-club')).includes(`Your next payment of £10 is on ${dayOf(member.monthEnds)}.`));
});

test('hiding takes away the badge and the name on the wall', { skip }, async () => {
  const member = await join('hide', 499);
  await member.page('/support-the-club?thanks=1');
  for (const shown of [false, true]) {
    assert.equal((await support(member, { shown })).json.support.shown, shown);
    assert.deepEqual([await hasBadge(member), await isOnWall(member)], [shown, shown]);
  }
});

test('cancelling here keeps the month they’ve paid for, and they can change their mind', { skip }, async () => {
  const member = await join('cancel', 499, { daysAgo: 20 });
  const wrongWords = await support(member, { ending: true, now: true });
  assert.deepEqual([wrongWords.status, wrongWords.json.code], [409, 'ends_later']);
  assert.equal((await subscriptionOf(member)).cancel_at_period_end, false);

  const { status, json } = await support(member, { ending: true, now: false });
  assert.deepEqual([status, json.support.state, json.payment], [200, 'ending', null], JSON.stringify(json));
  assert.equal(json.support.endsAt, new Date(member.monthEnds * 1000).toISOString());
  const sub = await subscriptionOf(member);
  assert.deepEqual([sub.status, sub.cancel_at_period_end], ['active', true]);

  assert.equal((await support(member, { ending: false })).json.support.state, 'active');
  const resumed = await subscriptionOf(member);
  assert.deepEqual([resumed.cancel_at_period_end, resumed.cancel_at], [false, null]);
});

test('cancelling in the first 14 days ends it at once and refunds it all, whatever they’ve changed it to', { skip }, async () => {
  const member = await join('first', 499);
  assert.equal((await support(member, { amountPence: 1000 })).json.support.refundable, true);
  const wrongWords = await support(member, { ending: true, now: false });
  assert.deepEqual([wrongWords.status, wrongWords.json.code], [409, 'ends_now_refund']);

  assert.deepEqual(await support(member, { ending: true, now: true, refund: true }), { status: 200, json: { support: null, payment: 'refunded' } });
  assert.equal((await subscriptionOf(member)).status, 'canceled');
  const [charge, ...others] = await chargesOf(member);
  assert.deepEqual([charge.amount, charge.amount_refunded, others.length], [499, 499, 0]);
  assert.equal(await hasBadge(member), false);
});

test('stopped at Stripe in the first 14 days, now or for the end of the month: the messages end it and refund it, once', { skip: skipMessages }, async () => {
  for (const later of [true, false]) {
    const member = await join(later ? 'firstlater' : 'firstnow', 499);
    if (later) {
      await stripe.subscriptions.update(member.sub.id, { cancel_at_period_end: true });
      const updated = await stripeEvent(member, 'customer.subscription.updated');
      assert.ok('cancel_at_period_end' in updated.data.previous_attributes, 'how we know it’s news');
      await send(updated);
    } else {
      await stripe.subscriptions.cancel(member.sub.id);
    }
    const deleted = await stripeEvent(member, 'customer.subscription.deleted');
    for (const event of [deleted, deleted]) assert.deepEqual(await send(event), [200, 'refunded']);
    assert.deepEqual((await chargesOf(member)).map((charge) => charge.amount_refunded), [499]);
  }
});

test('the full terms, and nothing about them needs signing in', { skip }, async () => {
  const res = await fetch(`${s.baseUrl}/support-the-club/terms?amount=1000`, { redirect: 'manual' });
  assert.equal(res.status, 200);
  const page = await res.text();
  for (const words of ['£10 when you join, then £10 every month', '12 Costhorpe Villas', 'Your first 14 days']) assert.ok(page.includes(words), words);
});

test('cancelling at Stripe: back on our page, it says when it ends', { skip }, async () => {
  const member = await join('portal', 499, { daysAgo: 20 });
  const { status, json } = await member.call('POST', '/api/support/portal');
  assert.equal(status, 200, JSON.stringify(json));
  assert.equal(new URL(json.url).host, 'billing.stripe.com');

  await stripe.subscriptions.update(member.sub.id, { cancel_at_period_end: true });
  assert.ok((await member.page('/support-the-club?back=1')).includes(`It ends on ${dayOf(member.monthEnds)}, and your badge stays until then.`));
  assert.equal(await hasBadge(member), true);

  // A date set in the dashboard is undone another way.
  await stripe.subscriptions.update(member.sub.id, { cancel_at_period_end: false });
  await stripe.subscriptions.update(member.sub.id, { cancel_at: member.monthEnds + 5 * DAY, proration_behavior: 'none' });
  assert.equal((await support(member, { ending: false })).json.support.state, 'active');
  assert.equal((await subscriptionOf(member)).cancel_at, null);
});

test('deleting your own account ends the payments', { skip }, async () => {
  const member = await join('delete', 499);
  await member.page('/support-the-club?thanks=1');
  const { status, json } = await member.call('DELETE', '/api/v1/me', { password: PASSWORD });
  assert.equal((await subscriptionOf(member)).status, 'canceled');
  // The photos go next, which a local copy without Pinstripe's key can't do.
  if (status === 503 && !process.env.PINSTRIPE_MANAGEMENT_TOKEN) assert.match(json.error, /your photos/);
  else assert.equal(status, 200, JSON.stringify(json));
});

// Someone leaving, in full. An admin removes them: payments end the same way as
// when they delete their own account, and it needs nothing from Pinstripe.
async function leave(member) {
  const { cookie } = await webSignIn(s.baseUrl, s.admin.email, s.admin.password);
  const { status, json } = await callAs(cookie)('DELETE', `/api/admin/members/${member.id}`);
  assert.equal(status, 200, JSON.stringify(json));
  assert.equal(await prisma.user.findUnique({ where: { id: member.id } }), null);
}

test('leaving ends the payments, and keeps the customer of someone who’s paid', { skip: skip || noAdmin }, async () => {
  const member = await join('leave', 499);
  await member.page('/support-the-club?thanks=1');
  await leave(member);
  assert.equal((await subscriptionOf(member)).status, 'canceled');
  assert.ok(!(await stripe.customers.retrieve(member.customer)).deleted);
});

test('leaving closes an open form, and deletes the customer of someone who never paid', { skip: skip || noAdmin }, async () => {
  const member = await makeMember('leaveopen');
  const form = await openForm(member, 499);
  await leave(member);
  assert.equal((await stripe.checkout.sessions.retrieve(form)).status, 'expired');
  assert.equal((await stripe.customers.retrieve(member.customer)).deleted, true);
});

test('leaving while the bank is checking a payment stops that payment', { skip: skip || noAdmin }, async () => {
  const member = await makeMember('leavebank');
  await openForm(member, 499);
  await useCard(member, 'pm_card_authenticationRequired');
  const sub = await stripe.subscriptions.create({
    customer: member.customer,
    items: [{ price_data: price(499) }],
    metadata: { userId: member.id, stage },
    payment_behavior: 'allow_incomplete',
    expand: ['latest_invoice.payments']
  });
  const payment = sub.latest_invoice.payments.data[0].payment.payment_intent;
  assert.deepEqual([sub.status, (await stripe.paymentIntents.retrieve(payment)).status], ['incomplete', 'requires_action']);
  await leave(member);
  assert.equal((await stripe.paymentIntents.retrieve(payment)).status, 'canceled');
});

test('a customer deleted at Stripe: they can join again', { skip }, async () => {
  const member = await join('again', 499);
  await stripe.customers.del(member.customer);
  await member.page('/support-the-club?back=1');
  assert.equal((await rowOf(member)).status, 'canceled');
  const { customer } = member;
  await openForm(member, 499);
  assert.notEqual(member.customer, customer);
});

test('Stripe’s messages alone keep us right, repeated and out of order', { skip: skipMessages || noAdmin }, async () => {
  const member = await join('messages', 499, { daysAgo: 20 });
  const created = await stripeEvent(member, 'customer.subscription.created');
  assert.equal((await send(created, 'whsec_made_up'))[0], 400, 'a bad signature');
  assert.deepEqual(await send(created), [200, 'synced']);
  assert.equal(await hasBadge(member), true);

  await stripe.subscriptions.update(member.sub.id, {
    items: [{ id: member.sub.items.data[0].id, price_data: price(750) }],
    proration_behavior: 'none'
  });
  const updated = await stripeEvent(member, 'customer.subscription.updated');
  // The oldest last: what it says is out of date, and isn't believed.
  for (const event of [updated, updated, created]) assert.deepEqual(await send(event), [200, 'synced']);
  assert.equal((await rowOf(member)).amountPence, 750);

  await stripe.subscriptions.cancel(member.sub.id);
  const deleted = await stripeEvent(member, 'customer.subscription.deleted');
  for (const event of [deleted, created, deleted, updated]) {
    assert.deepEqual(await send(event), [200, 'synced']);
    assert.equal((await rowOf(member)).status, 'canceled');
  }
  assert.equal(await hasBadge(member), false);

  // Late messages about someone who has gone.
  await leave(member);
  for (const event of [updated, deleted]) assert.deepEqual(await send(event), [200, 'ignored']);
});

// What the site writes on a subscription it cancels in a renewal's first hour
// (lib/support/renewal.js).
const NOTE = 'Cancelled on the website before this month’s payment was taken';

test('the hour after a renewal: cancelling or leaving stops the payment, and one that still goes through is refunded', { skip: skipMessages || noAdmin }, async () => {
  const [clock, second] = [await newClock(), await newClock()];
  const cancels = await joinOnClock(clock, 'hour');
  const late = await joinOnClock(clock, 'hourlate');
  const leaves = await joinOnClock(clock, 'hourleave');
  const begun = await joinOnClock(second, 'hourbegun');
  await Promise.all([moveClock(clock, cancels.monthEnds + 5 * 60), moveClock(second, begun.monthEnds + 5 * 60)]);
  const renewals = new Map();
  for (const member of [cancels, late, leaves, begun]) {
    const [renewal] = await invoicesOf(member);
    assert.deepEqual([renewal.billing_reason, renewal.status], ['subscription_cycle', 'draft']);
    renewals.set(member, renewal.id);
  }

  const wrongWords = await support(cancels, { ending: true, now: false });
  assert.deepEqual([wrongWords.status, wrongWords.json.code], [409, 'ends_now_renewal']);
  const stopped = { status: 200, json: { support: null, payment: 'stopped' } };
  assert.deepEqual(await support(cancels, { ending: true, now: true }), stopped);

  await leave(leaves);

  // Stripe is about to take this one.
  await stripe.invoices.finalizeInvoice(renewals.get(begun));
  assert.deepEqual(await support(begun, { ending: true, now: true }), stopped);
  await assert.rejects(stripe.invoices.pay(renewals.get(begun)), { type: 'StripeInvalidRequestError' });

  // It goes through just after the site's cancel, before the site can void it.
  await stripe.invoices.finalizeInvoice(renewals.get(late));
  await stripe.subscriptions.cancel(late.sub.id, { invoice_now: false, prorate: false, cancellation_details: { comment: NOTE } });
  assert.equal((await stripe.invoices.pay(renewals.get(late))).status, 'paid');
  const paid = await stripeEvent(late, 'invoice.paid', (invoice) => invoice.id === renewals.get(late));
  for (const event of [paid, paid, await stripeEvent(late, 'customer.subscription.deleted')]) assert.deepEqual(await send(event), [200, 'refunded']);
  const [taken, first] = await chargesOf(late);
  assert.deepEqual([taken.amount_refunded, first.amount_refunded], [499, 0]);

  await Promise.all([moveClock(clock, cancels.monthEnds + 3 * DAY), moveClock(second, begun.monthEnds + 3 * DAY)]);
  for (const member of [cancels, leaves]) await nothingTaken(member, 'draft');
  await nothingTaken(begun, 'void');
});

// Their renewal fails, and then their card works again. Stripe goes on trying
// for some seconds after a cancel, so nothing here waits before moving the clock.
async function failsOnClock(clock, words) {
  const failing = [];
  for (const word of words) failing.push(await joinOnClock(clock, word));
  for (const member of failing) await useCard(member, 'pm_card_chargeCustomerFail');
  await moveClock(clock, failing[0].monthEnds + 2 * HOUR);
  for (const member of failing) {
    assert.deepEqual((await invoicesOf(member)).map((invoice) => invoice.status), ['open', 'paid']);
    await useCard(member, 'pm_card_visa');
  }
  return failing;
}

test('a renewal whose card fails: still a supporter, and cancelling ends it at once, with nothing left to pay', { skip }, async () => {
  const clock = await newClock();
  const [member] = await failsOnClock(clock, ['fails']);
  assert.ok((await member.page('/support-the-club?back=1')).includes('Your last payment didn’t go through.'));
  assert.equal(await hasBadge(member), true);

  const wrongWords = await support(member, { ending: true, now: false });
  assert.deepEqual([wrongWords.status, wrongWords.json.code], [409, 'ends_now_failed']);
  assert.deepEqual(await support(member, { ending: true, now: true }), { status: 200, json: { support: null, payment: null } });
  await moveClock(clock, member.monthEnds + 20 * DAY);
  await nothingTaken(member, 'void');
  assert.equal(await hasBadge(member), false);
});

test('a renewal whose card fails, and the account is removed: nothing left to pay', { skip: skip || noAdmin }, async () => {
  const clock = await newClock();
  const [member] = await failsOnClock(clock, ['failsleave']);
  await leave(member);
  await moveClock(clock, member.monthEnds + 20 * DAY);
  await nothingTaken(member, 'void');
});

test('a renewal whose card fails, and it’s ended at Stripe: the message leaves nothing to pay', { skip: skipMessages || noAdmin }, async () => {
  const [stays, left] = await failsOnClock(await newClock(), ['failsstripe', 'failsgone']);
  for (const member of [stays, left]) await stripe.subscriptions.cancel(member.sub.id);
  await leave(left);
  for (const [member, result] of [[stays, 'synced'], [left, 'ignored']]) {
    // The deployed dev site hears of it too, and may have got there first.
    assert.ok(['open', 'void'].includes((await invoicesOf(member))[0].status));
    const deleted = await stripeEvent(member, 'customer.subscription.deleted');
    for (const event of [deleted, deleted]) assert.deepEqual(await send(event), [200, result]);
    await nothingTaken(member, 'void');
  }
});
