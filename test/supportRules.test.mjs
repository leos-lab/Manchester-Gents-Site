// Unit tests for supporting the club (npm run test:unit): whether it's switched
// on, who counts as a supporter, and what pages read about them.
import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { db, load, reset } from './helpers/site.mjs';

const { isSupportOpen, publishableKey, siteOrigin, supportStage } = await load('lib/support/config.js');
const { isSupporter, pickSubscription, rowFromSubscription, supportView } = await load('lib/support/rules.js');
const { getSupport, shownSupporterIds, supportBoard } = await load('lib/support/members.js');

const JAN14 = Date.UTC(2027, 0, 14) / 1000;
const FEB14 = Date.UTC(2027, 1, 14) / 1000;

const DEV = 'https://dev.manchestergents.com';
const UAT = 'https://uat.manchestergents.com';
const PROD = 'https://www.manchestergents.com';

// Runs with these settings, then puts process.env back.
async function withEnv(settings, work) {
  const before = { ...process.env };
  for (const [key, value] of Object.entries(settings)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
  try {
    return await work();
  } finally {
    for (const key of Object.keys(settings)) {
      if (before[key] === undefined) delete process.env[key];
      else process.env[key] = before[key];
    }
  }
}

// The publishable key is the right one for the address, unless given.
const settings = (url, key, publishable = url === PROD ? 'pk_live_x' : 'pk_test_x') => ({
  NEXTAUTH_URL: url,
  STRIPE_SECRET_KEY: key,
  STRIPE_PUBLISHABLE_KEY: publishable,
  STRIPE_WEBHOOK_SECRET: 'whsec_x',
  STRIPE_PRODUCT_ID: 'prod_x'
});
const OPEN = settings(PROD, 'sk_live_x');

function sub({ id = 'sub_1', status = 'active', start_date = JAN14, cancel_at = null, cancel_at_period_end = false } = {}) {
  return {
    id,
    status,
    start_date,
    cancel_at,
    cancel_at_period_end,
    items: { data: [{ id: 'si_1', current_period_end: FEB14, price: { unit_amount: 750 } }] }
  };
}

const row = (extra) => ({
  status: 'active',
  amountPence: 750,
  since: new Date(JAN14 * 1000),
  paidUntil: new Date(FEB14 * 1000),
  endsAt: null,
  shown: true,
  ...extra
});

async function supporter(id, name, { photo = null, placeholder = false, ...extra } = {}) {
  await db.user.create({ data: { id, firstName: name, shareFirstName: true, instagramHandle: id, avatarUrl: photo, isPlaceholder: placeholder } });
  await db.supporter.create({ data: { userId: id, stripeCustomerId: `cus_${id}`, ...row(extra) } });
}

beforeEach(reset);

test('open only with all four settings, and only with the right kind of keys', async (t) => {
  const errors = t.mock.method(console, 'error', () => {});
  const open = (s) => withEnv(s, isSupportOpen);
  assert.equal(await open(settings(DEV, 'sk_test_x')), true);
  assert.equal(await open(settings(UAT, 'sk_test_x')), true);
  assert.equal(await open(settings(PROD, 'sk_live_x')), true);
  assert.equal(await open(settings(PROD, 'rk_live_x')), true);
  assert.equal(errors.mock.callCount(), 0);

  for (const [url, key, publishable] of [
    [DEV, 'sk_live_secret'],
    [DEV, 'rk_live_secret'],
    [UAT, 'sk_live_secret'],
    [PROD, 'sk_test_secret'],
    [DEV, 'sk_test_x', 'pk_live_secret'],
    [UAT, 'sk_test_x', 'pk_live_secret'],
    [PROD, 'sk_live_x', 'pk_test_secret'],
    // The secret key in the wrong place would be sent to every browser.
    [DEV, 'sk_test_secret', 'sk_test_secret'],
    [PROD, 'sk_live_secret', 'sk_live_secret']
  ]) {
    for (let n = 0; n < 2; n += 1) assert.equal(await open(settings(url, key, publishable)), false, `${url} ${key} ${publishable}`);
  }
  // Once for each stage, not for each page anyone opens.
  assert.deepEqual(errors.mock.calls.map((c) => c.arguments), ['dev', 'uat', 'prod'].map((stage) => [`Supporting the club is off: a Stripe key is the wrong kind for ${stage}.`]));

  errors.mock.resetCalls();
  for (const missing of ['STRIPE_SECRET_KEY', 'STRIPE_PUBLISHABLE_KEY', 'STRIPE_WEBHOOK_SECRET', 'STRIPE_PRODUCT_ID']) {
    assert.equal(await open({ ...OPEN, [missing]: undefined }), false, missing);
  }
  assert.equal(errors.mock.callCount(), 0, 'switched off is not an error');
});

test('the key for the browser is the publishable one', async () => {
  assert.equal(await withEnv(settings(DEV, 'sk_test_x'), publishableKey), 'pk_test_x');
});

test('which copy of the site this is comes from NEXTAUTH_URL', async () => {
  for (const [url, stage, origin] of [
    [`${DEV}/`, 'dev', DEV],
    [UAT, 'uat', UAT],
    [PROD, 'prod', PROD],
    [undefined, 'dev', 'http://localhost:3000']
  ]) {
    await withEnv({ NEXTAUTH_URL: url }, () => {
      assert.equal(supportStage(), stage, `${url}`);
      assert.equal(siteOrigin(), origin, `${url}`);
    });
  }
});

test('who counts as a supporter', () => {
  for (const [status, yes] of [['active', true], ['past_due', true], ['canceled', false], ['unpaid', false], ['incomplete', false], [null, false]]) {
    assert.equal(isSupporter({ status }), yes, `${status}`);
  }
  assert.equal(isSupporter(null), false);
});

test('the row comes from Stripe’s subscription', () => {
  assert.deepEqual(rowFromSubscription(sub()), {
    subscriptionId: 'sub_1',
    status: 'active',
    amountPence: 750,
    since: new Date(JAN14 * 1000),
    paidUntil: new Date(FEB14 * 1000),
    endsAt: null
  });
});

test('cancelled either way Stripe records it', () => {
  assert.deepEqual(rowFromSubscription(sub({ cancel_at_period_end: true })).endsAt, new Date(FEB14 * 1000));
  assert.deepEqual(rowFromSubscription(sub({ cancel_at: FEB14 })).endsAt, new Date(FEB14 * 1000));
});

test('two subscriptions: the oldest live one; none live: the newest', () => {
  const older = sub({ id: 'older', start_date: JAN14 });
  const newer = sub({ id: 'newer', status: 'past_due', start_date: FEB14 });
  const gone = sub({ id: 'gone', status: 'canceled', start_date: JAN14 - 100 });
  const goneLater = sub({ id: 'gone_later', status: 'incomplete_expired', start_date: FEB14 + 100 });
  for (const subs of [[older, newer, gone, goneLater], [goneLater, gone, newer, older]]) {
    assert.equal(pickSubscription(subs).id, 'older');
  }
  for (const subs of [[gone, goneLater], [goneLater, gone]]) {
    assert.equal(pickSubscription(subs).id, 'gone_later');
  }
  assert.equal(pickSubscription([]), null);
});

test('two that go on: one that’s paid for before one that’s failing, then the oldest', () => {
  const failing = sub({ id: 'failing', status: 'past_due', start_date: JAN14 - 100 });
  const older = sub({ id: 'older' });
  const newer = sub({ id: 'newer', start_date: FEB14 });
  for (const subs of [[failing, older, newer], [newer, older, failing]]) assert.equal(pickSubscription(subs).id, 'older');
  // One that's ending still comes last.
  const ending = sub({ id: 'ending', start_date: JAN14 - 200, cancel_at_period_end: true });
  for (const subs of [[failing, ending], [ending, failing]]) assert.equal(pickSubscription(subs).id, 'failing');
});

test('the subscription that counts: one that will charge them again before one that’s ending', () => {
  const renewing = sub({ id: 'renewing', start_date: FEB14 });
  for (const ending of [{ cancel_at_period_end: true, cancel_at: FEB14 }, { cancel_at_period_end: true }, { cancel_at: FEB14 }]) {
    const older = sub({ id: 'older', ...ending });
    const newer = sub({ id: 'newer', start_date: FEB14 + 100, ...ending });
    for (const subs of [[older, renewing, newer], [newer, renewing, older]]) assert.equal(pickSubscription(subs).id, 'renewing');
    for (const subs of [[older, newer], [newer, older]]) assert.equal(pickSubscription(subs).id, 'older');
  }
});

test('what they see', (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.UTC(2027, 1, 5) });
  const since = '2027-01-14T00:00:00.000Z';
  const next = '2027-02-14T00:00:00.000Z';
  assert.deepEqual(supportView(row()), { state: 'active', amountPence: 750, since, nextPayment: next, endsAt: null, refundable: false, shown: true });
  assert.deepEqual(supportView(row({ status: 'past_due', shown: false })), { state: 'failed', amountPence: 750, since, nextPayment: null, endsAt: null, refundable: false, shown: false });
  const ends = { amountPence: 750, since, nextPayment: null, endsAt: next, refundable: false, shown: true };
  assert.deepEqual(supportView(row({ endsAt: new Date(FEB14 * 1000) })), { state: 'ending', ...ends });
  // Stripe may still try the card until then, so this isn't "you won't be charged again".
  assert.deepEqual(supportView(row({ status: 'past_due', endsAt: new Date(FEB14 * 1000) })), { state: 'failed', ...ends });
  assert.equal(supportView(row({ status: 'canceled' })), null);
  assert.equal(supportView(null), null);
});

test('a member’s own support', async () => {
  await supporter('cal', 'Cal', { status: 'past_due' });
  assert.equal((await getSupport('cal')).state, 'failed');
  assert.equal(await getSupport('nobody'), null);
});

test('the board: hidden supporters count but aren’t named; names A to Z whatever photos they have; placeholders left out', async () => {
  await supporter('zed', 'Zed', { photo: 'z.jpg' });
  await supporter('adeel', 'Adeel');
  await supporter('ben', 'Ben', { shown: false });
  await supporter('gone', 'Gone', { status: 'canceled' });
  await supporter('cal', 'Cal', { status: 'past_due' });
  await supporter('ghost', 'Ghost', { placeholder: true });

  const board = await supportBoard(new Date('2027-01-20T12:00:00Z'));
  assert.equal(board.count, 4);
  assert.deepEqual(board.named, [
    { id: 'adeel', name: 'Adeel', avatarUrl: null },
    { id: 'cal', name: 'Cal', avatarUrl: null },
    { id: 'zed', name: 'Zed', avatarUrl: 'z.jpg' }
  ]);
  assert.equal(board.quiet, 1);
  // Zed, Adeel and Ben are paying; Cal's payment is failing.
  assert.equal(board.summary.showTotal, true);
  assert.equal(board.summary.count, 4);
  assert.match(board.summary.line, /about £20 of the £47/);
  assert.equal(board.costs.pounds, 47);
});

test('the board: a failing payment counts the person, not their money', async () => {
  await supporter('adeel', 'Adeel');
  await supporter('ben', 'Ben');
  await supporter('cal', 'Cal', { status: 'past_due' });
  const { count, summary } = await supportBoard();
  assert.equal(count, 3);
  assert.equal(summary.showTotal, false);
});

test('badges: only shown, live supporters; nobody at all when support is off', async (t) => {
  await supporter('adeel', 'Adeel');
  await supporter('ben', 'Ben', { shown: false });
  await supporter('cal', 'Cal', { status: 'past_due' });
  await supporter('gone', 'Gone', { status: 'canceled' });
  await supporter('zed', 'Zed');
  const ids = ['adeel', 'ben', 'cal', 'gone', 'nobody'];

  await withEnv(OPEN, async () => {
    assert.deepEqual(await shownSupporterIds(ids), new Set(['adeel', 'cal']));
    const read = t.mock.method(db.supporter, 'findMany');
    assert.deepEqual(await shownSupporterIds([]), new Set());
    assert.equal(read.mock.callCount(), 0);
  });
  await withEnv({ ...OPEN, STRIPE_SECRET_KEY: undefined }, async () => {
    assert.deepEqual(await shownSupporterIds(ids), new Set());
  });
});
