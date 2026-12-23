// Unit tests for cancelling just after a renewal (npm run test:unit). Stripe
// takes a renewal's payment about an hour after the month turns: cancelled in
// that hour, it's stopped, or refunded if it went through at that very moment.
// And for what a cancelled subscription leaves unpaid, whoever or whatever ended
// it: nobody may be able to pay it, or be charged for it, any more.
// Stripe is the stand-in from helpers/site.mjs.
import { beforeEach, mock, test } from 'node:test';
import assert from 'node:assert/strict';
import { alerts, db, load, reset, stripe, stripeError } from './helpers/site.mjs';

// Past everyone's first 14 days, when cancelling is a refund
// (supportFirstDays.test.mjs).
mock.timers.enable({ apis: ['Date'], now: new Date('2027-03-14T00:30:00Z') });

Object.assign(process.env, { STRIPE_SECRET_KEY: 'sk_test_madeup' });

const { SupportError, cancelSupport, dropCustomer, endSupport } = await load('lib/support/service.js');
const { handleEvent } = await load('lib/support/messages.js');

const FEB14 = Date.UTC(2027, 1, 14) / 1000;
const MAR14 = Date.UTC(2027, 2, 14) / 1000;
const NOTE = 'Cancelled on the website before this month’s payment was taken';
const DOWN = stripeError('StripeConnectionError', { message: 'No answer about cal@example.com' });
const REFUSED = stripeError('StripeInvalidRequestError', { code: 'charge_not_refundable', message: 'cal@example.com can’t have £7.50 back' });
const CYCLE = 'subscription_cycle';

const sub = ({ id = 'sub_1', ...extra } = {}) => ({
  id,
  customer: 'cus_cal',
  status: 'active',
  start_date: FEB14,
  cancel_at: null,
  cancel_at_period_end: false,
  cancellation_details: { comment: null },
  latest_invoice: null,
  metadata: { userId: 'cal', stage: 'prod' },
  items: { data: [{ id: `si_${id}`, current_period_end: MAR14, price: { unit_amount: 750 } }] },
  ...extra
});
// The newest invoice of a subscription, paid by card once it's `paid`.
const invoice = (id, status, { of = 'sub_1', billing_reason = CYCLE } = {}) => {
  const made = { id, customer: 'cus_cal', status, billing_reason, parent: { subscription_details: { subscription: of, metadata: { userId: 'cal', stage: 'prod' } } } };
  stripe.invoices.rows.push(made);
  stripe.invoicePayments.rows.push({ id: `inpay_${id}`, invoice: id, status: status === 'paid' ? 'paid' : 'open', payment: { type: 'payment_intent', payment_intent: `pi_${id}` } });
  stripe.subscriptions.rows.find((s) => s.id === of).latest_invoice = id;
  return made;
};
const statusOf = (id) => stripe.invoices.rows.find((i) => i.id === id).status;
const pay = (id) => {
  assert.notEqual(statusOf(id), 'void', 'Stripe never takes a voided payment');
  stripe.invoices.rows.find((i) => i.id === id).status = 'paid';
  stripe.invoicePayments.rows.find((p) => p.invoice === id).status = 'paid';
};
// A supporter whose renewal, in_2, is like this. The first month, in_1, is paid.
async function supporter(renewal, extra) {
  await db.supporter.create({ data: { userId: 'cal', stripeCustomerId: 'cus_cal', subscriptionId: 'sub_1', status: 'active', amountPence: 750 } });
  stripe.subscriptions.rows.push(sub(extra));
  invoice('in_1', 'paid', { billing_reason: 'subscription_create' });
  if (renewal) invoice('in_2', renewal);
}
// The payment goes through between our check and Stripe's cancel.
const paidMeanwhile = () => { stripe.failOn['subscriptions.cancel'] = () => { pay('in_2'); }; };

// Voiding doesn't work, so the payment can still go through.
const cannotVoid = () => { stripe.failOn['invoices.voidInvoice'] = DOWN; };

const cancel = (now = true) => cancelSupport('cal', { now });
const message = (type, object) => handleEvent({ id: 'evt_1', type, data: { object: structuredClone(object) } });
const endedMessage = (id = 'sub_1') => message('customer.subscription.deleted', stripe.subscriptions.rows.find((s) => s.id === id));
const paidMessage = (id = 'in_2') => message('invoice.paid', stripe.invoices.rows.find((i) => i.id === id));

const argsOf = (name) => stripe.calls.filter((c) => c[0] === name).map(([, ...args]) => args);
const CHANGES = ['subscriptions.update', 'subscriptions.cancel', 'invoices.voidInvoice', 'refunds.create'];
const changes = () => stripe.calls.map(([name]) => name).filter((name) => CHANGES.includes(name));
const REFUND = [
  { payment_intent: 'pi_in_2', metadata: { stage: 'prod', userId: 'cal', invoice: 'in_2' } },
  { idempotencyKey: 'mg-prod-refund-in_2' }
];
const TOLD = {
  title: 'Refund didn’t go through',
  body: 'Stripe couldn’t refund invoice in_2. Please sort it out in Stripe.',
  path: '/admin/member/cal',
  from: 'cal'
};
const quiet = (t) => t.mock.method(console, 'error', () => {});
const lines = (errors) => errors.mock.calls.map((c) => c.arguments.join(' ')).join('\n');
const loggedSafely = (errors) => assert.doesNotMatch(lines(errors), /@|£|sk_|7\.50|750/);

beforeEach(reset);

test('in a renewal’s first hour, cancelling ends it at once and the payment isn’t taken', async () => {
  await supporter('draft');
  assert.deepEqual(await cancel(), { support: null, payment: 'stopped' });
  assert.deepEqual(argsOf('subscriptions.cancel'), [['sub_1', { invoice_now: false, prorate: false, cancellation_details: { comment: NOTE } }]]);
  assert.deepEqual(changes(), ['subscriptions.cancel']);
  assert.equal(db.supporter.rows[0].status, 'canceled');

  // The message it sets off changes nothing more.
  await endedMessage();
  assert.deepEqual(changes(), ['subscriptions.cancel']);
});

test('also when it was already set to end, as that wouldn’t stop this payment', async () => {
  await supporter('draft', { cancel_at_period_end: true, cancel_at: MAR14 });
  assert.deepEqual(await cancel(), { support: null, payment: 'stopped' });
});

test('at any other time, it ends with the period they’ve paid for, as before', async () => {
  for (const renewal of [null, 'paid']) {
    reset();
    await supporter(renewal);
    const { support, payment } = await cancel(false);
    assert.deepEqual([support.state, support.endsAt, payment], ['ending', '2027-03-14T00:00:00.000Z', null]);
    assert.deepEqual(changes(), ['subscriptions.update']);
  }
});

test('an old renewal that was never paid doesn’t count once a later one is', async () => {
  await supporter('open');
  invoice('in_3', 'paid');
  const { support, payment } = await cancel(false);
  assert.deepEqual([support.state, payment], ['ending', null]);
  assert.deepEqual(changes(), ['subscriptions.update']);
});

test('nobody agrees to one thing and gets another', async () => {
  const refusals = {
    ends_now_renewal: 'This month’s payment hasn’t been taken yet. If you cancel now, it won’t be, and your support ends today.',
    ends_now_failed: 'Your last payment didn’t go through, so if you cancel now your support ends today.',
    ends_later: 'Your support won’t end today. If you cancel, it lasts until the end of the month you’ve paid for.'
  };
  for (const [renewal, status, now, code, extra] of [
    // Set to end already: still "today", as Stripe would go on trying until then.
    ['open', 'past_due', false, 'ends_now_failed', { cancel_at_period_end: true, cancel_at: MAR14 }],
    ['draft', 'active', false, 'ends_now_renewal'],
    ['open', 'active', false, 'ends_now_renewal'],
    ['open', 'past_due', false, 'ends_now_failed'],
    ['paid', 'active', true, 'ends_later']
  ]) {
    reset();
    await supporter(renewal, { status, ...extra });
    await assert.rejects(cancel(now), (error) => {
      assert.ok(error instanceof SupportError);
      assert.deepEqual([error.status, error.code, error.message], [409, code, refusals[code]]);
      return true;
    });
    assert.deepEqual(changes(), [], code);
    assert.equal(db.supporter.rows[0].status, status, 'our row says what Stripe says');
  }
});

test('two subscriptions: it ends today only if neither goes on', async (t) => {
  quiet(t); // two live ones are logged
  const two = async (other) => {
    reset();
    await supporter('draft');
    stripe.subscriptions.rows.push(sub({ id: 'sub_2', ...other }));
  };
  // The other one's month is paid for. This one's payment is still stopped.
  await two();
  await assert.rejects(cancel(true), { code: 'ends_later' });
  assert.deepEqual(changes(), []);
  const { support, payment } = await cancel(false);
  assert.deepEqual([support.state, payment], ['ending', 'stopped']);
  assert.deepEqual(argsOf('subscriptions.cancel').map(([id]) => id), ['sub_1']);
  assert.deepEqual(argsOf('subscriptions.update').map(([id]) => id), ['sub_2']);

  await two({ status: 'past_due' });
  await assert.rejects(cancel(false), { code: 'ends_now_renewal' });
  assert.deepEqual(await cancel(true), { support: null, payment: 'stopped' });
  assert.deepEqual(argsOf('subscriptions.cancel').map(([id, params]) => [id, Boolean(params.cancellation_details)]), [['sub_2', false], ['sub_1', true]]);

  // Both in their first hour, and one was paid: the reply is about the refund.
  await two();
  invoice('in_other', 'draft', { of: 'sub_2' });
  paidMeanwhile();
  assert.deepEqual(await cancel(true), { support: null, payment: 'refunded' });
  assert.equal(argsOf('refunds.create').length, 1);
});

test('the payment went through as they cancelled: refunded in full, once', async () => {
  await supporter('open');
  paidMeanwhile();
  assert.deepEqual(await cancel(), { support: null, payment: 'refunded' });
  assert.deepEqual(argsOf('refunds.create'), [REFUND]);
  assert.deepEqual(argsOf('invoicePayments.list'), [[{ invoice: 'in_2', status: 'paid' }]]);

  // The same message twice, and both messages.
  for (const again of [endedMessage, endedMessage, paidMessage, paidMessage]) assert.equal(await again(), 'refunded');
  assert.equal(stripe.refunds.rows.length, 1);
  assert.deepEqual(alerts, []);
});

test('already refunded, by hand say: counts as done', async () => {
  await supporter('open');
  paidMeanwhile();
  stripe.refunds.rows.push({ id: 're_hand', payment_intent: 'pi_in_2', status: 'succeeded' });
  assert.deepEqual(await cancel(), { support: null, payment: 'refunded' });
  assert.equal(await endedMessage(), 'refunded');
  assert.equal(stripe.refunds.rows.length, 1);
  assert.deepEqual(alerts, []);
});

test('its payment has been started but not taken: voided, so “stopped” is true', async () => {
  await supporter('open');
  assert.deepEqual(await cancel(), { support: null, payment: 'stopped' });
  assert.deepEqual(changes(), ['subscriptions.cancel', 'invoices.voidInvoice']);
  assert.equal(statusOf('in_2'), 'void');
  assert.equal(await endedMessage(), 'stopped');
  assert.deepEqual(changes(), ['subscriptions.cancel', 'invoices.voidInvoice']);
});

test('it can’t be voided: “refund_due”, and if the payment goes through, Stripe’s message about it does the refund', async (t) => {
  const errors = quiet(t);
  await supporter('open');
  cannotVoid();
  assert.deepEqual(await cancel(), { support: null, payment: 'refund_due' });
  assert.match(lines(errors), /sub_1.*StripeConnectionError/);
  loggedSafely(errors);
  await assert.rejects(endedMessage(), (error) => error === DOWN);
  assert.deepEqual(argsOf('refunds.create'), []);

  pay('in_2');
  assert.equal(await paidMessage(), 'refunded');
  assert.deepEqual(argsOf('refunds.create'), [REFUND]);
});

test('Stripe stopped answering after the cancel: “refund_due”, and the message about the cancellation does the refund', async (t) => {
  const errors = quiet(t);
  for (const failing of ['subscriptions.retrieve', 'invoicePayments.list', 'refunds.create']) {
    reset();
    errors.mock.resetCalls();
    await supporter('open');
    paidMeanwhile();
    stripe.failOn[failing] = DOWN;
    assert.deepEqual(await cancel(), { support: null, payment: 'refund_due' }, failing);
    assert.equal(db.supporter.rows[0].status, 'canceled');
    assert.match(lines(errors), /sub_1.*StripeConnectionError/);
    loggedSafely(errors);

    stripe.failOn = {};
    assert.equal(await endedMessage(), 'refunded', failing);
    assert.equal(stripe.refunds.rows.length, 1);
  }
});

test('the reply to the cancel itself was lost: the message still does the refund', async () => {
  await supporter('open');
  paidMeanwhile();
  const { cancel: real } = stripe.subscriptions;
  stripe.subscriptions.cancel = async (...args) => {
    await real(...args);
    throw DOWN;
  };
  await assert.rejects(cancel(), (error) => error === DOWN);
  assert.equal(await endedMessage(), 'refunded');
  assert.equal(db.supporter.rows[0].status, 'canceled');
});

test('our row can’t be saved after the cancel: still refunded, and the reply says what Stripe did', async (t) => {
  const errors = quiet(t);
  const { update } = db.supporter;
  t.after(() => { db.supporter.update = update; });
  for (const [why, breakIt, code] of [
    ['database down', () => { db.supporter.update = async () => { throw Object.assign(new Error('Can’t reach cal@example.com'), { code: 'P1001' }); }; }, 'P1001'],
    ['row deleted', () => { db.supporter.rows.length = 0; }, 'P2025']
  ]) {
    for (const renewal of ['open', 'paid']) {
      reset();
      db.supporter.update = update;
      errors.mock.resetCalls();
      await supporter(renewal);
      db.supporter.rows[0].shown = false;
      const today = renewal === 'open';
      stripe.failOn[today ? 'subscriptions.cancel' : 'subscriptions.update'] = () => {
        pay('in_2');
        breakIt();
      };
      const { support, payment } = await cancel(today);
      if (today) assert.deepEqual([support, payment, stripe.refunds.rows.length], [null, 'refunded', 1], why);
      else assert.deepEqual([support.state, support.endsAt, support.amountPence, support.shown, payment], ['ending', '2027-03-14T00:00:00.000Z', 750, false, null], why);
      assert.equal(errors.mock.callCount(), 1);
      assert.match(lines(errors), new RegExp(`member cal: ${code}`));
      loggedSafely(errors);

      // Stripe's message puts the row right, once it can be.
      db.supporter.update = update;
      if (today && why === 'database down') {
        await endedMessage();
        assert.equal(db.supporter.rows[0].status, 'canceled');
        assert.equal(stripe.refunds.rows.length, 1);
      }
    }
  }
});

test('cancelling twice at once: refunded once, and both are told so', async () => {
  await supporter('open');
  paidMeanwhile();
  const refunded = { support: null, payment: 'refunded' };
  assert.deepEqual(await Promise.all([cancel(), cancel()]), [refunded, refunded]);
  assert.equal(argsOf('subscriptions.cancel').length, 2, 'both got as far as cancelling');
  assert.equal(stripe.refunds.rows.length, 1);
});

test('a message handled while the cancel is still running: refunded once, and both say so', async () => {
  for (const send of [endedMessage, paidMessage]) {
    for (const [group, name] of [['subscriptions', 'retrieve'], ['refunds', 'create']]) {
      for (const when of ['before', 'after']) {
        reset();
        await supporter('open');
        paidMeanwhile();
        const real = stripe[group][name];
        let said;
        stripe[group][name] = async (...args) => {
          stripe[group][name] = real; // only the cancel's own call is held up
          if (when === 'before') said = await send();
          const answer = await real(...args);
          if (when === 'after') said = await send();
          return answer;
        };
        const why = `${send.name} ${when} ${name}`;
        assert.deepEqual(await cancel(), { support: null, payment: 'refunded' }, why);
        assert.equal(said, 'refunded', why);
        assert.equal(stripe.refunds.rows.length, 1, why);
      }
    }
  }
});

test('refunded even when their row, or their account, has gone', async (t) => {
  quiet(t);
  for (const accountToo of [false, true]) {
    reset();
    await supporter('open');
    if (!accountToo) await db.user.create({ data: { id: 'cal' } });
    cannotVoid();
    await cancel();
    pay('in_2');
    db.supporter.rows.length = 0;
    assert.equal(await endedMessage(), 'refunded');
    assert.equal(await paidMessage(), 'refunded');
    assert.equal(stripe.refunds.rows.length, 1);
  }
});

test('the row is brought up to date before the refund is tried', async (t) => {
  quiet(t);
  await supporter('open');
  cannotVoid();
  await cancel();
  pay('in_2');
  db.supporter.rows[0].status = 'active'; // our copy is behind
  stripe.failOn['refunds.create'] = DOWN;
  await assert.rejects(endedMessage(), (error) => error === DOWN);
  assert.equal(db.supporter.rows[0].status, 'canceled');
});

test('Stripe refuses the refund: “refund_failed”, a line in the log, and the admins are told', async (t) => {
  const errors = quiet(t);
  const refusals = [
    REFUSED,
    stripeError('StripeCardError', { code: 'card_declined' }),
    stripeError('StripePermissionError')
  ];
  for (const refusal of refusals) {
    reset();
    errors.mock.resetCalls();
    await supporter('open');
    paidMeanwhile();
    stripe.failOn['refunds.create'] = refusal;
    assert.deepEqual(await cancel(), { support: null, payment: 'refund_failed' });
    assert.match(lines(errors), new RegExp(`in_2.*sub_1.*cal.*${refusal.code || refusal.type}`));
    loggedSafely(errors);
    // Left to the message every cancel brings, so they aren't told twice.
    assert.deepEqual(alerts, []);
    assert.equal(await endedMessage(), 'refund_failed'); // sending it again wouldn't help
    assert.deepEqual(alerts, [TOLD]);
  }
});

test('a late message about an earlier month: the alert and the log name the payment that wasn’t refunded', async (t) => {
  const errors = quiet(t);
  await supporter('open');
  paidMeanwhile();
  stripe.failOn['refunds.create'] = REFUSED;
  await cancel();
  errors.mock.resetCalls();
  assert.equal(await paidMessage('in_1'), 'refund_failed');
  assert.deepEqual(alerts, [TOLD]); // in_2
  assert.match(lines(errors), /in_2/);
  assert.doesNotMatch(lines(errors), /in_1/);
});

test('a refund that comes back failed or cancelled, or a payment that can’t be found: “refund_failed”', async (t) => {
  const errors = quiet(t);
  for (const why of ['failed', 'canceled', 'no payment']) {
    reset();
    errors.mock.resetCalls();
    await supporter('open');
    paidMeanwhile();
    if (why === 'no payment') stripe.invoicePayments.list = async () => ({ data: [] });
    else stripe.refunds.create = async () => ({ id: 're_1', status: why });
    assert.deepEqual(await cancel(), { support: null, payment: 'refund_failed' }, why);
    assert.match(lines(errors), new RegExp(why));
    assert.equal(await endedMessage(), 'refund_failed');
    assert.deepEqual(alerts, [TOLD]);
  }
});

test('a “refund.failed” message about one of ours: logged, and the admins are told; anyone else’s is ignored', async (t) => {
  const errors = quiet(t);
  const failed = (metadata) => message('refund.failed', { id: 're_1', status: 'failed', failure_reason: 'expired_or_canceled_card', amount: 750, metadata });
  assert.equal(await failed(REFUND[0].metadata), 'refund_failed');
  assert.deepEqual(alerts, [TOLD]);
  assert.match(lines(errors), /re_1.*in_2.*cal.*expired_or_canceled_card/);
  loggedSafely(errors);

  errors.mock.resetCalls();
  for (const metadata of [{}, null, { ...REFUND[0].metadata, stage: 'uat' }]) assert.equal(await failed(metadata), 'ignored');
  assert.equal(alerts.length, 1);
  assert.equal(errors.mock.callCount(), 0);
  assert.deepEqual(stripe.calls, []);
});

test('Stripe can’t be reached for the refund during a message: it throws, so Stripe sends it again', async (t) => {
  quiet(t);
  await supporter('open');
  cannotVoid();
  await cancel();
  pay('in_2');
  for (const type of ['StripeConnectionError', 'StripeAPIError', 'StripeRateLimitError', 'StripeIdempotencyError', 'StripeAuthenticationError']) {
    stripe.failOn['refunds.create'] = stripeError(type);
    for (const send of [endedMessage, paidMessage]) await assert.rejects(send(), { type });
  }
  assert.deepEqual(alerts, []);
  stripe.failOn = {};
  assert.equal(await endedMessage(), 'refunded');
});

test('never refunded', async (t) => {
  quiet(t);
  const cases = {
    'cancelled later in the month': async () => {
      await supporter('paid');
      await cancel(false);
      stripe.subscriptions.rows[0].status = 'canceled'; // the month ran out
    },
    'cancelled after a failed payment, which then went through': async () => {
      await supporter('open', { status: 'past_due' });
      cannotVoid();
      assert.deepEqual(await cancel(), { support: null, payment: null });
      pay('in_2');
    },
    'account deleted in the first hour': async () => {
      await supporter('draft');
      await endSupport('cal');
      assert.deepEqual(argsOf('subscriptions.cancel'), [['sub_1', { invoice_now: false, prorate: false }]]);
      pay('in_2');
    },
    'account deleted after the payment': async () => {
      await supporter('paid');
      await endSupport('cal');
    },
    'ended in the dashboard': async () => {
      await supporter('paid', { status: 'canceled', cancellation_details: { comment: 'Asked by email' } });
    },
    'still going': async () => {
      await supporter('paid');
    },
    'another stage’s': async () => {
      await supporter('paid', { status: 'canceled', cancellation_details: { comment: NOTE }, metadata: { userId: 'cal', stage: 'uat' } });
      db.supporter.rows.length = 0;
    },
    'a first payment': async () => {
      await supporter(null, { status: 'canceled', cancellation_details: { comment: NOTE } });
    }
  };
  for (const [why, setUp] of Object.entries(cases)) {
    reset();
    await setUp();
    stripe.calls.length = 0;
    await endedMessage();
    for (const { id } of stripe.invoices.rows) assert.equal(await paidMessage(id), 'ignored', why);
    assert.deepEqual(changes(), [], why);
    assert.deepEqual(stripe.refunds.rows, [], why);
    assert.deepEqual(alerts, [], why);
  }
});

// Nothing left to pay

// Everything that ends a subscription at once. Theirs is failing, so its last
// invoice is open.
const failing = () => supporter('open', { status: 'past_due' });
const gone = (user) => async () => {
  if (user) await db.user.create({ data: { id: 'cal', ...user } });
  else db.supporter.rows.length = 0;
  await message('customer.subscription.updated', stripe.subscriptions.rows[0]);
};
const WAYS = {
  'their own cancel': async () => assert.deepEqual(await cancel(), { support: null, payment: null }),
  'leaving, or being removed': () => endSupport('cal'),
  'made a placeholder': () => endSupport('cal', { removeRow: true }),
  'a message about someone gone': gone(),
  'a message about a placeholder': gone({ isPlaceholder: true }),
  'a customer nobody here has now': () => dropCustomer('cus_cal')
};

test('ended at once, in any way: cancelled first, then what’s unpaid is voided', async (t) => {
  quiet(t);
  for (const [way, end] of Object.entries(WAYS)) {
    reset();
    await failing();
    invoice('in_3', 'open'); // and a second month
    invoice('in_4', 'draft');
    await end();
    assert.deepEqual(changes(), ['subscriptions.cancel', 'invoices.voidInvoice', 'invoices.voidInvoice'], way);
    assert.deepEqual(['in_1', 'in_2', 'in_3', 'in_4'].map(statusOf), ['paid', 'void', 'void', 'draft'], way);
    assert.equal(stripe.subscriptions.rows[0].status, 'canceled', way);
  }
});

test('voiding fails: that never gets in the way, only ids are logged, and the message about the cancellation finishes it', async (t) => {
  const errors = quiet(t);
  const refused = stripeError('StripePermissionError', { message: 'cal@example.com, sk_test_madeup' });
  for (const [way, end] of Object.entries(WAYS)) {
    for (const [name, error] of [['invoices.voidInvoice', DOWN], ['invoices.voidInvoice', refused], ['invoices.list', DOWN]]) {
      const why = `${way}, ${name}, ${error.type}`;
      reset();
      errors.mock.resetCalls();
      await failing();
      stripe.failOn[name] = (asked) => (name === 'invoices.list' && asked.status !== 'open' ? null : error);
      await end();
      assert.deepEqual([stripe.subscriptions.rows[0].status, statusOf('in_2')], ['canceled', 'open'], why);
      if (way !== 'a customer nobody here has now') assert.ok(db.supporter.rows.every((row) => row.status === 'canceled'), why);
      assert.match(lines(errors), new RegExp(`void.*sub_1.*${error.type}`), why);
      loggedSafely(errors);

      // Until that works, Stripe is told to send it again.
      await assert.rejects(endedMessage(), (thrown) => thrown === error, why);
      stripe.failOn = {};
      await endedMessage();
      assert.equal(statusOf('in_2'), 'void', why);
      stripe.calls.length = 0;
      await endedMessage();
      assert.deepEqual(changes(), [], why);
    }
  }
});

test('ended at Stripe, by hand or after its last try: the message voids what’s unpaid, also for someone gone', async () => {
  const people = {
    'a member': () => db.user.create({ data: { id: 'cal' } }),
    'a placeholder': () => db.user.create({ data: { id: 'cal', isPlaceholder: true } }),
    'someone gone': () => { db.supporter.rows.length = 0; }
  };
  for (const [who, setUp] of Object.entries(people)) {
    reset();
    await supporter('open', { status: 'canceled' });
    await setUp();
    await endedMessage();
    await endedMessage();
    assert.deepEqual(argsOf('invoices.voidInvoice'), [['in_2']], who);
    assert.deepEqual(['in_1', 'in_2'].map(statusOf), ['paid', 'void'], who);
    assert.deepEqual([stripe.refunds.rows, alerts], [[], []], who);
  }
});

test('only when it has ended, and only our own stage’s: nothing else is voided', async () => {
  for (const metadata of [{ userId: 'cal', stage: 'uat' }, {}, null]) {
    reset();
    await supporter('open', { status: 'canceled', metadata });
    db.supporter.rows.length = 0;
    await endedMessage();
    assert.deepEqual([changes(), statusOf('in_2')], [[], 'open']);
  }
  reset();
  await failing();
  await db.user.create({ data: { id: 'cal' } });
  await message('customer.subscription.updated', stripe.subscriptions.rows[0]);
  assert.deepEqual([changes(), statusOf('in_2')], [[], 'open']);
});

test('no longer open by the time it’s voided: not an error, and one that was paid in its first hour is refunded', async (t) => {
  const errors = quiet(t);
  for (const [status, before, answer] of [
    ['paid', 'past_due', null],
    ['void', 'past_due', null],
    ['uncollectible', 'past_due', null],
    ['paid', 'active', 'refunded'],
    ['void', 'active', 'stopped'],
    // It can still be paid, so it isn't "stopped".
    ['uncollectible', 'active', 'refund_due']
  ]) {
    const why = `${status}, ${before}`;
    reset();
    await supporter('open', { status: before });
    stripe.failOn['invoices.voidInvoice'] = () => {
      if (status === 'paid') pay('in_2');
      else stripe.invoices.rows[1].status = status;
      return stripeError('StripeInvalidRequestError', { message: 'cal@example.com' });
    };
    assert.deepEqual(await cancel(), { support: null, payment: answer }, why);
    await endedMessage();
    assert.equal(stripe.refunds.rows.length, answer === 'refunded' ? 1 : 0, why);
    assert.equal(errors.mock.callCount(), 0, why);
  }
});

test('Stripe won’t void it, and it’s still open: logged, and the message throws', async (t) => {
  const errors = quiet(t);
  await failing();
  const refusal = stripeError('StripeInvalidRequestError', { message: 'cal@example.com' });
  stripe.failOn['invoices.voidInvoice'] = refusal;
  assert.deepEqual(await cancel(), { support: null, payment: null });
  assert.match(lines(errors), /void.*sub_1.*StripeInvalidRequestError/);
  loggedSafely(errors);
  await assert.rejects(endedMessage(), (error) => error === refusal);
  assert.equal(db.supporter.rows[0].status, 'canceled');
});

test('one of theirs can’t be voided: the others still are, and the first error is the one thrown', async (t) => {
  quiet(t);
  const refusal = stripeError('StripeInvalidRequestError');
  for (const [why, failOn] of [
    ['no answer', { 'invoices.voidInvoice': (id) => id === 'in_3' && DOWN }],
    ['refused, and no answer on why', { 'invoices.voidInvoice': (id) => id === 'in_3' && refusal, 'invoices.retrieve': DOWN }],
    ['two of them', { 'invoices.voidInvoice': (id) => ({ in_3: DOWN, in_4: refusal })[id] }]
  ]) {
    reset();
    await failing();
    invoice('in_4', 'open');
    invoice('in_3', 'open'); // the newest, so it's tried first
    Object.assign(stripe.failOn, failOn);
    await cancel();
    assert.deepEqual(argsOf('invoices.voidInvoice'), [['in_3'], ['in_4'], ['in_2']], why);
    assert.deepEqual([statusOf('in_3'), statusOf('in_2')], ['open', 'void'], why);
    await assert.rejects(endedMessage(), (error) => error === DOWN, why);
  }
});

test('an older month can’t be voided, and this month’s was paid as they cancelled: the message refunds it all the same, once, and throws', async (t) => {
  quiet(t);
  await supporter('open');
  invoice('in_3', 'open');
  stripe.failOn = { 'subscriptions.cancel': () => { pay('in_3'); }, 'invoices.voidInvoice': DOWN, 'refunds.create': DOWN };
  assert.deepEqual(await cancel(), { support: null, payment: 'refund_due' });
  // Neither works yet.
  await assert.rejects(endedMessage(), (error) => error === DOWN);
  assert.equal(stripe.refunds.rows.length, 0);

  delete stripe.failOn['refunds.create'];
  for (let times = 0; times < 2; times += 1) {
    await assert.rejects(endedMessage(), (error) => error === DOWN);
    assert.deepEqual(stripe.refunds.rows.map((refund) => refund.payment_intent), ['pi_in_3']);
  }
  stripe.failOn = {};
  assert.equal(await endedMessage(), 'refunded');
  assert.deepEqual([statusOf('in_2'), stripe.refunds.rows.length, alerts], ['void', 1, []]);
});

test('the cancel itself fails: nothing is voided, as they’d be active again', async () => {
  await failing();
  stripe.failOn['subscriptions.cancel'] = DOWN;
  await assert.rejects(cancel(), (error) => error === DOWN);
  assert.deepEqual([changes(), statusOf('in_2')], [['subscriptions.cancel'], 'open']);
});

// The stand-in itself

test('the stand-in answers a refund’s key as Stripe does', async () => {
  const ask = (payment_intent, idempotencyKey) => stripe.refunds.create({ payment_intent }, { idempotencyKey });
  const first = await ask('pi_1', 'a');
  assert.deepEqual(await ask('pi_1', 'a'), first);
  await assert.rejects(ask('pi_2', 'a'), { type: 'StripeIdempotencyError' });
  await assert.rejects(ask('pi_1', 'b'), { code: 'charge_already_refunded' });
});

test('the stand-in voids as Stripe does: only what’s open or given up on, and a failing subscription is then active', async () => {
  await failing();
  invoice('in_3', 'uncollectible');
  invoice('in_4', 'draft');
  const voiding = (id) => stripe.invoices.voidInvoice(id);
  for (const id of ['in_1', 'in_4']) await assert.rejects(voiding(id), { type: 'StripeInvalidRequestError' });
  assert.equal((await voiding('in_3')).status, 'void');
  assert.equal((await voiding('in_2')).status, 'void');
  await assert.rejects(voiding('in_2'), { type: 'StripeInvalidRequestError' });
  await assert.rejects(voiding('in_none'), { code: 'resource_missing' });
  assert.equal(stripe.subscriptions.rows[0].status, 'active');
});
