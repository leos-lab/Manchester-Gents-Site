// Unit tests for supporting the club (npm run test:unit): what's asked of
// Stripe, in what order, and what our row says afterwards. Stripe is the
// stand-in from helpers/site.mjs; nothing here ever reaches the real one.
import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import Stripe from 'stripe';
import { db, load, reset, stripe, stripeError } from './helpers/site.mjs';

Object.assign(process.env, { STRIPE_SECRET_KEY: 'sk_test_madeup', STRIPE_WEBHOOK_SECRET: 'whsec_madeup', STRIPE_PRODUCT_ID: 'prod_club' });

const { SupportError, changeAmount, endSupport, openPortal, setShown, startSupport, syncMember, updateSupporterEmail } = await load('lib/support/service.js');

const JAN14 = Date.UTC(2027, 0, 14) / 1000;
const FEB14 = Date.UTC(2027, 1, 14) / 1000;
const HOUR = 60 * 60 * 1000;
const JAN14_10AM = Date.UTC(2027, 0, 14, 10);
const CAL = { id: 'cal', email: 'cal@example.com' };
const NOT_OPEN = stripeError('StripeInvalidRequestError', { message: 'Only Checkout Sessions with a status in ["open"] can be expired.' });
const DOWN = stripeError('StripeConnectionError', { message: 'An error occurred with our connection to Stripe.' });

function sub({ id = 'sub_1', customer = 'cus_cal', status = 'active', start_date = JAN14, amount = 750, ...extra } = {}) {
  return {
    id,
    customer,
    status,
    start_date,
    cancel_at: null,
    cancel_at_period_end: false,
    items: { data: [{ id: `si_${id}`, current_period_end: FEB14, price: { unit_amount: amount } }] },
    ...extra
  };
}

const atStripe = (...subs) => stripe.subscriptions.rows.push(...subs);
const openPage = (id, status = 'open') => stripe.checkout.sessions.rows.push({ id, customer: 'cus_cal', status, url: `https://checkout.stripe.test/${id}` });

// They pay on their open page just before we close it.
const paysFirst = () => {
  stripe.failOn['checkout.sessions.expire'] = () => {
    stripe.checkout.sessions.rows[0].status = 'complete';
    atStripe(sub());
    return NOT_OPEN;
  };
};

const NOTHING = { subscriptionId: null, status: null, amountPence: null, since: null, paidUntil: null, endsAt: null };
const LIVE = { subscriptionId: 'sub_1', status: 'active', amountPence: 750, since: new Date(JAN14 * 1000), paidUntil: new Date(FEB14 * 1000), endsAt: null };

const member = (extra) => db.supporter.create({ data: { userId: 'cal', stripeCustomerId: 'cus_cal', ...extra } });
// A copy, as the stand-in database changes its rows in place.
const saved = () => {
  assert.ok(db.supporter.rows.length <= 1, 'one row per member');
  const row = db.supporter.rows[0];
  if (!row) return null;
  const { id, createdAt, ...rest } = row;
  return structuredClone(rest);
};
const row = (extra) => ({ userId: 'cal', stripeCustomerId: 'cus_cal', shown: true, checkoutAt: null, ...NOTHING, ...extra });

const names = () => stripe.calls.map(([name]) => name);
const argsOf = (name) => stripe.calls.filter((c) => c[0] === name).map(([, ...args]) => args);
const refused = (status, code) => (error) => {
  assert.ok(error instanceof SupportError, `${error}`);
  assert.deepEqual([error.status, error.code], [status, code]);
  return true;
};

const LIST_PAGES = ['checkout.sessions.list', { customer: 'cus_cal', status: 'open', limit: 100 }];
const LIST_SUBS = ['subscriptions.list', { customer: 'cus_cal', status: 'all', limit: 100 }];
const cancelled = (id) => ['subscriptions.cancel', id, { invoice_now: false, prorate: false }];

beforeEach(reset);

// Joining

test('starting: makes a customer once, then a monthly Checkout for exactly the amount', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: JAN14_10AM });
  assert.deepEqual(await startSupport(CAL, 750), { url: 'https://checkout.stripe.test/cs_1' });

  assert.deepEqual(argsOf('customers.create'), [
    [{ email: 'cal@example.com', metadata: { userId: 'cal', stage: 'prod' } }, { idempotencyKey: `mg-prod-customer-cal-new-${JAN14_10AM / HOUR}` }]
  ]);
  assert.deepEqual(argsOf('checkout.sessions.create'), [
    [
      {
        mode: 'subscription',
        customer: 'cus_1',
        allowed_payment_method_types: ['card'],
        locale: 'en-GB',
        line_items: [{ quantity: 1, price_data: { currency: 'gbp', product: 'prod_club', recurring: { interval: 'month' }, unit_amount: 750 } }],
        subscription_data: { metadata: { userId: 'cal', stage: 'prod' } },
        expires_at: Date.UTC(2027, 0, 14, 10, 31) / 1000,
        success_url: 'https://www.manchestergents.com/support-the-club?thanks=1',
        cancel_url: 'https://www.manchestergents.com/support-the-club'
      }
    ]
  ]);
  assert.deepEqual(saved(), row({ stripeCustomerId: 'cus_1', checkoutAt: new Date('2027-01-14T10:00:00Z') }));

  await startSupport(CAL, 300);
  assert.equal(argsOf('customers.create').length, 1);
  const [, [second]] = argsOf('checkout.sessions.create');
  assert.equal(second.customer, 'cus_1');
  assert.equal(second.line_items[0].price_data.unit_amount, 300);
});

test('starting again after a failure: the same key within the hour, a new one in the next', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: JAN14_10AM });
  stripe.failOn['customers.create'] = DOWN;
  for (const wait of [0, HOUR - 1, 1]) {
    t.mock.timers.tick(wait);
    await assert.rejects(startSupport(CAL, 750), (error) => error === DOWN);
  }
  const [first, sameHour, nextHour] = argsOf('customers.create').map(([, { idempotencyKey }]) => idempotencyKey);
  assert.equal(sameHour, first);
  assert.notEqual(nextHour, first);
});

test('starting twice: the first Stripe page is closed before the second opens', async () => {
  await startSupport(CAL, 750);
  stripe.calls.length = 0;
  await startSupport(CAL, 1000);
  assert.deepEqual(names(), ['checkout.sessions.list', 'checkout.sessions.expire', 'subscriptions.list', 'checkout.sessions.create']);
  assert.deepEqual(argsOf('checkout.sessions.expire'), [['cs_1']]);
  assert.deepEqual(stripe.checkout.sessions.rows.map((p) => p.status), ['expired', 'open']);
});

test('starting: when they last opened Stripe’s page is saved before it opens', async () => {
  await member();
  let before;
  stripe.failOn['checkout.sessions.create'] = () => {
    before = saved().checkoutAt;
    return DOWN;
  };
  await assert.rejects(startSupport(CAL, 750), (error) => error === DOWN);
  assert.ok(Date.now() - before < 5000, `${before}`);
  assert.deepEqual(argsOf('customers.create'), []);
});

test('starting when already a supporter: 409, no Checkout, and the row is put right when only Stripe knew', async () => {
  for (const [before, status] of [[LIVE, 'active'], [NOTHING, 'active'], [NOTHING, 'past_due']]) {
    reset();
    await member(before);
    atStripe(sub({ status }));
    await assert.rejects(startSupport(CAL, 300), (error) => {
      assert.equal(error.message, 'You’re already a supporter.');
      return refused(409, 'already_supporter')(error);
    });
    assert.deepEqual(argsOf('checkout.sessions.create'), []);
    assert.deepEqual(saved(), row({ ...LIVE, status }));
  }
});

test('starting while they pay on the first page: the payment is seen, no second Checkout', async () => {
  await member();
  openPage('cs_paid');
  paysFirst();
  await assert.rejects(startSupport(CAL, 750), refused(409, 'already_supporter'));
  assert.deepEqual(argsOf('checkout.sessions.create'), []);
  assert.deepEqual(saved(), row(LIVE));
});

test('starting: a page that couldn’t be closed stops a second from opening', async () => {
  await member();
  openPage('cs_open');
  stripe.failOn['checkout.sessions.expire'] = DOWN;
  await assert.rejects(startSupport(CAL, 750), (error) => error === DOWN);
  assert.deepEqual(names(), ['checkout.sessions.list', 'checkout.sessions.expire']);
});

test('starting again after an earlier run ended', async () => {
  await member({ ...LIVE, status: 'canceled' });
  atStripe(sub({ status: 'canceled' }));
  assert.deepEqual(await startSupport(CAL, 750), { url: 'https://checkout.stripe.test/cs_1' });
});

test('the customer was deleted in Stripe: a new one is made and saved', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: JAN14_10AM });
  await member({ ...LIVE, shown: false });
  stripe.deleted.add('cus_cal');
  assert.deepEqual(await startSupport(CAL, 750), { url: 'https://checkout.stripe.test/cs_1' });
  assert.deepEqual(argsOf('customers.create'), [
    [{ email: 'cal@example.com', metadata: { userId: 'cal', stage: 'prod' } }, { idempotencyKey: `mg-prod-customer-cal-cus_cal-${JAN14_10AM / HOUR}` }]
  ]);
  const { checkoutAt } = saved();
  assert.ok(checkoutAt);
  assert.deepEqual(saved(), row({ stripeCustomerId: 'cus_1', shown: false, checkoutAt }));
});

test('the customer was deleted, and only Checkout says so: one new customer, one more try', async () => {
  await member();
  const gone = stripeError('StripeInvalidRequestError', { code: 'resource_missing', param: 'customer' });
  stripe.failOn['checkout.sessions.create'] = ({ customer }) => customer === 'cus_cal' && gone;
  assert.deepEqual(await startSupport(CAL, 750), { url: 'https://checkout.stripe.test/cs_1' });
  assert.deepEqual(argsOf('checkout.sessions.create').map(([c]) => c.customer), ['cus_cal', 'cus_1']);
  assert.equal(saved().stripeCustomerId, 'cus_1');

  // Still refused with the new one: give up rather than go round again.
  stripe.calls.length = 0;
  stripe.failOn['checkout.sessions.create'] = gone;
  await assert.rejects(startSupport(CAL, 750), (error) => error === gone);
  assert.equal(argsOf('customers.create').length, 1);
  assert.equal(argsOf('checkout.sessions.create').length, 2);
});

test('something else missing at Stripe, like the product, doesn’t cost them their customer', async () => {
  await member();
  const noProduct = stripeError('StripeInvalidRequestError', { code: 'resource_missing', param: 'line_items[0][price_data][product]' });
  stripe.failOn['checkout.sessions.create'] = noProduct;
  await assert.rejects(startSupport(CAL, 750), (error) => error === noProduct);
  assert.deepEqual(argsOf('customers.create'), []);
  assert.equal(saved().stripeCustomerId, 'cus_cal');
});

test('an amount outside £2 to £100, or not whole pence, is refused before Stripe is called', async () => {
  await member(LIVE);
  atStripe(sub());
  for (const amount of [199, 10001, 499.5, '499', NaN, null, undefined]) {
    for (const work of [() => startSupport(CAL, amount), () => changeAmount('cal', amount)]) {
      await assert.rejects(work(), (error) => {
        assert.equal(error.message, 'Enter an amount from £2 to £100, like 6 or 7.50.');
        return refused(400, 'bad_amount')(error);
      });
    }
  }
  assert.deepEqual(stripe.calls, []);
  assert.deepEqual(saved(), row(LIVE));
  for (const amount of [200, 10000]) assert.equal((await changeAmount('cal', amount)).amountPence, amount);
});

// Keeping our copy right

test('sync writes what Stripe says now; twice gives the same row; keeps shown: false', async () => {
  const checkoutAt = new Date('2027-01-14T10:00:00Z');
  await member({ shown: false, checkoutAt });
  atStripe(sub({ status: 'past_due', cancel_at_period_end: true }));
  const wanted = row({ ...LIVE, status: 'past_due', endsAt: new Date(FEB14 * 1000), shown: false, checkoutAt });
  for (let n = 0; n < 2; n += 1) {
    const { status, amountPence } = await syncMember('cal');
    assert.deepEqual([status, amountPence], ['past_due', 750]);
    assert.deepEqual(saved(), wanted);
  }
  assert.deepEqual(stripe.calls, [LIST_SUBS, LIST_SUBS]);
});

test('sync with nothing at Stripe, or no customer there any more, clears the subscription only', async () => {
  const checkoutAt = new Date('2027-01-14T10:00:00Z');
  for (const gone of [false, true]) {
    reset();
    await member({ ...LIVE, shown: false, checkoutAt });
    if (gone) stripe.deleted.add('cus_cal');
    assert.equal((await syncMember('cal')).status, null);
    assert.deepEqual(saved(), row({ shown: false, checkoutAt }));
  }
});

test('sync with no row: null, and Stripe isn’t asked', async () => {
  assert.equal(await syncMember('cal'), null);
  assert.deepEqual(stripe.calls, []);
});

test('sync when Stripe can’t be reached: its own error, row unchanged', async () => {
  await member(LIVE);
  stripe.fail = DOWN;
  await assert.rejects(syncMember('cal'), (error) => error === DOWN);
  assert.deepEqual(saved(), row(LIVE));
});

test('two live subscriptions: the oldest is copied, and both are logged', async (t) => {
  const errors = t.mock.method(console, 'error', () => {});
  await member();
  atStripe(sub({ id: 'sub_2', start_date: FEB14 }), sub(), sub({ id: 'sub_0', status: 'canceled' }));
  await syncMember('cal');
  assert.deepEqual(saved(), row(LIVE));
  assert.equal(errors.mock.callCount(), 1);
  const line = errors.mock.calls[0].arguments.join(' ');
  assert.match(line, /sub_1/);
  assert.match(line, /sub_2/);
  assert.doesNotMatch(line, /sub_0/);
});

// Changing

test('changing the amount: same subscription item, new price, no proration, row from Stripe’s reply', async () => {
  await member({ ...LIVE, amountPence: 499 });
  atStripe(sub());
  assert.deepEqual(await changeAmount('cal', 1000), {
    state: 'active',
    amountPence: 1000,
    since: '2027-01-14T00:00:00.000Z',
    nextPayment: '2027-02-14T00:00:00.000Z',
    endsAt: null,
    shown: true
  });
  const price_data = { currency: 'gbp', product: 'prod_club', recurring: { interval: 'month' }, unit_amount: 1000 };
  assert.deepEqual(stripe.calls, [
    LIST_SUBS,
    ['subscriptions.update', 'sub_1', { items: [{ id: 'si_sub_1', quantity: 1, price_data }], proration_behavior: 'none' }]
  ]);
  assert.deepEqual(saved(), row({ ...LIVE, amountPence: 1000 }));
});

test('changing the amount: what’s saved is what Stripe replied, not what was asked for', async (t) => {
  await member(LIVE);
  atStripe(sub());
  t.mock.method(stripe.subscriptions, 'update', async () => sub({ amount: 900 }));
  assert.equal((await changeAmount('cal', 1000)).amountPence, 900);
  assert.deepEqual(saved(), row({ ...LIVE, amountPence: 900 }));
});

test('changing the amount while it’s ending: 409, nothing sent, even when only Stripe knows', async () => {
  for (const ending of [{ cancel_at_period_end: true }, { cancel_at: FEB14 }]) {
    reset();
    await member(LIVE);
    atStripe(sub(ending));
    await assert.rejects(changeAmount('cal', 1000), refused(409, 'ending'));
    assert.deepEqual(stripe.calls, [LIST_SUBS]);
    assert.deepEqual(saved(), row({ ...LIVE, endsAt: new Date(FEB14 * 1000) }));
  }
});

test('changing the amount when they’ve carried on since our copy was made: allowed', async () => {
  await member({ ...LIVE, endsAt: new Date(FEB14 * 1000) });
  atStripe(sub());
  assert.equal((await changeAmount('cal', 1000)).state, 'active');
});

test('changing the amount without a live subscription: 409, nothing sent', async () => {
  await assert.rejects(changeAmount('cal', 1000), refused(409, 'not_supporter'));
  assert.deepEqual(stripe.calls, []);

  await member(LIVE);
  atStripe(sub({ status: 'canceled' }));
  await assert.rejects(changeAmount('cal', 1000), refused(409, 'not_supporter'));
  assert.deepEqual(stripe.calls, [LIST_SUBS]);
  assert.equal(saved().status, 'canceled');
});

test('changing the amount when Stripe refuses it: its own error, and the old amount stays', async () => {
  await member(LIVE);
  atStripe(sub());
  stripe.failOn['subscriptions.update'] = DOWN;
  await assert.rejects(changeAmount('cal', 1000), (error) => error === DOWN);
  assert.deepEqual(saved(), row(LIVE));
});

// Managing

test('the portal comes back to the support page', async () => {
  await assert.rejects(openPortal('cal'), refused(409, 'not_supporter'));
  assert.deepEqual(stripe.calls, []);

  await member(LIVE);
  assert.deepEqual(await openPortal('cal'), { url: 'https://billing.stripe.test/cus_cal' });
  assert.deepEqual(stripe.calls, [
    ['billingPortal.sessions.create', { customer: 'cus_cal', return_url: 'https://www.manchestergents.com/support-the-club?back=1' }]
  ]);
});

test('showing or hiding the badge: only our row, never Stripe', async () => {
  await assert.rejects(setShown('cal', false), refused(409, 'not_supporter'));
  await member(LIVE);
  for (const shown of [false, true]) {
    assert.equal((await setShown('cal', shown)).shown, shown);
    assert.deepEqual(saved(), row({ ...LIVE, shown }));
  }
  assert.deepEqual(stripe.calls, []);
});

// Leaving

test('ending: closes open Stripe pages first, then cancels every live subscription now, with no last charge or credit', async () => {
  await member(LIVE);
  openPage('cs_open');
  openPage('cs_done', 'complete');
  const older = { status: 'canceled', start_date: JAN14 - 200 };
  atStripe(
    sub(),
    sub({ id: 'sub_2', status: 'past_due', start_date: FEB14 }),
    sub({ id: 'sub_3', status: 'unpaid', start_date: JAN14 - 100 }),
    sub({ id: 'sub_4', ...older }),
    sub({ id: 'sub_5', ...older, status: 'incomplete_expired' })
  );
  assert.equal(await endSupport('cal'), undefined);
  assert.deepEqual(stripe.calls, [
    LIST_PAGES,
    ['checkout.sessions.expire', 'cs_open'],
    LIST_SUBS,
    cancelled('sub_1'),
    cancelled('sub_2'),
    cancelled('sub_3')
  ]);
  assert.deepEqual(saved(), row({ ...LIVE, subscriptionId: 'sub_2', status: 'canceled', since: new Date(FEB14 * 1000) }));
});

test('ending: never asks Stripe for a member with no row, or with nothing live and no page opened in the last hour', async () => {
  // Even with no key: most members who leave never paid.
  const key = process.env.STRIPE_SECRET_KEY;
  delete process.env.STRIPE_SECRET_KEY;
  try {
    await endSupport('cal');
    for (const status of [null, 'canceled', 'incomplete_expired']) {
      for (const checkoutAt of [null, new Date(Date.now() - HOUR - 1000)]) {
        reset();
        await member({ status, checkoutAt });
        await endSupport('cal');
        assert.deepEqual(stripe.calls, [], `${status} ${checkoutAt}`);
        assert.deepEqual(saved(), row({ status, checkoutAt }));
      }
    }
  } finally {
    process.env.STRIPE_SECRET_KEY = key;
  }
});

test('ending: asks Stripe for any other status, or a page opened in the last hour', async () => {
  for (const extra of [
    ...['active', 'past_due', 'unpaid', 'incomplete', 'paused', 'trialing'].map((status) => ({ status })),
    { checkoutAt: new Date(Date.now() - HOUR + 60000) },
    { status: 'canceled', checkoutAt: new Date() }
  ]) {
    reset();
    await member(extra);
    await endSupport('cal');
    assert.deepEqual(stripe.calls, [LIST_PAGES, LIST_SUBS], JSON.stringify(extra));
  }
});

test('ending: someone paying at that moment is still caught', async () => {
  const checkoutAt = new Date();
  await member({ checkoutAt });
  openPage('cs_paid');
  paysFirst();
  await endSupport('cal');
  assert.deepEqual(argsOf('checkout.sessions.retrieve'), [['cs_paid']]);
  assert.deepEqual(argsOf('subscriptions.cancel').map(([id]) => id), ['sub_1']);
  assert.deepEqual(saved(), row({ ...LIVE, status: 'canceled', checkoutAt }));
});

test('ending: Stripe can’t be reached → throws, row unchanged', async () => {
  for (const name of ['checkout.sessions.list', 'checkout.sessions.expire', 'subscriptions.list', 'subscriptions.cancel']) {
    reset();
    await member(LIVE);
    openPage('cs_open');
    atStripe(sub());
    stripe.failOn[name] = DOWN;
    await assert.rejects(endSupport('cal'), (error) => error === DOWN, name);
    assert.equal(names().at(-1), name, 'nothing more is tried');
    assert.deepEqual(saved(), row(LIVE), name);
  }
});

test('ending: one of two couldn’t be cancelled → throws; trying again finishes the job', async (t) => {
  t.mock.method(console, 'error', () => {});
  await member(LIVE);
  atStripe(sub(), sub({ id: 'sub_2', start_date: FEB14 }));
  stripe.failOn['subscriptions.cancel'] = (id) => id === 'sub_2' && DOWN;
  await assert.rejects(endSupport('cal'), (error) => error === DOWN);
  assert.deepEqual(saved(), row(LIVE));

  stripe.failOn = {};
  stripe.calls.length = 0;
  await endSupport('cal');
  assert.deepEqual(argsOf('subscriptions.cancel').map(([id]) => id), ['sub_2']);
  assert.equal(saved().status, 'canceled');
});

test('ending: no Stripe key, but they may be paying → throws rather than pretend', async () => {
  const key = process.env.STRIPE_SECRET_KEY;
  await member(LIVE);
  delete process.env.STRIPE_SECRET_KEY;
  try {
    await assert.rejects(endSupport('cal'), /STRIPE_SECRET_KEY/);
  } finally {
    process.env.STRIPE_SECRET_KEY = key;
  }
  assert.deepEqual(saved(), row(LIVE));
});

test('ending: already gone at Stripe counts as ended', async () => {
  // The whole customer.
  await member({ ...LIVE, shown: false });
  stripe.deleted.add('cus_cal');
  await endSupport('cal');
  assert.deepEqual(saved(), row({ shown: false }));

  // Just the subscription, between our list and our cancel.
  reset();
  await member(LIVE);
  atStripe(sub());
  stripe.failOn['subscriptions.cancel'] = stripeError('StripeInvalidRequestError', { code: 'resource_missing', param: 'id' });
  await endSupport('cal');
  assert.deepEqual(saved(), row({ ...LIVE, status: 'canceled' }));
});

test('a page Stripe refuses to close is only passed over once Stripe says it isn’t open', async () => {
  const works = [() => startSupport(CAL, 750), () => endSupport('cal')];
  for (const work of works) {
    // Still open: someone could yet pay on it.
    reset();
    await member({ ...LIVE, status: 'past_due' });
    openPage('cs_open');
    atStripe(sub());
    stripe.failOn['checkout.sessions.expire'] = NOT_OPEN;
    await assert.rejects(work(), (error) => error === NOT_OPEN);
    assert.deepEqual(names(), ['checkout.sessions.list', 'checkout.sessions.expire', 'checkout.sessions.retrieve']);
    assert.deepEqual(saved(), row({ ...LIVE, status: 'past_due' }));

    // Can't find out.
    stripe.calls.length = 0;
    stripe.failOn['checkout.sessions.retrieve'] = DOWN;
    await assert.rejects(work(), (error) => error === DOWN);
    assert.equal(names().at(-1), 'checkout.sessions.retrieve');
  }
});

// A new email address

test('a new email address goes to Stripe, read from the database', async () => {
  await db.user.create({ data: { id: 'cal', email: 'new@example.com' } });
  await updateSupporterEmail('cal');
  assert.deepEqual(stripe.calls, [], 'no row, nothing to tell');
  await member(LIVE);
  await updateSupporterEmail('cal');
  assert.deepEqual(stripe.calls, [['customers.update', 'cus_cal', { email: 'new@example.com' }]]);
});

test('a new email address Stripe won’t take: logged without the address, never thrown', async (t) => {
  const errors = t.mock.method(console, 'error', () => {});
  await db.user.create({ data: { id: 'cal', email: 'new@example.com' } });
  await member(LIVE);
  stripe.fail = stripeError('StripeInvalidRequestError', { code: 'email_invalid', message: 'Invalid email address: new@example.com' });
  await updateSupporterEmail('cal');
  t.mock.method(db.supporter, 'findUnique', async () => { throw new Error('The database is down.'); });
  await updateSupporterEmail('cal');
  const lines = errors.mock.calls.map((c) => c.arguments.map(String).join(' '));
  assert.equal(lines.length, 2);
  assert.match(lines[0], /cal.*email_invalid/);
  assert.ok(lines.every((line) => !line.includes('new@example.com')));
});

// The stand-in itself

test('the stand-in refuses a name Stripe doesn’t know, like the old payment_method_types', async () => {
  const unknown = (param) => ({ type: 'StripeInvalidRequestError', code: 'parameter_unknown', param });
  await assert.rejects(stripe.checkout.sessions.create({ mode: 'subscription', customer: 'cus_cal', payment_method_types: ['card'] }), unknown('payment_method_types'));
  assert.deepEqual(stripe.checkout.sessions.rows, []);
  // Also when an id comes first.
  atStripe(sub());
  await assert.rejects(stripe.subscriptions.cancel('sub_1', { prorated: false }), unknown('prorated'));
  assert.equal(stripe.subscriptions.rows[0].status, 'active');
});

// The real library, never a real call

test('the real client: needs a key when called, and is set up for Workers', async () => {
  // The "?real" gets past the stand-in.
  const { getStripe } = await import('../lib/support/stripe.js?real');
  const key = process.env.STRIPE_SECRET_KEY;
  delete process.env.STRIPE_SECRET_KEY;
  try {
    assert.throws(() => getStripe(), /STRIPE_SECRET_KEY/);
  } finally {
    process.env.STRIPE_SECRET_KEY = key;
  }
  const client = getStripe();
  assert.equal(client.getApiField('timeout'), 10000);
  assert.equal(client.getApiField('maxNetworkRetries'), 2);
  assert.equal(client.getApiField('httpClient').getClientName(), 'fetch');
});

test('Stripe’s messages: a correctly signed one is read, a wrong signature is refused', async () => {
  const { readEvent } = await load('lib/support/stripeEvent.js');
  const payload = JSON.stringify({ id: 'evt_1', object: 'event', type: 'customer.subscription.updated' });
  const signed = (secret) => Stripe.webhooks.generateTestHeaderStringAsync({ payload, secret });
  assert.deepEqual(await readEvent(payload, await signed('whsec_madeup')), JSON.parse(payload));
  const refusedByStripe = { type: 'StripeSignatureVerificationError' };
  await assert.rejects(readEvent(payload, await signed('whsec_other')), refusedByStripe);
  await assert.rejects(readEvent(`${payload} `, await signed('whsec_madeup')), refusedByStripe);
  await assert.rejects(readEvent(payload, null), refusedByStripe);
});
