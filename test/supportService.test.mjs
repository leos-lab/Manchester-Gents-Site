// Unit tests for supporting the club (npm run test:unit): what's asked of
// Stripe, in what order, and what our row says afterwards. Stripe is the
// stand-in from helpers/site.mjs; nothing here ever reaches the real one.
import { beforeEach, mock, test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import Stripe from 'stripe';
import { alerts, db, load, reset, stripe, stripeError } from './helpers/site.mjs';

// Past everyone's first 14 days, when cancelling is a refund
// (supportFirstDays.test.mjs).
const NOW = Date.UTC(2027, 1, 5, 10);
const MARCH = Date.UTC(2027, 2, 5); // also past the first 14 days of a second one
mock.timers.enable({ apis: ['Date'], now: NOW });

Object.assign(process.env, { STRIPE_SECRET_KEY: 'sk_test_madeup', STRIPE_WEBHOOK_SECRET: 'whsec_madeup', STRIPE_PRODUCT_ID: 'prod_club' });

const { SupportError, cancelSupport, changeAmount, endSupport, openPortal, resumeSupport, setShown, startSupport, updateSupporterEmail } =
  await load('lib/support/service.js');
const { UnknownCustomerError, syncMember } = await load('lib/support/rows.js');
const { handleEvent } = await load('lib/support/messages.js');
const { payNote } = await load('lib/support/terms.js');

const JAN14 = Date.UTC(2027, 0, 14) / 1000;
const FEB14 = Date.UTC(2027, 1, 14) / 1000;
const HOUR = 60 * 60 * 1000;
const JAN14_10AM = Date.UTC(2027, 0, 14, 10);
const CAL = { id: 'cal', email: 'cal@example.com' };
const CAL_HASH = createHash('sha256').update(CAL.email).digest('hex');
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
const openPage = (id, status = 'open') => stripe.checkout.sessions.rows.push({ id, customer: 'cus_cal', status });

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
const RETRIEVE = ['customers.retrieve', 'cus_cal'];
const EVER_PAID = ['invoices.list', { customer: 'cus_cal', status: 'paid', limit: 1 }];
const LEFT_TO_PAY = (id) => ['invoices.list', { subscription: id, status: 'open', limit: 100 }];
// And then what it leaves unpaid.
const cancelled = (id) => [['subscriptions.cancel', id, { invoice_now: false, prorate: false }], LEFT_TO_PAY(id)];

const paidAtStripe = (customer = 'cus_cal') => stripe.invoices.rows.push({ id: `in_${customer}`, customer, status: 'paid' });
const lines = (errors) => errors.mock.calls.map((c) => c.arguments.map(String).join(' ')).join('\n');

beforeEach(() => {
  reset();
  mock.timers.setTime(NOW);
});

// Joining

test('starting: makes a customer once, then a monthly Checkout for exactly the amount', async (t) => {
  mock.timers.setTime(JAN14_10AM);
  assert.deepEqual(await startSupport(CAL, 750), { clientSecret: 'cs_1_secret_madeup' });

  assert.deepEqual(argsOf('customers.create'), [
    [{ email: 'cal@example.com', metadata: { userId: 'cal', stage: 'prod' } }, { idempotencyKey: `mg-prod-customer-cal-new-${CAL_HASH}-${JAN14_10AM / HOUR}` }]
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
        custom_text: { submit: { message: payNote(750, 'https://www.manchestergents.com/support-the-club/terms?amount=750') } },
        expires_at: Date.UTC(2027, 0, 14, 10, 31) / 1000,
        ui_mode: 'embedded_page',
        redirect_on_completion: 'if_required',
        return_url: 'https://www.manchestergents.com/support-the-club?thanks=1',
        branding_settings: { display_name: 'Manchester Gents', background_color: '#f7f4ed', button_color: '#ffd460', font_family: 'inter', border_style: 'pill' }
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
  mock.timers.setTime(JAN14_10AM);
  stripe.failOn['customers.create'] = DOWN;
  for (const wait of [0, HOUR - 1, 1]) {
    mock.timers.tick(wait);
    await assert.rejects(startSupport(CAL, 750), (error) => error === DOWN);
  }
  const [first, sameHour, nextHour] = argsOf('customers.create').map(([, { idempotencyKey }]) => idempotencyKey);
  assert.equal(sameHour, first);
  assert.notEqual(nextHour, first);
});

test('joining twice at once makes one customer; again with a new address in the same hour, their row gone: another, not an error', async (t) => {
  mock.timers.setTime(JAN14_10AM);
  await Promise.all([startSupport(CAL, 750), startSupport(CAL, 750)]);
  assert.equal(argsOf('customers.create').length, 2);
  assert.equal(saved().stripeCustomerId, 'cus_1');

  db.supporter.rows.length = 0;
  await startSupport({ ...CAL, email: 'new@example.com' }, 750);
  assert.equal(saved().stripeCustomerId, 'cus_2');
  for (const [, { idempotencyKey }] of argsOf('customers.create')) assert.doesNotMatch(idempotencyKey, /@|example/);
});

test('starting twice: the first Stripe page is closed before the second opens', async () => {
  await startSupport(CAL, 750);
  stripe.calls.length = 0;
  await startSupport(CAL, 1000);
  assert.deepEqual(names(), ['checkout.sessions.list', 'checkout.sessions.expire', 'subscriptions.list', 'subscriptions.list', 'checkout.sessions.create']);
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
  assert.deepEqual(await startSupport(CAL, 750), { clientSecret: 'cs_1_secret_madeup' });
});

test('the customer was deleted in Stripe: a new one is made and saved', async (t) => {
  mock.timers.setTime(JAN14_10AM);
  await member({ ...LIVE, shown: false });
  stripe.deleted.add('cus_cal');
  assert.deepEqual(await startSupport(CAL, 750), { clientSecret: 'cs_1_secret_madeup' });
  assert.deepEqual(argsOf('customers.create'), [
    [{ email: 'cal@example.com', metadata: { userId: 'cal', stage: 'prod' } }, { idempotencyKey: `mg-prod-customer-cal-cus_cal-${CAL_HASH}-${JAN14_10AM / HOUR}` }]
  ]);
  const { checkoutAt } = saved();
  assert.ok(checkoutAt);
  assert.deepEqual(saved(), row({ stripeCustomerId: 'cus_1', shown: false, checkoutAt }));
});

test('the customer was deleted, and only Checkout says so: one new customer, one more try', async (t) => {
  await member();
  t.mock.method(stripe.customers, 'retrieve', async (id) => ({ id, object: 'customer', ...(id === 'cus_cal' ? { deleted: true } : {}) }));
  const gone = stripeError('StripeInvalidRequestError', { code: 'resource_missing', param: 'customer' });
  stripe.failOn['checkout.sessions.create'] = ({ customer }) => customer === 'cus_cal' && gone;
  assert.deepEqual(await startSupport(CAL, 750), { clientSecret: 'cs_1_secret_madeup' });
  assert.deepEqual(argsOf('checkout.sessions.create').map(([c]) => c.customer), ['cus_cal', 'cus_1']);
  assert.equal(saved().stripeCustomerId, 'cus_1');

  // Still refused with the new one: give up rather than go round again.
  await db.supporter.update({ where: { userId: 'cal' }, data: { stripeCustomerId: 'cus_cal' } });
  stripe.calls.length = 0;
  stripe.failOn['checkout.sessions.create'] = gone;
  await assert.rejects(startSupport(CAL, 750), (error) => error === gone);
  assert.equal(argsOf('customers.create').length, 1);
  assert.equal(argsOf('checkout.sessions.create').length, 2);
  // And one who isn't deleted isn't replaced at all.
  stripe.calls.length = 0;
  await assert.rejects(startSupport(CAL, 750), (error) => error === gone);
  assert.deepEqual(argsOf('customers.create'), []);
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

test('a customer our key doesn’t know isn’t a deleted one: nothing is made, wiped or taken for ended', async (t) => {
  t.mock.method(console, 'error', () => {});
  const unknown = (error) => {
    assert.ok(error instanceof UnknownCustomerError, `${error}`);
    assert.match(error.message, /cus_cal/);
    assert.doesNotMatch(error.message, /sk_/);
    return true;
  };
  for (const work of [() => startSupport(CAL, 750), () => changeAmount('cal', 1000), () => syncMember('cal'), () => endSupport('cal'), () => handleEvent(subMessage())]) {
    reset();
    await member(LIVE);
    stripe.unknown.add('cus_cal');
    await assert.rejects(work(), unknown);
    assert.deepEqual(saved(), row(LIVE));
    assert.deepEqual(names().filter((name) => !/\.(list|retrieve)$/.test(name)), []);
  }
  // Only Checkout says so.
  reset();
  await member();
  stripe.failOn['checkout.sessions.create'] = () => {
    stripe.unknown.add('cus_cal');
    return stripeError('StripeInvalidRequestError', { code: 'resource_missing', param: 'customer' });
  };
  await assert.rejects(startSupport(CAL, 750), unknown);
  assert.deepEqual(argsOf('customers.create'), []);

  // A message about a new customer, while the row's own can't be found.
  reset();
  await joined();
  await member(LIVE);
  stripe.unknown.add('cus_cal');
  atStripe(sub({ id: 'sub_2', customer: 'cus_new' }));
  await assert.rejects(handleEvent(subMessage({ id: 'sub_2', customer: 'cus_new' })), unknown);
  assert.deepEqual(saved(), row(LIVE));
});

test('Stripe says a customer is missing, then finds them, or can’t be asked: its own error, and the row stays', async () => {
  const missing = stripeError('StripeInvalidRequestError', { code: 'resource_missing', param: 'customer' });
  await member(LIVE);
  stripe.failOn['subscriptions.list'] = missing;
  await assert.rejects(syncMember('cal'), (error) => error === missing);
  stripe.failOn['customers.retrieve'] = DOWN;
  await assert.rejects(syncMember('cal'), (error) => error === DOWN);
  assert.deepEqual(saved(), row(LIVE));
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
  assert.deepEqual(stripe.calls, [LIST_SUBS, LIST_SUBS, LIST_SUBS, LIST_SUBS]); // each asks again once it has written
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
    refundable: false,
    shown: true
  });
  const price_data = { currency: 'gbp', product: 'prod_club', recurring: { interval: 'month' }, unit_amount: 1000 };
  assert.deepEqual(stripe.calls, [
    LIST_SUBS,
    ['subscriptions.update', 'sub_1', { items: [{ id: 'si_sub_1', quantity: 1, price_data }], proration_behavior: 'none' }],
    LIST_SUBS
  ]);
  assert.deepEqual(saved(), row({ ...LIVE, amountPence: 1000 }));
});

test('changing the amount: what’s saved is what Stripe replied, not what was asked for', async (t) => {
  t.mock.method(console, 'error', () => {});
  await member(LIVE);
  atStripe(sub());
  t.mock.method(stripe.subscriptions, 'update', async () => sub({ amount: 900 }));
  // Asking again would put a wrong save right, so here it fails.
  stripe.failOn['subscriptions.list'] = () => stripe.calls.length > 1 && DOWN;
  assert.equal((await changeAmount('cal', 1000)).amountPence, 900);
  assert.deepEqual(saved(), row({ ...LIVE, amountPence: 900 }));
});

test('changing the amount while it’s ending: 409, nothing sent, even when only Stripe knows', async () => {
  for (const ending of [{ cancel_at_period_end: true }, { cancel_at: FEB14 }]) {
    reset();
    await member(LIVE);
    atStripe(sub(ending));
    await assert.rejects(changeAmount('cal', 1000), refused(409, 'ending'));
    assert.deepEqual(stripe.calls, [LIST_SUBS, LIST_SUBS]);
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
  assert.deepEqual(stripe.calls, [LIST_SUBS, LIST_SUBS]);
  assert.equal(saved().status, 'canceled');
});

test('changing the amount when Stripe refuses it: its own error, and the old amount stays', async () => {
  await member(LIVE);
  atStripe(sub());
  stripe.failOn['subscriptions.update'] = DOWN;
  await assert.rejects(changeAmount('cal', 1000), (error) => error === DOWN);
  assert.deepEqual(saved(), row(LIVE));
});

// Cancelling, and changing their mind

const ENDS = new Date(FEB14 * 1000);
const AT_PERIOD_END = { cancel_at_period_end: true, cancel_at: FEB14 }; // Stripe fills in both
const VIEW = { state: 'active', amountPence: 750, since: '2027-01-14T00:00:00.000Z', nextPayment: '2027-02-14T00:00:00.000Z', endsAt: null, refundable: false, shown: true };
const ENDING = { ...VIEW, state: 'ending', nextPayment: null, endsAt: '2027-02-14T00:00:00.000Z' };
const updated = (id, params) => ['subscriptions.update', id, params];
// They agreed to "ends on…", or to "ends today".
const cancelLater = () => cancelSupport('cal', { now: false });
const cancelToday = () => cancelSupport('cal', { now: true });
const LATER = { support: ENDING, payment: null };
const TODAY = { support: null, payment: null };
const LIST_INVOICES = (id) => ['invoices.list', { subscription: id }]; // is a renewal being paid?

test('cancelling: ends with the period they’ve paid for', async () => {
  await member(LIVE);
  atStripe(sub());
  assert.deepEqual(await cancelLater(), LATER);
  assert.deepEqual(stripe.calls, [LIST_SUBS, LIST_INVOICES('sub_1'), updated('sub_1', { cancel_at_period_end: true }), LIST_SUBS]);
  assert.deepEqual(saved(), row({ ...LIVE, endsAt: ENDS }));
});

test('cancelling with a failed payment: ends at once, so Stripe stops trying the card', async () => {
  // Even if it was already going to end: until then Stripe would go on trying.
  for (const extra of [{}, AT_PERIOD_END]) {
    reset();
    await member(LIVE); // only Stripe knows it failed
    atStripe(sub({ status: 'past_due', ...extra }));
    assert.deepEqual(await cancelToday(), TODAY);
    assert.deepEqual(stripe.calls, [LIST_SUBS, ...cancelled('sub_1'), LIST_SUBS]);
    assert.equal(saved().status, 'canceled');
  }
});

test('cancelling covers every live subscription, if there are two', async () => {
  mock.timers.setTime(MARCH);
  await member(LIVE);
  atStripe(sub({ id: 'sub_2', start_date: FEB14 }), sub(), sub({ id: 'sub_0', status: 'canceled' }));
  assert.deepEqual(await cancelLater(), LATER);
  assert.deepEqual(stripe.calls, [LIST_SUBS, LIST_INVOICES('sub_2'), LIST_INVOICES('sub_1'), updated('sub_2', { cancel_at_period_end: true }), updated('sub_1', { cancel_at_period_end: true }), LIST_SUBS]);
  assert.deepEqual(saved(), row({ ...LIVE, endsAt: ENDS }));
});

test('cancelling also ends anything else that could still charge them', async () => {
  await member(LIVE);
  atStripe(sub(), sub({ id: 'sub_2', status: 'past_due' }), sub({ id: 'sub_3', status: 'unpaid' }), sub({ id: 'sub_4', status: 'incomplete' }));
  assert.deepEqual(await cancelLater(), LATER);
  assert.deepEqual(stripe.calls, [LIST_SUBS, LIST_INVOICES('sub_1'), ...cancelled('sub_3'), ...cancelled('sub_4'), ...cancelled('sub_2'), updated('sub_1', { cancel_at_period_end: true }), LIST_SUBS]);
});

test('an older one failing and a newer one paid for: they see the paid one, and cancelling ends both', async (t) => {
  t.mock.method(console, 'error', () => {}); // two live ones are logged
  await member({ ...LIVE, status: 'past_due' });
  atStripe(sub({ status: 'past_due', start_date: JAN14 - 100 }), sub({ id: 'sub_2' }));
  await syncMember('cal');
  assert.deepEqual(saved(), row({ ...LIVE, subscriptionId: 'sub_2' }));
  await assert.rejects(cancelToday(), refused(409, 'ends_later'));
  assert.deepEqual(await cancelLater(), LATER);
  assert.deepEqual(stripe.subscriptions.rows.map((s) => [s.status, s.cancel_at_period_end]), [['canceled', false], ['active', true]]);
});

test('cancelling twice: nothing more is sent, same answer', async () => {
  await member(LIVE);
  atStripe(sub());
  const first = await cancelLater();
  assert.deepEqual(await cancelLater(), first);
  assert.equal(argsOf('subscriptions.update').length, 1);
  assert.deepEqual(argsOf('subscriptions.cancel'), []);

  // Ended in Stripe's dashboard, as a date: nothing to send either.
  reset();
  await member(LIVE);
  atStripe(sub({ cancel_at: FEB14 }));
  assert.deepEqual(await cancelLater(), LATER);
  assert.deepEqual(new Set(names()), new Set(['subscriptions.list', 'invoices.list']));
});

test('cancelling when it’s set to end after more payments: ends with this period instead', async () => {
  await member(LIVE);
  atStripe(sub({ cancel_at: FEB14 + 90 * 24 * 60 * 60 }));
  assert.deepEqual(await cancelLater(), LATER);
  assert.deepEqual(argsOf('subscriptions.update'), [['sub_1', { cancel_at_period_end: true }]]);
});

test('cancelling with nothing live: 409, nothing sent, and the row is put right', async () => {
  for (const cancel of [cancelLater, cancelToday]) await assert.rejects(cancel(), refused(409, 'not_supporter'));
  assert.deepEqual(stripe.calls, []);

  await member(LIVE);
  atStripe(sub({ status: 'canceled' }));
  for (const cancel of [cancelLater, cancelToday]) await assert.rejects(cancel(), refused(409, 'not_supporter'));
  assert.deepEqual(new Set(names()), new Set(['subscriptions.list']));
  assert.deepEqual(saved(), row({ ...LIVE, status: 'canceled' }));
});

test('cancelling: one of two couldn’t be → throws, row unchanged; trying again finishes the job', async () => {
  mock.timers.setTime(MARCH);
  await member(LIVE);
  atStripe(sub(), sub({ id: 'sub_2', start_date: FEB14 }));
  stripe.failOn['subscriptions.update'] = (id) => id === 'sub_2' && DOWN;
  await assert.rejects(cancelLater(), (error) => error === DOWN);
  assert.deepEqual(saved(), row(LIVE));

  stripe.failOn = {};
  stripe.calls.length = 0;
  assert.deepEqual(await cancelLater(), LATER);
  assert.deepEqual(argsOf('subscriptions.update').map(([id]) => id), ['sub_2']);
});

test('cancelling a failed payment and another that could still charge, and one can’t be: trying again finishes the job', async () => {
  for (const status of ['unpaid', 'incomplete']) {
    for (const flip of [false, true]) {
      for (const fails of ['the other one', 'the second call']) {
        reset();
        await member({ ...LIVE, status: 'past_due' });
        const subs = [sub({ status: 'past_due' }), sub({ id: 'sub_2', status })];
        atStripe(...(flip ? subs.reverse() : subs));
        stripe.failOn['subscriptions.cancel'] = (id) => (fails === 'the other one' ? id === 'sub_2' : argsOf('subscriptions.cancel').length > 1) && DOWN;
        await assert.rejects(cancelToday(), (error) => error === DOWN);
        // Still a supporter, even after a message in between, so the page still lets them cancel.
        assert.equal((await syncMember('cal')).status, 'past_due');

        stripe.failOn = {};
        assert.deepEqual(await cancelToday(), TODAY, `${status}, ${fails} failed`);
        assert.deepEqual(stripe.subscriptions.rows.map((s) => s.status), ['canceled', 'canceled']);
      }
    }
  }
});

test('one ending and one renewing: they see the one that renews, changing their mind sends nothing, and cancelling ends it too', async (t) => {
  mock.timers.setTime(MARCH);
  t.mock.method(console, 'error', () => {}); // two live ones are logged
  for (const flip of [false, true]) {
    reset();
    await member({ ...LIVE, endsAt: ENDS });
    const renewing = sub({ id: 'sub_2', start_date: FEB14, amount: 300 });
    const subs = [sub(AT_PERIOD_END), renewing];
    atStripe(...(flip ? subs.reverse() : subs));
    const theirs = { ...LIVE, subscriptionId: 'sub_2', amountPence: 300, since: ENDS };
    const view = { ...VIEW, amountPence: 300, since: '2027-02-14T00:00:00.000Z' };

    await syncMember('cal');
    assert.deepEqual(saved(), row(theirs));
    assert.deepEqual(await resumeSupport('cal'), view);
    assert.deepEqual(argsOf('subscriptions.update'), []);
    assert.deepEqual(saved(), row(theirs));

    assert.deepEqual(await cancelLater(), LATER);
    assert.deepEqual(argsOf('subscriptions.update'), [['sub_2', { cancel_at_period_end: true }]]);
    assert.deepEqual(saved(), row({ ...LIVE, endsAt: ENDS }));

    // Both are ending now: only one starts again.
    assert.deepEqual(await resumeSupport('cal'), VIEW);
    assert.deepEqual(stripe.subscriptions.rows.filter((s) => !s.cancel_at_period_end).map((s) => s.id), ['sub_1']);
  }
});

test('changing their mind clears whichever way Stripe recorded it', async () => {
  for (const [ending, undo] of [
    [AT_PERIOD_END, { cancel_at_period_end: false }],
    [{ cancel_at: FEB14 }, { cancel_at: '' }]
  ]) {
    reset();
    await member({ ...LIVE, endsAt: ENDS });
    atStripe(sub(ending));
    assert.deepEqual(await resumeSupport('cal'), VIEW);
    assert.deepEqual(stripe.calls, [LIST_SUBS, updated('sub_1', undo), LIST_SUBS]);
    assert.deepEqual(saved(), row(LIVE));
  }
});

test('changing their mind with two that are ending: only one goes on, so they don’t pay twice', async () => {
  await member({ ...LIVE, endsAt: ENDS });
  atStripe(sub({ id: 'sub_2', start_date: FEB14, ...AT_PERIOD_END }), sub(AT_PERIOD_END));
  assert.deepEqual(await resumeSupport('cal'), VIEW);
  assert.deepEqual(argsOf('subscriptions.update'), [['sub_1', { cancel_at_period_end: false }]]);
});

test('changing their mind when it isn’t ending: nothing sent; when it’s already over: 409', async () => {
  await assert.rejects(resumeSupport('cal'), refused(409, 'not_supporter'));
  assert.deepEqual(stripe.calls, []);

  await member({ ...LIVE, endsAt: ENDS }); // our copy is behind
  atStripe(sub());
  assert.deepEqual(await resumeSupport('cal'), VIEW);
  assert.deepEqual(stripe.calls, [LIST_SUBS, LIST_SUBS]);
  assert.deepEqual(saved(), row(LIVE));

  stripe.subscriptions.rows[0].status = 'canceled';
  await assert.rejects(resumeSupport('cal'), refused(409, 'not_supporter'));
  assert.deepEqual(argsOf('subscriptions.update'), []);
  assert.equal(saved().status, 'canceled');
});

test('cancelling or changing their mind with Stripe down: its own error, row unchanged', async () => {
  for (const [work, before, atStripeNow, failing] of [
    [cancelLater, LIVE, {}, 'subscriptions.list'],
    [cancelLater, LIVE, {}, 'invoices.list'],
    [cancelLater, LIVE, {}, 'subscriptions.update'],
    [cancelToday, LIVE, { status: 'past_due' }, 'subscriptions.cancel'],
    [resumeSupport, { ...LIVE, endsAt: ENDS }, AT_PERIOD_END, 'subscriptions.list'],
    [resumeSupport, { ...LIVE, endsAt: ENDS }, AT_PERIOD_END, 'subscriptions.update']
  ]) {
    reset();
    await member(before);
    atStripe(sub(atStripeNow));
    stripe.failOn[failing] = DOWN;
    await assert.rejects(work('cal'), (error) => error === DOWN, failing);
    assert.equal(names().at(-1), failing);
    assert.deepEqual(saved(), row(before), failing);
  }
});

test('a change that’s done stays done when asking Stripe again fails: Stripe’s answer to it is the reply', async (t) => {
  const errors = t.mock.method(console, 'error', () => {});
  for (const [work, atStripeNow, reply, wanted] of [
    [cancelLater, {}, LATER, { ...LIVE, endsAt: ENDS }],
    [cancelToday, { status: 'past_due' }, TODAY, { ...LIVE, status: 'canceled' }],
    [() => resumeSupport('cal'), AT_PERIOD_END, VIEW, LIVE],
    [() => changeAmount('cal', 1000), {}, { ...VIEW, amountPence: 1000 }, { ...LIVE, amountPence: 1000 }]
  ]) {
    reset();
    errors.mock.resetCalls();
    await member(LIVE);
    atStripe(sub(atStripeNow));
    stripe.failOn['subscriptions.list'] = () => names().filter((name) => name === 'subscriptions.list').length > 1 && DOWN;
    assert.deepEqual(await work(), reply);
    assert.deepEqual(saved(), row(wanted));
    assert.deepEqual(errors.mock.calls.map((c) => c.arguments), [['Couldn’t check member cal’s support a second time: StripeConnectionError']]);
  }
});

test('Stripe made the change but our database fails: the reply shows what Stripe has', async (t) => {
  const errors = t.mock.method(console, 'error', () => {});
  const { update } = db.supporter;
  t.after(() => { db.supporter.update = update; });
  const down = async () => { throw Object.assign(new Error('Can’t save cal@example.com'), { code: 'P1001' }); };
  for (const [work, atStripeNow, reply] of [
    [() => changeAmount('cal', 1000), {}, { ...VIEW, amountPence: 1000, shown: false }],
    [() => resumeSupport('cal'), AT_PERIOD_END, { ...VIEW, shown: false }],
    [cancelLater, {}, { support: { ...ENDING, shown: false }, payment: null }]
  ]) {
    for (const [breakIt, code] of [[() => { db.supporter.update = down; }, 'P1001'], [() => { db.supporter.rows.length = 0; }, 'P2025']]) {
      reset();
      db.supporter.update = update;
      errors.mock.resetCalls();
      await member({ ...LIVE, shown: false });
      atStripe(sub(atStripeNow));
      stripe.failOn['subscriptions.update'] = breakIt;
      assert.deepEqual(await work(), reply, code);
      assert.equal(errors.mock.callCount(), 1);
      assert.match(lines(errors), new RegExp(`member cal: ${code}`));
      assert.doesNotMatch(lines(errors), /@/);
    }
  }
});

test('a member’s change with another right behind it: the row and the reply say what Stripe says now', async (t) => {
  await member(LIVE);
  atStripe(sub());
  const update = stripe.subscriptions.update;
  t.mock.method(stripe.subscriptions, 'update', async (...args) => {
    const reply = await update(...args);
    stripe.subscriptions.rows[0].status = 'canceled'; // in the dashboard, say
    return reply;
  });
  assert.deepEqual(await cancelLater(), TODAY);
  assert.equal(saved().status, 'canceled');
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
  paidAtStripe();
  assert.equal(await endSupport('cal'), undefined);
  assert.deepEqual(stripe.calls, [
    RETRIEVE,
    LIST_PAGES,
    ['checkout.sessions.expire', 'cs_open'],
    LIST_SUBS,
    ...cancelled('sub_3'),
    ...cancelled('sub_2'),
    ...cancelled('sub_1'),
    EVER_PAID
  ]);
  assert.deepEqual(saved(), row({ ...LIVE, subscriptionId: 'sub_2', status: 'canceled', since: new Date(FEB14 * 1000) }));
});

test('ending: never asks Stripe for a member with no row, even with no key', async () => {
  const key = process.env.STRIPE_SECRET_KEY;
  delete process.env.STRIPE_SECRET_KEY;
  try {
    await endSupport('cal');
  } finally {
    process.env.STRIPE_SECRET_KEY = key;
  }
  assert.deepEqual(stripe.calls, []);
});

const LONG_AGO = new Date(Date.now() - HOUR - 1000);

test('ending: asks Stripe about every customer on a row, and deletes one who never paid only once nothing is live', async () => {
  for (const extra of [
    ...[null, 'canceled', 'incomplete_expired', 'active', 'past_due', 'unpaid', 'incomplete', 'paused', 'trialing'].map((status) => ({ status })),
    { checkoutAt: LONG_AGO },
    { checkoutAt: new Date() }
  ]) {
    for (const paid of [false, true]) {
      reset();
      await member(extra);
      openPage('cs_open');
      atStripe(sub({ status: 'incomplete' }));
      if (paid) paidAtStripe();
      // Another member's payment says nothing about this one.
      paidAtStripe('cus_other');
      await endSupport('cal');
      const wanted = [RETRIEVE, LIST_PAGES, ['checkout.sessions.expire', 'cs_open'], LIST_SUBS, ...cancelled('sub_1'), EVER_PAID];
      assert.deepEqual(stripe.calls, paid ? wanted : [...wanted, ['customers.del', 'cus_cal']], JSON.stringify(extra));
      assert.equal(saved().status, 'canceled');
    }
  }
});

test('ending: only a customer who may be paying stops it when Stripe can’t be reached', async (t) => {
  const errors = t.mock.method(console, 'error', () => {});
  for (const [extra, blocks] of [
    ...['active', 'past_due', 'unpaid', 'incomplete', 'paused', 'trialing'].map((status) => [{ status }, true]),
    [{ checkoutAt: new Date(Date.now() - HOUR + 60000) }, true],
    [{ status: 'canceled', checkoutAt: new Date() }, true],
    ...[null, 'canceled', 'incomplete_expired'].flatMap((status) => [[{ status }, false], [{ status, checkoutAt: LONG_AGO }, false]])
  ]) {
    reset();
    errors.mock.resetCalls();
    await member(extra);
    stripe.fail = DOWN;
    const why = JSON.stringify(extra);
    if (blocks) await assert.rejects(endSupport('cal'), (error) => error === DOWN, why);
    else await endSupport('cal');
    assert.deepEqual(saved(), row(extra), why);
    assert.equal(errors.mock.callCount(), blocks ? 0 : 1, why);
    if (!blocks) assert.match(lines(errors), /cus_cal.*StripeConnectionError/, why);
  }
});

test('ending: only when nothing can keep them here does Stripe get the few seconds of the quick client', async (t) => {
  t.mock.method(console, 'error', () => {});
  const every = () => assert.deepEqual(stripe.quickCalls, names());
  for (const extra of [{}, { status: 'canceled' }, { status: 'incomplete_expired', checkoutAt: LONG_AGO }]) {
    reset();
    await member(extra);
    await endSupport('cal');
    assert.equal(names().at(-1), 'customers.del');
    every();

    // Silent: the first call is the only one.
    reset();
    await member(extra);
    stripe.fail = DOWN;
    await endSupport('cal');
    assert.deepEqual(names(), ['customers.retrieve']);
    every();
  }
  for (const [extra, options] of [[LIVE], [{ checkoutAt: new Date() }], [{}, { removeRow: true }], [{ status: 'canceled' }, { removeRow: true }]]) {
    reset();
    await member(extra);
    atStripe(sub());
    await endSupport('cal', options);
    assert.deepEqual([names().includes('subscriptions.cancel'), stripe.quickCalls], [true, []]);
  }
});

test('ending: the quick client finds they are paying after all: the other one ends it, or they stay', async () => {
  const LOOKED = ['customers.retrieve', 'checkout.sessions.list', 'subscriptions.list'];
  await member();
  atStripe(sub(), sub({ id: 'sub_2', status: 'unpaid' }));
  stripe.failOn['subscriptions.cancel'] = DOWN;
  await assert.rejects(endSupport('cal'), (error) => error === DOWN);
  assert.deepEqual([names(), stripe.quickCalls], [[...LOOKED, 'subscriptions.cancel'], LOOKED]);

  reset();
  await member();
  atStripe(sub());
  await endSupport('cal');
  assert.equal(stripe.subscriptions.rows[0].status, 'canceled');
  assert.deepEqual(stripe.quickCalls, LOOKED);
});

test('ending, and removing the row: only once everything has ended, and never one that says they pay again', async (t) => {
  await member(LIVE);
  atStripe(sub());
  paidAtStripe();
  stripe.failOn['subscriptions.cancel'] = DOWN;
  await assert.rejects(endSupport('cal', { removeRow: true }), (error) => error === DOWN);
  assert.deepEqual(saved(), row(LIVE));
  stripe.failOn = {};
  await endSupport('cal', { removeRow: true });
  assert.deepEqual([saved(), stripe.subscriptions.rows[0].status, stripe.deleted.size], [null, 'canceled', 0]);

  // While it's under way they open the payment window, get a new customer, or
  // Stripe's message says they've paid.
  for (const before of [{}, { checkoutAt: LONG_AGO }, LIVE]) {
    for (const change of [{ checkoutAt: new Date() }, { stripeCustomerId: 'cus_new' }, { subscriptionId: 'sub_new', status: 'active' }]) {
      reset();
      await member(before);
      paidAtStripe();
      stripe.failOn['invoices.list'] = () => { Object.assign(db.supporter.rows[0], change); };
      await assert.rejects(endSupport('cal', { removeRow: true }), JSON.stringify(change));
      assert.deepEqual(saved(), row({ ...before, ...NOTHING, ...change }));
    }
  }
});

test('ending, and removing the row: any customer Stripe can’t be asked about stops it', async (t) => {
  const errors = t.mock.method(console, 'error', () => {});
  await endSupport('cal', { removeRow: true });
  assert.deepEqual(stripe.calls, [], 'no row, no customer');
  for (const extra of [{}, { checkoutAt: LONG_AGO }, { status: 'canceled' }, { status: 'incomplete_expired' }]) {
    reset();
    await member(extra);
    stripe.fail = DOWN;
    await assert.rejects(endSupport('cal', { removeRow: true }), (error) => error === DOWN);
    assert.deepEqual(saved(), row(extra));
  }
  assert.equal(errors.mock.callCount(), 0);
});

test('ending: Stripe says they are paying and our database can’t save that: still not let go', async (t) => {
  t.mock.method(console, 'error', () => {});
  await member();
  atStripe(sub());
  t.mock.method(db.supporter, 'update', async () => { throw new Error('The database is down.'); });
  await assert.rejects(endSupport('cal'), /database is down/);
});

test('ending: someone paying at that moment is still caught', async () => {
  const checkoutAt = new Date();
  await member({ checkoutAt });
  openPage('cs_paid');
  paysFirst();
  paidAtStripe();
  await endSupport('cal');
  assert.deepEqual(argsOf('checkout.sessions.retrieve'), [['cs_paid']]);
  assert.deepEqual(argsOf('subscriptions.cancel').map(([id]) => id), ['sub_1']);
  assert.deepEqual(saved(), row({ ...LIVE, status: 'canceled', checkoutAt }));
});

test('ending: Stripe can’t be reached → throws, row unchanged', async () => {
  for (const name of ['customers.retrieve', 'checkout.sessions.list', 'checkout.sessions.expire', 'subscriptions.list', 'subscriptions.cancel']) {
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
  for (const [work, first] of [[() => startSupport(CAL, 750), []], [() => endSupport('cal'), ['customers.retrieve']]]) {
    // Still open: someone could yet pay on it.
    reset();
    await member({ ...LIVE, status: 'past_due' });
    openPage('cs_open');
    atStripe(sub());
    stripe.failOn['checkout.sessions.expire'] = NOT_OPEN;
    await assert.rejects(work(), (error) => error === NOT_OPEN);
    assert.deepEqual(names(), [...first, 'checkout.sessions.list', 'checkout.sessions.expire', 'checkout.sessions.retrieve']);
    assert.deepEqual(saved(), row({ ...LIVE, status: 'past_due' }));

    // Can't find out.
    stripe.calls.length = 0;
    stripe.failOn['checkout.sessions.retrieve'] = DOWN;
    await assert.rejects(work(), (error) => error === DOWN);
    assert.equal(names().at(-1), 'checkout.sessions.retrieve');
  }
});

// Stripe's messages

// As Stripe sends it: what the subscription was when the message was made.
const message = (type, object) => ({ id: 'evt_1', type, data: { object } });
const ours = { userId: 'cal', stage: 'prod' };
const subMessage = (extra, type = 'customer.subscription.updated') => message(type, sub({ metadata: ours, ...extra }));
const paidMessage = (customer) => message('checkout.session.completed', { id: 'cs_1', customer, metadata: {} });
const LOOK = ['subscriptions.retrieve', 'sub_1', { expand: ['latest_invoice'] }];
const joined = () => db.user.create({ data: { id: 'cal', email: 'cal@example.com' } });
const listOf = (customer) => ['subscriptions.list', { customer, status: 'all', limit: 100 }];

test('a message about a customer on a row: that member is synced, whatever the message says of whose it is', async () => {
  for (const event of [
    paidMessage('cus_cal'),
    ...['created', 'updated', 'deleted'].map((what) => subMessage({ status: 'canceled', amount: 200, metadata: { userId: 'bob', stage: 'uat' } }, `customer.subscription.${what}`))
  ]) {
    reset();
    await member({ shown: false });
    atStripe(sub());
    assert.equal(await handleEvent(event), 'synced');
    const wanted = [LIST_SUBS, LIST_SUBS];
    if (event.type === 'customer.subscription.deleted') wanted.push(LOOK); // for a payment to give back
    assert.deepEqual(stripe.calls, wanted);
    assert.deepEqual(saved(), row({ ...LIVE, shown: false }));
  }
});

test('two messages at once: the row ends up as Stripe says now', async (t) => {
  await member(LIVE);
  atStripe(sub());
  // The first message's listing is made now, but only arrives when we let it.
  const list = stripe.subscriptions.list;
  let arrive;
  const held = new Promise((resolve) => { arrive = resolve; });
  t.mock.method(stripe.subscriptions, 'list', async (...args) => {
    const answer = await list(...args);
    await held;
    return answer;
  }, { times: 1 });
  const first = handleEvent(subMessage());
  while (!stripe.calls.length) await new Promise(setImmediate);

  Object.assign(stripe.subscriptions.rows[0], { status: 'past_due', ...AT_PERIOD_END });
  const wanted = row({ ...LIVE, status: 'past_due', endsAt: ENDS });
  assert.equal(await handleEvent(subMessage()), 'synced');
  assert.deepEqual(saved(), wanted);

  arrive();
  assert.equal(await first, 'synced');
  assert.deepEqual(saved(), wanted);
});

test('Stripe’s answer keeps changing: asked again three times at most, and the last answer is kept', async () => {
  await member();
  atStripe(sub());
  let amount = 750;
  stripe.failOn['subscriptions.list'] = () => {
    stripe.subscriptions.rows[0].items.data[0].price.unit_amount = amount += 1;
  };
  assert.equal(await handleEvent(subMessage()), 'synced');
  assert.equal(stripe.calls.length, 4);
  assert.equal(saved().amountPence, 754);
});

test('a message, and asking Stripe again fails: throws, so Stripe sends it again', async () => {
  await member();
  atStripe(sub());
  stripe.failOn['subscriptions.list'] = () => stripe.calls.length > 1 && DOWN;
  await assert.rejects(handleEvent(subMessage()), (error) => error === DOWN);
});

test('a message for a member deleted while it’s being handled: fails, so Stripe sends it again', async (t) => {
  t.mock.method(console, 'error', () => {});
  const find = db.supporter.findUnique;
  for (const when of ['before Stripe is asked', 'while Stripe is asked']) {
    reset();
    await member();
    atStripe(sub());
    const gone = () => { db.supporter.rows.length = 0; };
    if (when === 'while Stripe is asked') stripe.failOn['subscriptions.list'] = gone;
    else {
      t.mock.method(db.supporter, 'findUnique', async (query) => {
        const found = await find(query);
        gone();
        return found;
      }, { times: 1 });
    }
    await assert.rejects(handleEvent(subMessage()), when);
    assert.deepEqual(argsOf('subscriptions.cancel'), []);

    // Sent again: now it's plain that they've gone, and nobody goes on paying.
    stripe.failOn = {};
    assert.equal(await handleEvent(subMessage()), 'ended', when);
    assert.deepEqual(argsOf('subscriptions.cancel').map(([id]) => id), ['sub_1']);
  }
});

test('a message that isn’t ours to act on: ignored, and Stripe isn’t asked', async () => {
  atStripe(sub());
  for (const [why, event] of [
    ['a payment that isn’t for a subscription', message('invoice.paid', { id: 'in_1', customer: 'cus_cal', metadata: ours })],
    ['a payment page with no row', message('checkout.session.completed', { id: 'cs_1', customer: 'cus_cal', metadata: ours })],
    ['a payment page with no customer', paidMessage(null)],
    ['another copy’s member', subMessage({ metadata: { userId: 'cal', stage: 'uat' } })],
    ['no stage', subMessage({ metadata: { userId: 'cal' } })],
    ['no member', subMessage({ metadata: { stage: 'prod' } })],
    ['nothing at all', subMessage({ metadata: {} })]
  ]) {
    assert.equal(await handleEvent(event), 'ignored', why);
    assert.equal(saved(), null, why);
  }
  assert.deepEqual(stripe.calls, []);

  await member();
  assert.equal(await handleEvent(message('invoice.paid', { id: 'in_1', customer: 'cus_cal' })), 'ignored');
  assert.deepEqual(stripe.calls, [], 'not even with a row');
});

// Someone has to look: it may mean a refund. No name, amount or email.
const LEFT_PAYING = {
  title: 'Payments ended after someone left',
  body: 'A former member still had a monthly payment, which has now ended. Please check in Stripe if customer cus_cal is owed a refund.',
  path: '/admin/members'
};
// A cancel got no answer. It may have worked, and then no later message finds it.
// Sent once per customer, so each test that expects it has its own.
const mayHaveLeftPaying = (customer) => ({
  title: 'Payments may have ended after someone left',
  body: `A former member still had a monthly payment, which may have ended. Please check in Stripe that it has, and if customer ${customer} is owed a refund.`,
  path: '/admin/members'
});
const leftPaying = (customer) => ({ ...LEFT_PAYING, body: LEFT_PAYING.body.replace('cus_cal', customer) });

test('our member, but their account is gone: all that could still charge them is cancelled at once, and logged', async (t) => {
  const errors = t.mock.method(console, 'error', () => {});
  atStripe(sub(), sub({ id: 'sub_2', status: 'unpaid' }), sub({ id: 'sub_3', status: 'canceled' }), sub({ id: 'sub_other', customer: 'cus_other' }));
  assert.equal(await handleEvent(subMessage({}, 'customer.subscription.created')), 'ended');
  assert.deepEqual(stripe.calls, [LIST_SUBS, ...cancelled('sub_1'), ...cancelled('sub_2')]);
  assert.equal(saved(), null);
  const lines = errors.mock.calls.map((c) => c.arguments.join(' '));
  assert.equal(lines.length, 2);
  lines.forEach((line, i) => assert.match(line, new RegExp(`cal.*sub_${i + 1}.*cus_cal`)));
  assert.deepEqual(alerts, [LEFT_PAYING]);

  // The message our own cancelling sets off.
  stripe.calls.length = 0;
  assert.equal(await handleEvent(subMessage({ status: 'canceled' }, 'customer.subscription.deleted')), 'ignored');
  // The last two are for the email: which one, and whom to write to.
  assert.deepEqual(stripe.calls, [LIST_SUBS, LEFT_TO_PAY('sub_1'), LOOK, ['subscriptions.retrieve', 'sub_1'], ['customers.retrieve', 'cus_cal']]);
  assert.equal(errors.mock.callCount(), 2);
  assert.equal(alerts.length, 1);
});

test('their account is gone and one couldn’t be cancelled: throws, but the one that was is already logged', async (t) => {
  const errors = t.mock.method(console, 'error', () => {});
  atStripe(sub(), sub({ id: 'sub_2' }));
  stripe.failOn['subscriptions.cancel'] = (id) => id === 'sub_2' && DOWN;
  await assert.rejects(handleEvent(subMessage()), (error) => error === DOWN);
  assert.equal(errors.mock.callCount(), 1);
  assert.match(errors.mock.calls[0].arguments.join(' '), /sub_1/);
  assert.deepEqual(alerts, [LEFT_PAYING], 'the admins too, as that one won’t be found again');

  stripe.failOn = {};
  assert.equal(await handleEvent(subMessage()), 'ended');
  assert.deepEqual(argsOf('subscriptions.cancel').map(([id]) => id), ['sub_1', 'sub_2', 'sub_2']);
  assert.match(errors.mock.calls[1].arguments.join(' '), /sub_2/);
});

test('their account is gone and Stripe’s answer to the cancel is lost: the admins hear that it may have ended, as the next message finds nothing', async (t) => {
  const errors = t.mock.method(console, 'error', () => {});
  const customer = 'cus_lost';
  atStripe(sub({ customer }));
  stripe.failOn['subscriptions.cancel'] = () => {
    stripe.subscriptions.rows[0].status = 'canceled';
    return DOWN;
  };
  await assert.rejects(handleEvent(subMessage({ customer })), (error) => error === DOWN);
  assert.deepEqual(alerts, [mayHaveLeftPaying(customer)]);
  assert.equal(errors.mock.callCount(), 0, 'nothing is said to be cancelled');
  assert.equal(await handleEvent(subMessage({ customer })), 'ignored');
  assert.equal(alerts.length, 1);

  // Only a cancel says that.
  reset();
  atStripe(sub());
  stripe.failOn['subscriptions.list'] = DOWN;
  await assert.rejects(handleEvent(subMessage()), (error) => error === DOWN);
  assert.deepEqual(alerts, []);
});

test('a cancel that keeps failing: the admins hear once per customer that it may have ended, and always when it has', async (t) => {
  t.mock.method(console, 'error', () => {});
  const customers = ['cus_stuck', 'cus_stuck_too'];
  const fails = async (customer) => {
    stripe.failOn['subscriptions.cancel'] = DOWN;
    await assert.rejects(handleEvent(subMessage({ customer })), (error) => error === DOWN);
  };
  customers.forEach((customer, i) => atStripe(sub({ id: `sub_${i}`, customer })));
  for (const customer of [...customers, ...customers]) await fails(customer);
  assert.deepEqual(alerts, customers.map(mayHaveLeftPaying));

  stripe.failOn = {};
  assert.equal(await handleEvent(subMessage({ customer: 'cus_stuck' })), 'ended');
  assert.deepEqual(alerts.slice(2), [leftPaying('cus_stuck')]);

  // That's over, so another payment of theirs is news again.
  atStripe(sub({ id: 'sub_later', customer: 'cus_stuck' }));
  await fails('cus_stuck');
  assert.deepEqual(alerts.slice(3), [mayHaveLeftPaying('cus_stuck')]);
});

test('our member, still here, with no row: this customer becomes theirs', async () => {
  await joined();
  atStripe(sub());
  assert.equal(await handleEvent(subMessage()), 'synced');
  assert.deepEqual(stripe.calls, [RETRIEVE, LIST_SUBS, LIST_SUBS, LIST_SUBS]);
  assert.deepEqual(saved(), row(LIVE));
});

test('our member, still here, with no row, and nothing live on the message’s customer: ignored', async () => {
  for (const old of ['ended', 'unpaid', 'deleted']) {
    reset();
    await joined();
    if (old === 'deleted') stripe.deleted.add('cus_cal');
    else atStripe(sub({ status: old === 'ended' ? 'canceled' : 'unpaid' }));
    assert.equal(await handleEvent(subMessage()), 'ignored', old);
    assert.deepEqual(stripe.calls, old === 'deleted' ? [RETRIEVE, LIST_SUBS, RETRIEVE] : [RETRIEVE, LIST_SUBS], old);
    assert.equal(saved(), null, old);
  }
});

// Someone made a placeholder isn't a member any more

const placeholder = () => db.user.create({ data: { id: 'cal', email: 'cal@example.com', isPlaceholder: true } });

test('a placeholder, their customer on the row: what’s live is ended, the admins hear, and the row says so', async (t) => {
  t.mock.method(console, 'error', () => {});
  for (const event of [paidMessage('cus_cal'), subMessage({}, 'customer.subscription.created'), subMessage({ metadata: {} })]) {
    for (const before of [{}, LIVE]) {
      reset();
      await placeholder();
      await member(before);
      atStripe(sub(), sub({ id: 'sub_2', status: 'unpaid' }));
      assert.equal(await handleEvent(event), 'ended');
      assert.deepEqual(argsOf('subscriptions.cancel').map(([id]) => id), ['sub_1', 'sub_2']);
      assert.equal(saved().status, 'canceled');
      assert.deepEqual(alerts, [LEFT_PAYING]);

      // The message our own cancelling sets off.
      assert.equal(await handleEvent(subMessage({ status: 'canceled' }, 'customer.subscription.deleted')), 'ignored');
      assert.equal(saved().status, 'canceled');
      assert.equal(alerts.length, 1);
    }
  }
});

test('a placeholder, found by the message’s metadata: ended, and never made theirs', async (t) => {
  t.mock.method(console, 'error', () => {});
  for (const before of [null, { ...OLD, status: 'canceled' }]) {
    reset();
    await placeholder();
    if (before) await member(before);
    atStripe(sub());
    assert.equal(await handleEvent(subMessage()), 'ended');
    assert.equal(stripe.subscriptions.rows[0].status, 'canceled');
    assert.deepEqual(saved(), before && row(before));
    assert.deepEqual(alerts, [LEFT_PAYING]);
  }
});

test('a placeholder, and it can’t be ended: throws, so Stripe sends it again, and the row never says they support us', async (t) => {
  t.mock.method(console, 'error', () => {});
  const customer = 'cus_ghost';
  await placeholder();
  await member({ stripeCustomerId: customer });
  atStripe(sub({ customer }));
  stripe.failOn['subscriptions.cancel'] = DOWN;
  await assert.rejects(handleEvent(subMessage({ customer })), (error) => error === DOWN);
  assert.deepEqual([saved(), alerts], [row({ stripeCustomerId: customer }), [mayHaveLeftPaying(customer)]]);
  stripe.failOn = {};
  assert.equal(await handleEvent(subMessage({ customer })), 'ended');
  assert.equal(saved().status, 'canceled');
  assert.deepEqual(alerts, [mayHaveLeftPaying(customer), leftPaying(customer)]);
});

test('a customer from before the account was theirs is the earlier person’s: ended, never passed on', async (t) => {
  t.mock.method(console, 'error', () => {});
  for (const before of [null, { ...LIVE, ...OLD }]) {
    reset();
    await joined();
    if (before) await member(before);
    stripe.created.cus_cal = Date.now() - 2 * HOUR;
    atStripe(sub(), sub({ id: 'sub_old', customer: 'cus_old' }));
    assert.equal(await handleEvent(subMessage()), 'ended');
    assert.deepEqual(argsOf('subscriptions.cancel').map(([id]) => id), ['sub_1']);
    assert.deepEqual(saved(), before && row(before));
    assert.deepEqual(alerts, [LEFT_PAYING]);
  }
});

// The row has cus_old; the message is about cus_cal.
const OLD = { stripeCustomerId: 'cus_old', subscriptionId: 'sub_old' };
const oldPage = () => stripe.checkout.sessions.rows.push({ id: 'cs_old', customer: 'cus_old', status: 'open' });
const oldPagesListed = ['checkout.sessions.list', { customer: 'cus_old', status: 'open', limit: 100 }];
const oldFound = ['customers.retrieve', 'cus_old'];
const oldPaid = ['invoices.list', { customer: 'cus_old', status: 'paid', limit: 1 }];
// The old one is left as anyone leaving is, once the row has the new one.
const OLD_DROPPED = [oldFound, oldPagesListed, listOf('cus_old'), oldPaid, ['customers.del', 'cus_old']];
const SWITCHED = [RETRIEVE, LIST_SUBS, listOf('cus_old'), oldPagesListed, listOf('cus_old'), ...OLD_DROPPED, LIST_SUBS, LIST_SUBS];

test('our member, still here, with another customer on their row and nothing live there: the live one replaces it', async () => {
  for (const before of ['nothing', 'ended', 'deleted']) {
    reset();
    await joined();
    // Our copy can be behind, so Stripe decides whether anything is live.
    await member({ ...LIVE, ...OLD, shown: false });
    if (before === 'ended') atStripe(sub({ id: 'sub_old', customer: 'cus_old', status: 'canceled' }));
    if (before === 'deleted') stripe.deleted.add('cus_old');
    atStripe(sub());
    assert.equal(await handleEvent(subMessage()), 'synced', before);
    if (before === 'deleted') assert.ok(!names().includes('customers.del'));
    else assert.deepEqual(stripe.calls, SWITCHED, before);
    assert.deepEqual(saved(), row({ ...LIVE, shown: false }), before);
  }
});

test('a late message about an old customer with nothing live: the row and its open page are left alone', async (t) => {
  const errors = t.mock.method(console, 'error', () => {});
  for (const old of ['ended', 'deleted']) {
    reset();
    await joined();
    const before = { stripeCustomerId: 'cus_new', checkoutAt: new Date() };
    await member(before);
    stripe.checkout.sessions.rows.push({ id: 'cs_new', customer: 'cus_new', status: 'open' });
    if (old === 'ended') atStripe(sub({ status: 'canceled' }));
    else stripe.deleted.add('cus_cal');
    // The message is from when it was still live.
    assert.equal(await handleEvent(subMessage()), 'ignored', old);
    assert.deepEqual(stripe.calls, old === 'deleted' ? [RETRIEVE, LIST_SUBS, RETRIEVE] : [RETRIEVE, LIST_SUBS], old);
    assert.deepEqual(saved(), row(before), old);
    assert.equal(stripe.checkout.sessions.rows[0].status, 'open', old);
  }
  assert.equal(errors.mock.callCount(), 0);
});

test('switching customer: the old one’s open page is closed first', async () => {
  await joined();
  await member({ ...OLD, status: 'canceled' });
  oldPage();
  atStripe(sub());
  let during;
  stripe.failOn['checkout.sessions.expire'] = () => {
    during = saved().stripeCustomerId;
  };
  assert.equal(await handleEvent(subMessage()), 'synced');
  assert.deepEqual(stripe.calls, [RETRIEVE, LIST_SUBS, listOf('cus_old'), oldPagesListed, ['checkout.sessions.expire', 'cs_old'], listOf('cus_old'), ...OLD_DROPPED, LIST_SUBS, LIST_SUBS]);
  assert.equal(during, 'cus_old');
  assert.equal(stripe.checkout.sessions.rows[0].status, 'expired');
  assert.deepEqual(saved(), row(LIVE));
});

test('switching customer: a page that couldn’t be closed stops it, and the row stays', async () => {
  await joined();
  const before = { ...OLD, status: 'canceled' };
  await member(before);
  oldPage();
  atStripe(sub());
  stripe.failOn['checkout.sessions.expire'] = DOWN;
  await assert.rejects(handleEvent(subMessage()), (error) => error === DOWN);
  assert.deepEqual(saved(), row(before));
});

test('switching customer: an old one who paid is kept, whatever else of theirs could still charge ends, and trouble with it changes nothing', async (t) => {
  const errors = t.mock.method(console, 'error', () => {});
  for (const failing of [null, 'customers.retrieve', 'customers.del', 'subscriptions.cancel']) {
    reset();
    errors.mock.resetCalls();
    await joined();
    await member({ ...OLD, status: 'canceled' });
    atStripe(sub({ id: 'sub_old', customer: 'cus_old', status: 'unpaid' }), sub());
    if (failing !== 'customers.del') paidAtStripe('cus_old');
    if (failing) stripe.failOn[failing] = (id) => id !== 'cus_cal' && DOWN;
    assert.equal(await handleEvent(subMessage()), 'synced', failing);
    assert.deepEqual(saved(), row(LIVE), failing);
    assert.ok(!stripe.deleted.size);
    assert.equal(stripe.subscriptions.rows[0].status, ['customers.retrieve', 'subscriptions.cancel'].includes(failing) ? 'unpaid' : 'canceled');
    assert.equal(stripe.subscriptions.rows[1].status, 'active');
    assert.equal(errors.mock.callCount(), failing ? 1 : 0);
    if (failing) assert.match(lines(errors), /cus_old.*StripeConnectionError/);
  }
  assert.deepEqual(alerts, []);
});

// Every id Leo needs to sort it out by hand.
const bothLogged = (errors) => {
  assert.equal(errors.mock.callCount(), 1);
  const line = errors.mock.calls[0].arguments.join(' ');
  for (const id of ['cal', 'cus_old', 'sub_old', 'cus_cal', 'sub_1']) assert.ok(line.includes(id), `${id} in: ${line}`);
};

test('our member, still here, with another customer that’s live too: both left alone, and logged', async (t) => {
  const errors = t.mock.method(console, 'error', () => {});
  for (const status of ['active', 'past_due']) {
    reset();
    await joined();
    errors.mock.resetCalls();
    // Our copy says it ended; Stripe says it hasn't.
    const before = { ...OLD, status: 'canceled' };
    await member(before);
    oldPage();
    atStripe(sub({ id: 'sub_old', customer: 'cus_old', status }), sub());
    assert.equal(await handleEvent(subMessage()), 'ignored');
    assert.deepEqual(stripe.calls, [RETRIEVE, LIST_SUBS, listOf('cus_old')], 'nothing cancelled or closed');
    assert.deepEqual(saved(), row(before));
    bothLogged(errors);
  }
});

test('paying on two customers: the admins are told once, not at every message', async (t) => {
  t.mock.method(console, 'error', () => {});
  await joined();
  await member({ stripeCustomerId: 'cus_first' });
  atStripe(sub({ id: 'sub_a', customer: 'cus_first' }), sub({ id: 'sub_b', customer: 'cus_second' }));
  const event = subMessage({ id: 'sub_b', customer: 'cus_second' });
  for (let n = 0; n < 3; n += 1) assert.equal(await handleEvent(event), 'ignored');
  assert.deepEqual(alerts, [
    {
      title: 'A member is paying twice',
      body: 'They have two Stripe customers, cus_first and cus_second. Neither was cancelled. Please sort it out in Stripe.',
      path: '/admin/member/cal',
      from: 'cal'
    }
  ]);
});

test('two messages about a new customer at once: the second finds it done, and nobody is told they pay twice', async (t) => {
  const errors = t.mock.method(console, 'error', () => {});
  await joined();
  atStripe(sub());
  const find = db.supporter.findUnique;
  t.mock.method(db.supporter, 'findUnique', async (query) => {
    const found = await find(query);
    if (query.where.stripeCustomerId) await member();
    return found;
  }, { times: 1 });
  assert.equal(await handleEvent(subMessage()), 'synced');
  assert.deepEqual(saved(), row(LIVE));
  assert.deepEqual([errors.mock.callCount(), alerts, stripe.deleted.size], [0, [], 0]);
});

test('an alert that fails never fails what it’s about', async (t) => {
  const errors = t.mock.method(console, 'error', () => {});
  const { notifyAdmins } = await load('lib/adminAlerts.js?real');
  t.mock.method(db.user, 'findMany', async () => { throw new Error('The database is down.'); });
  assert.equal(await notifyAdmins(LEFT_PAYING), undefined);
  assert.equal(errors.mock.callCount(), 1);
});

test('switching customer while they pay on the old one’s page: both are live, so both are left and logged', async (t) => {
  const errors = t.mock.method(console, 'error', () => {});
  await joined();
  const before = { ...OLD, status: 'canceled' };
  await member(before);
  oldPage();
  atStripe(sub());
  stripe.failOn['checkout.sessions.expire'] = () => {
    stripe.checkout.sessions.rows[0].status = 'complete';
    atStripe(sub({ id: 'sub_old', customer: 'cus_old' }));
    return NOT_OPEN;
  };
  assert.equal(await handleEvent(subMessage()), 'ignored');
  assert.deepEqual(argsOf('subscriptions.cancel'), []);
  assert.deepEqual(saved(), row(before));
  bothLogged(errors);
});

test('a message when Stripe or the database is down: throws, so Stripe sends it again', async (t) => {
  const isDown = (error) => error === DOWN;
  stripe.fail = DOWN;
  await assert.rejects(handleEvent(subMessage()), isDown, 'account gone');
  await member(LIVE);
  await assert.rejects(handleEvent(subMessage()), isDown, 'on a row');
  assert.deepEqual(saved(), row(LIVE));
  db.supporter.rows.length = 0;
  await joined();
  await member({ stripeCustomerId: 'cus_old' });
  await assert.rejects(handleEvent(subMessage()), isDown, 'another customer');
  assert.equal(saved().stripeCustomerId, 'cus_old');

  // Not finding out whether they're a member isn't the same as them being gone.
  stripe.fail = null;
  stripe.calls.length = 0;
  t.mock.method(db.user, 'findUnique', async () => { throw new Error('The database is down.'); });
  await assert.rejects(handleEvent(subMessage()), /database is down/);
  assert.deepEqual(stripe.calls, []);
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
  // Someone signing up doesn't wait half a minute for a clean-up that isn't theirs.
  const quick = getStripe({ quick: true });
  assert.deepEqual([quick.getApiField('timeout'), quick.getApiField('maxNetworkRetries')], [3000, 0]);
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
