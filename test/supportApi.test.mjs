// The website's calls for supporting the club, and the one Stripe makes
// (app/api/support): who may use them, what they answer, and what our row says
// afterwards. Stripe is the stand-in from helpers/site.mjs; only the check of
// its signature is real, with a made-up secret.
import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import Stripe from 'stripe';
import { appToken, call, cookie, db, load, reset, stripe, stripeError, workerEnv } from './helpers/site.mjs';

Object.assign(process.env, {
  NEXTAUTH_URL: 'https://dev.manchestergents.com',
  STRIPE_SECRET_KEY: 'sk_test_x',
  STRIPE_PUBLISHABLE_KEY: 'pk_test_x',
  STRIPE_WEBHOOK_SECRET: 'whsec_madeup',
  STRIPE_PRODUCT_ID: 'prod_club'
});
// Rate limits only count on Workers.
Object.defineProperty(globalThis.navigator, 'userAgent', { value: 'Cloudflare-Workers' });

const { POST, PATCH } = await load('app/api/support/route.js');
const { POST: PORTAL } = await load('app/api/support/portal/route.js');
const { POST: WEBHOOK } = await load('app/api/support/webhook/route.js');

const JAN14 = Date.UTC(2027, 0, 14) / 1000;
const FEB14 = Date.UTC(2027, 1, 14) / 1000;
const sub = (extra) => ({
  id: 'sub_1',
  customer: 'cus_cal',
  status: 'active',
  start_date: JAN14,
  cancel_at: null,
  cancel_at_period_end: false,
  metadata: { userId: 'cal', stage: 'dev' },
  items: { data: [{ id: 'si_1', current_period_end: FEB14, price: { unit_amount: 750 } }] },
  ...extra
});
const VIEW = { state: 'active', amountPence: 750, since: '2027-01-14T00:00:00.000Z', nextPayment: '2027-02-14T00:00:00.000Z', endsAt: null, shown: true };
const LIVE = { subscriptionId: 'sub_1', status: 'active', amountPence: 750, since: new Date(JAN14 * 1000), paidUntil: new Date(FEB14 * 1000), endsAt: null };

// The three calls the page makes, each as it would send it.
const join = (body = { amountPence: 750 }, options) => call(POST, { body, ...options });
const change = (body = { amountPence: 1000 }, options) => call(PATCH, { method: 'PATCH', body, ...options });
const manage = (options) => call(PORTAL, options);
const CALLS = { join: (options) => join(undefined, options), change: (options) => change(undefined, options), manage };

let cal;
const signIn = (emailVerified = true) => {
  cookie.session = { user: { id: 'cal', role: 'MEMBER', emailVerified } };
};
const supporter = async () => {
  stripe.subscriptions.rows.push(sub());
  await db.supporter.create({ data: { userId: 'cal', stripeCustomerId: 'cus_cal', ...LIVE } });
};
const without = async (setting, work) => {
  const value = process.env[setting];
  delete process.env[setting];
  try {
    return await work();
  } finally {
    process.env[setting] = value;
  }
};
const logged = (mock) => mock.mock.calls.map((c) => c.arguments.map((a) => (a instanceof Error ? `${a.stack} ${JSON.stringify(a)}` : String(a))).join(' ')).join('\n');

beforeEach(async () => {
  reset();
  cal = await db.user.create({ data: { id: 'cal', email: 'cal@example.com', emailVerifiedAt: new Date(), betaApprovedAt: new Date() } });
});

// The page's calls

test('signed out: 401; signed in through the app: 404; support off: 404', async () => {
  await supporter();
  for (const [name, ask] of Object.entries(CALLS)) {
    cookie.session = null;
    assert.equal((await ask()).status, 401, name);

    for (const emailVerifiedAt of [new Date(), null]) {
      cal.emailVerifiedAt = emailVerifiedAt;
      const app = await ask({ token: await appToken(cal) });
      assert.deepEqual([app.status, app.json], [404, { error: 'Not found.' }], name);
    }

    signIn();
    const off = await without('STRIPE_PRODUCT_ID', ask);
    assert.deepEqual([off.status, off.json], [404, { error: 'Not found.' }], name);
  }
  assert.deepEqual(stripe.calls, []);
});

test('joining: what Stripe’s form needs, for the member who’s signed in', async () => {
  signIn();
  const { status, json, headers } = await join();
  assert.deepEqual([status, json], [200, { clientSecret: 'cs_1_secret_madeup' }]);
  assert.equal(headers.get('cache-control'), 'no-store');
  assert.deepEqual(stripe.calls[0][1], { email: 'cal@example.com', metadata: { userId: 'cal', stage: 'dev' } });
  const [, page] = stripe.calls.at(-1);
  assert.equal(page.line_items[0].price_data.unit_amount, 750);
  assert.equal(db.supporter.rows[0].stripeCustomerId, 'cus_1');
});

test('joining when already a supporter: 409, in the service’s words', async () => {
  signIn();
  await supporter();
  const { status, json } = await join();
  assert.deepEqual([status, json], [409, { error: 'You’re already a supporter.', code: 'already_supporter' }]);
});

test('joining with an account that has just gone: 401', async () => {
  signIn();
  db.user.rows.length = 0;
  assert.equal((await join()).status, 401);
  assert.deepEqual(stripe.calls, []);
});

test('joining too often: 429, counted for each member', async () => {
  signIn();
  const keys = [];
  workerEnv.RL_UPLOAD = { limit: async ({ key }) => ({ success: keys.push(key) < 2 }) };
  assert.equal((await join()).status, 200);
  stripe.calls.length = 0;
  assert.equal((await join()).status, 429);
  assert.deepEqual(keys, ['RL_UPLOAD:only:support:cal', 'RL_UPLOAD:only:support:cal']);
  assert.deepEqual(stripe.calls, []);
});

test('an unconfirmed email can’t join, but a supporter with one can still change, hide and manage', async () => {
  signIn(false);
  const refused = await join();
  assert.deepEqual([refused.status, refused.json.code], [403, 'email_unverified']);
  assert.deepEqual(stripe.calls, []);

  await supporter();
  assert.deepEqual((await change()).json, { support: { ...VIEW, amountPence: 1000 } });
  assert.equal(db.supporter.rows[0].amountPence, 1000);
  assert.deepEqual((await change({ shown: false })).json, { support: { ...VIEW, amountPence: 1000, shown: false } });
  assert.equal(db.supporter.rows[0].shown, false);
  const portal = await manage();
  assert.deepEqual([portal.status, portal.json], [200, { url: 'https://billing.stripe.test/cus_cal' }]);
});

test('bad amounts: 400 with words', async () => {
  signIn();
  await supporter();
  for (const amountPence of [199, 10001, 499.5, '499', null]) {
    for (const ask of [join, change]) {
      const { status, json } = await ask({ amountPence });
      assert.deepEqual([status, json], [400, { error: 'Enter an amount from £2 to £100, like 6 or 7.50.', code: 'bad_amount' }], `${amountPence}`);
    }
  }
  for (const body of [undefined, null, {}]) assert.equal((await call(POST, { body })).status, 400);
  assert.deepEqual(stripe.calls, []);
});

test('changing takes an amount or whether to show the badge, one at a time', async () => {
  signIn();
  await supporter();
  for (const body of [undefined, null, {}, [], 'shown', { amountPence: 1000, shown: false }, { shown: 'false' }, { shown: null }, { shown: false, userId: 'bob' }, { status: 'active' }]) {
    const { status } = await call(PATCH, { method: 'PATCH', body });
    assert.equal(status, 400, JSON.stringify(body));
  }
  assert.deepEqual(stripe.calls, []);
  assert.equal(db.supporter.rows[0].shown, true);
});

test('changing or managing without being a supporter: 409', async () => {
  signIn();
  for (const ask of [change, () => change({ shown: false }), manage]) {
    const { status, json } = await ask();
    assert.deepEqual([status, json], [409, { error: 'You’re not a supporter at the moment.', code: 'not_supporter' }]);
  }
  assert.deepEqual(stripe.calls, []);
});

test('Stripe down: 503 in our words, with nothing of Stripe’s in the reply, or anything private in the log', async (t) => {
  const errors = t.mock.method(console, 'error', () => {});
  signIn();
  await supporter();
  for (const error of [
    stripeError('StripeConnectionError', { message: 'An error occurred with our connection to Stripe.' }),
    stripeError('StripeAuthenticationError', { message: 'Invalid API Key provided: sk_test_x', raw: { key: 'sk_test_x' } }),
    stripeError('StripeInvalidRequestError', { code: 'email_invalid', requestId: 'req_1', message: 'Invalid email address: cal@example.com' })
  ]) {
    stripe.fail = error;
    for (const [name, ask] of Object.entries(CALLS)) {
      errors.mock.resetCalls();
      const { status, json, headers } = await ask();
      assert.deepEqual([status, json], [503, { error: 'Couldn’t reach Stripe just now. Please try again.' }], name);
      assert.equal(headers.get('cache-control'), 'no-store');
      assert.equal(errors.mock.callCount(), 1);
      const line = logged(errors);
      assert.ok(line.includes(error.type), line);
      assert.doesNotMatch(line, /sk_test_x|cal@example\.com/);
    }
  }
  assert.match(logged(errors), /email_invalid.*req_1/);
});

test('our own fault isn’t blamed on Stripe', async (t) => {
  t.mock.method(console, 'error', () => {});
  signIn();
  const find = t.mock.method(db.supporter, 'findUnique', async () => { throw new Error('column does not exist'); });
  for (const ask of Object.values(CALLS)) {
    const { status, json } = await ask();
    assert.deepEqual([status, json], [500, { error: 'Something went wrong.' }]);
  }
  find.mock.mockImplementation(async () => { throw Object.assign(new Error('Can’t reach the database'), { code: 'P1001' }); });
  const { status, json } = await manage();
  assert.deepEqual([status, json.maintenance], [503, true]);
});

// Stripe's messages

const event = (object, type = 'customer.subscription.updated') => ({ id: 'evt_1', object: 'event', type, data: { object } });
async function deliver(message, { secret = 'whsec_madeup', signature } = {}) {
  signature ??= await Stripe.webhooks.generateTestHeaderStringAsync({ payload: JSON.stringify(message), secret });
  return call(WEBHOOK, { body: message, headers: signature ? { 'stripe-signature': signature } : {} });
}

test('a signed message: the row says what Stripe says now', async () => {
  await db.supporter.create({ data: { userId: 'cal', stripeCustomerId: 'cus_cal' } });
  stripe.subscriptions.rows.push(sub());
  const { status, json } = await deliver(event({ id: 'cs_1', customer: 'cus_cal' }, 'checkout.session.completed'));
  assert.deepEqual([status, json], [200, { result: 'synced' }]);
  const { subscriptionId, status: state, amountPence, since, paidUntil, endsAt } = db.supporter.rows[0];
  assert.deepEqual({ subscriptionId, status: state, amountPence, since, paidUntil, endsAt }, LIVE);
});

test('a bad or missing signature: 400, nothing read or changed', async (t) => {
  const errors = t.mock.method(console, 'error', () => {});
  await supporter();
  const reads = [t.mock.method(db.supporter, 'findUnique'), t.mock.method(db.user, 'findUnique')];
  const before = structuredClone(db.supporter.rows);
  const gone = event(sub({ status: 'canceled', metadata: { userId: 'nobody', stage: 'dev' } }), 'customer.subscription.deleted');
  for (const how of [{ secret: 'whsec_other' }, { signature: '' }, { signature: 't=1,v1=abc' }]) {
    assert.equal((await deliver(gone, how)).status, 400, JSON.stringify(how));
  }
  for (const read of reads) assert.equal(read.mock.callCount(), 0);
  assert.deepEqual(stripe.calls, []);
  assert.deepEqual(db.supporter.rows, before);
  assert.doesNotMatch(logged(errors), /cus_cal/, 'the message isn’t logged');
});

test('support off: Stripe’s messages get 404, signed or not', async () => {
  await supporter();
  await without('STRIPE_PRODUCT_ID', async () => {
    assert.equal((await deliver(event(sub()))).status, 404);
    assert.equal((await deliver(event(sub()), { signature: '' })).status, 404);
  });
  assert.deepEqual(stripe.calls, []);
});

test('the same message twice, or an old one after a new one: the row ends up as Stripe says now', async () => {
  await supporter();
  const old = event(sub());
  Object.assign(stripe.subscriptions.rows[0], { status: 'past_due', cancel_at: FEB14 });
  const now = event(sub({ status: 'past_due', cancel_at: FEB14 }));
  for (const message of [now, now, old]) {
    assert.equal((await deliver(message)).status, 200);
    const { status, endsAt } = db.supporter.rows[0];
    assert.deepEqual([status, endsAt], ['past_due', new Date(FEB14 * 1000)]);
  }
  assert.equal(db.supporter.rows.length, 1);
});

test('another copy’s member: ignored', async () => {
  stripe.subscriptions.rows.push(sub());
  const { status, json } = await deliver(event(sub({ metadata: { userId: 'nobody', stage: 'uat' } })));
  assert.deepEqual([status, json], [200, { result: 'ignored' }]);
  assert.deepEqual(stripe.calls, []);
});

test('our member, but their account is gone: cancelled at once and logged', async (t) => {
  const errors = t.mock.method(console, 'error', () => {});
  db.user.rows.length = 0;
  stripe.subscriptions.rows.push(sub());
  const { status, json } = await deliver(event(sub()));
  assert.deepEqual([status, json], [200, { result: 'ended' }]);
  assert.deepEqual(stripe.calls.map(([name]) => name), ['subscriptions.list', 'subscriptions.cancel']);
  assert.match(logged(errors), /sub_1/);
});

test('a message we couldn’t act on: 500, so Stripe tries again, and the log says why but not what was in it', async (t) => {
  const errors = t.mock.method(console, 'error', () => {});
  await supporter();
  const message = event(sub({ description: 'private' }));
  stripe.fail = stripeError('StripeAuthenticationError', { message: 'Invalid API Key provided: sk_test_x' });
  assert.equal((await deliver(message)).status, 500);
  assert.match(logged(errors), /evt_1.*StripeAuthenticationError/);
  assert.doesNotMatch(logged(errors), /sk_test_x|private/);

  errors.mock.resetCalls();
  t.mock.method(db.supporter, 'findUnique', async () => { throw new Error('The database is down.'); });
  assert.equal((await deliver(message)).status, 500);
  assert.match(logged(errors), /The database is down/);
  assert.doesNotMatch(logged(errors), /private/);
});
