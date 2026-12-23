// Unit tests for leaving the club while supporting it (npm run test:unit):
// payments end before anything else, and if Stripe can't confirm that, nothing
// is deleted. Whoever never paid leaves nothing at Stripe, and a placeholder's
// earlier owner is signed out for good. Through the real routes; Stripe and
// Pinstripe are stand-ins.
import { beforeEach, mock, test } from 'node:test';
import assert from 'node:assert/strict';
import bcrypt from 'bcryptjs';
import { alerts, appToken, call, cookie, db, load, mail, notices, reset, stripe, stripeError } from './helpers/site.mjs';

// Past everyone's first 14 days, when cancelling is a refund
// (supportFirstDays.test.mjs).
mock.timers.enable({ apis: ['Date'], now: new Date('2027-02-05T10:00:00Z') });

Object.assign(process.env, {
  STRIPE_SECRET_KEY: 'sk_test_madeup',
  PINSTRIPE_API_URL: 'https://pinstripe.test',
  PINSTRIPE_MANAGEMENT_TOKEN: 'madeup'
});

const { DELETE: deleteMe, GET: getMe } = await load('app/api/v1/me/route.js');
const { POST: register } = await load('app/api/register/route.js');
const { POST: signInApp } = await load('app/api/v1/auth/login/route.js');
const { POST: resetPassword } = await load('app/api/auth/reset-password/route.js');
const { createPasswordResetToken } = await load('lib/passwordReset.js');
const admin = await load('app/api/admin/members/[userId]/route.js');
const { confirmEmail, sendEmailConfirmation } = await load('lib/emailVerification.js');
const { handleEvent } = await load('lib/support/messages.js');
const { startSupport } = await load('lib/support/service.js');

// What was called, in order.
const log = [];
let photosFail = false;
globalThis.fetch = async (url, { method }) => {
  log.push(`photos ${method} ${new URL(url).pathname}`);
  if (photosFail) return Response.json({ success: false }, { status: 500 });
  return Response.json({ success: true, data: {} });
};
for (const name of ['delete', 'update']) {
  const real = db.user[name];
  db.user[name] = async (query) => {
    log.push(`user.${name}`);
    return real(query);
  };
}
const removeRow = db.supporter.delete;
db.supporter.delete = async (query) => {
  log.push('supporter.delete');
  return removeRow(query);
};
db.linkPreview = { findMany: async () => [] };

const DOWN = stripeError('StripeConnectionError', { message: 'No answer about cal@example.com (sk_test_madeup)' });
const PASSWORD = 'a good password';
const passwordHash = await bcrypt.hash(PASSWORD, 4);
const PHOTOS = 'photos DELETE /api/sites/manchestergents/members/cal';
const PAYMENTS_END = ['customers.retrieve', 'checkout.sessions.list', 'subscriptions.list', 'subscriptions.cancel'];
const UNPAID = 'invoices.list'; // what's left to pay of the one that has ended
const EVER_PAID = 'invoices.list';

const person = (id, extra) =>
  db.user.create({ data: { id, email: `${id}@example.com`, firstName: 'Cal', instagramHandle: id, passwordHash, emailVerifiedAt: new Date(), welcomeEmailSentAt: new Date(), ...extra } });
const boss = () => person('boss', { role: 'ADMIN' });

async function supporter(extra) {
  const user = await person('cal', extra);
  await db.supporter.create({ data: { userId: 'cal', stripeCustomerId: 'cus_cal', subscriptionId: 'sub_1', status: 'active' } });
  payingAtStripe();
  return user;
}
const payingAtStripe = () => {
  stripe.subscriptions.rows.push({ id: 'sub_1', customer: 'cus_cal', status: 'active', start_date: 1, cancel_at: null, items: { data: [{ id: 'si_1', current_period_end: 2, price: { unit_amount: 499 } }] } });
  stripe.invoices.rows.push({ id: 'in_1', customer: 'cus_cal', status: 'paid' });
};
// They opened the payment window, and as far as our row knows never paid.
async function opened(ago, extra) {
  const user = await person('cal', extra);
  await db.supporter.create({ data: { userId: 'cal', stripeCustomerId: 'cus_cal', checkoutAt: new Date(Date.now() - ago) } });
  return user;
}

const found = (id = 'cal') => db.user.rows.find((user) => user.id === id);
const leave = async (user, password = PASSWORD) => call(deleteMe, { method: 'DELETE', body: { password }, token: await appToken(user) });
const remove = () => call(admin.DELETE, { method: 'DELETE', params: { userId: 'cal' } });
const patch = (body, userId = 'cal') => call(admin.PATCH, { method: 'PATCH', body, params: { userId } });
const reply = ({ status, json }) => [status, json];
const signUp = (extra) =>
  call(register, {
    body: {
      ...Object.fromEntries(['termsConsentCulture', 'termsSafeSpace', 'termsNoHate', 'termsPrivacy', 'termsGuidelines', 'photoNoticeAgreed', 'ageConfirmed', 'shareFirstName'].map((name) => [name, true])),
      email: 'new@example.com',
      password: 'another good password',
      instagramHandle: 'cal',
      firstName: 'New',
      lastName: 'Gent',
      profilePhotoUrl: 'pinstripe:1',
      profilePhotoOriginalUrl: 'pinstripe:1'
    },
    ...extra
  });
const at = (name) => stripe.calls.filter((c) => c[0] === name).map(([, ...args]) => args);
const linesOf = (errors) => errors.mock.calls.map((c) => c.arguments.map(String).join(' ')).join('\n');
async function withoutKey(work) {
  const key = process.env.STRIPE_SECRET_KEY;
  delete process.env.STRIPE_SECRET_KEY;
  try {
    return await work();
  } finally {
    process.env.STRIPE_SECRET_KEY = key;
  }
}

// The log line says which member and what kind of failure, never who they are.
function loggedSafely(errors) {
  const lines = errors.mock.calls.map((c) => c.arguments.join(' ')).join('\n');
  assert.match(lines, /cal.*StripeConnectionError/);
  assert.doesNotMatch(lines, /@|sk_|Cal\b/);
}

const fresh = () => {
  reset();
  log.length = 0;
  photosFail = false;
  cookie.admin = { user: { id: 'boss', role: 'ADMIN' } };
  const push = (entry) => {
    log.push(entry[0]);
    return Array.prototype.push.call(stripe.calls, entry);
  };
  Object.defineProperty(stripe.calls, 'push', { value: push });
};
beforeEach(fresh);

test('deleting your own account: payments end, then photos, then the account', async () => {
  const user = await supporter();
  assert.deepEqual(reply(await leave(user)), [200, { deleted: true }]);
  assert.deepEqual(log, [...PAYMENTS_END, UNPAID, EVER_PAID, PHOTOS, 'user.delete']);
  assert.equal(found(), undefined);
});

test('Stripe down: 503 “Couldn’t delete your account just now. Please try again.”; photos and account still there', async (t) => {
  const errors = t.mock.method(console, 'error', () => {});
  const user = await supporter();
  stripe.fail = DOWN;
  assert.deepEqual(reply(await leave(user)), [503, { error: 'Couldn’t delete your account just now. Please try again.' }]);
  assert.deepEqual(log, ['customers.retrieve']); // no photos, no delete
  assert.ok(found());
  loggedSafely(errors);
});

test('wrong password, or the only admin: Stripe isn’t touched', async () => {
  const user = await supporter();
  assert.equal((await leave(user, 'wrong')).status, 403);
  user.role = 'ADMIN';
  assert.equal((await leave(user)).status, 409);
  assert.deepEqual(log, []);
  assert.ok(found());
});

test('an admin removing a member: payments end first; Stripe down → 503 “Couldn’t remove this member just now. Please try again.”, member still there', async (t) => {
  const errors = t.mock.method(console, 'error', () => {});
  await boss();
  await supporter();
  stripe.failOn['subscriptions.cancel'] = DOWN;
  assert.deepEqual(reply(await remove()), [503, { error: 'Couldn’t remove this member just now. Please try again.' }]);
  assert.deepEqual(log, PAYMENTS_END);
  assert.ok(found());
  loggedSafely(errors);

  log.length = 0;
  delete stripe.failOn['subscriptions.cancel'];
  assert.deepEqual(reply(await remove()), [200, { success: true }]);
  assert.deepEqual(log, [...PAYMENTS_END, UNPAID, EVER_PAID, PHOTOS, 'user.delete']);
  assert.equal(found(), undefined);
});

test('an admin removing a member: if their photos can’t be deleted, nothing is removed and it can be tried again', async (t) => {
  t.mock.method(console, 'error', () => {});
  await boss();
  await person('cal');
  photosFail = true;
  assert.deepEqual(reply(await remove()), [503, { error: 'Couldn’t remove this member just now. Please try again.' }]);
  assert.deepEqual(log, [PHOTOS]);
  assert.ok(found());

  log.length = 0;
  photosFail = false;
  assert.deepEqual(reply(await remove()), [200, { success: true }]);
  assert.deepEqual(log, [PHOTOS, 'user.delete']);
  assert.equal(found(), undefined);
});

test('an admin trying to remove themselves: Stripe isn’t touched', async () => {
  await supporter();
  cookie.admin = { user: { id: 'cal', role: 'ADMIN' } };
  assert.equal((await remove()).status, 409);
  assert.deepEqual(log, []);
});

test('made a placeholder: payments end first; Stripe down → 503, still not a placeholder', async (t) => {
  const errors = t.mock.method(console, 'error', () => {});
  await supporter();
  stripe.failOn['subscriptions.cancel'] = DOWN;
  const body = { isPlaceholder: true, firstName: 'Calvin', email: 'new@example.com' };
  assert.deepEqual(reply(await patch(body)), [503, { error: 'Couldn’t save this member just now. Please try again.' }]);
  assert.deepEqual(log, PAYMENTS_END); // nothing saved
  assert.deepEqual([found().isPlaceholder, found().firstName, found().email], [false, 'Cal', 'cal@example.com']);
  loggedSafely(errors);

  log.length = 0;
  delete stripe.failOn['subscriptions.cancel'];
  assert.equal((await patch({ isPlaceholder: true })).status, 200);
  // Their row goes last of all that's theirs at Stripe; the second update signs them out.
  assert.deepEqual(log, [...PAYMENTS_END, UNPAID, EVER_PAID, 'supporter.delete', 'user.update', 'user.update']);
  assert.deepEqual([found().isPlaceholder, db.supporter.rows], [true, []]);
  assert.deepEqual(at('customers.del'), [], 'their paid records stay');
});

test('made a placeholder, but the row can’t be removed: the same 503, still a member, and saving again finishes it', async (t) => {
  const errors = t.mock.method(console, 'error', () => {});
  await supporter();
  t.mock.method(db.supporter, 'delete', async () => { throw new Error('The database is down.'); }, { times: 1 });
  assert.deepEqual(reply(await patch({ isPlaceholder: true })), [503, { error: 'Couldn’t save this member just now. Please try again.' }]);
  assert.deepEqual([found().isPlaceholder, db.supporter.rows[0].status, stripe.subscriptions.rows[0].status], [false, 'canceled', 'canceled']);
  assert.match(linesOf(errors), /member cal/);
  assert.equal((await patch({ isPlaceholder: true })).status, 200);
  assert.deepEqual([found().isPlaceholder, db.supporter.rows], [true, []]);
  assert.equal(at('subscriptions.cancel').length, 1);
});

test('made a placeholder just as they open the payment window again: 503, and saving again closes that page', async (t) => {
  t.mock.method(console, 'error', () => {});
  const user = await supporter();
  const { list } = stripe.invoices;
  t.mock.method(stripe.invoices, 'list', async (...args) => {
    await startSupport(user, 499);
    return list(...args);
  }, { times: 1 });
  assert.equal((await patch({ isPlaceholder: true })).status, 503);
  const [page] = stripe.checkout.sessions.rows;
  assert.deepEqual([found().isPlaceholder, db.supporter.rows.length, page.status], [false, 1, 'open']);

  assert.equal((await patch({ isPlaceholder: true })).status, 200);
  assert.deepEqual([found().isPlaceholder, db.supporter.rows, page.status], [true, [], 'expired']);
});

test('made a placeholder, but saving that fails: nothing goes on being charged, and saving again finishes it', async (t) => {
  t.mock.method(console, 'error', () => {});
  await supporter();
  t.mock.method(db.user, 'update', async () => { throw new Error('The database is down.'); }, { times: 1 });
  assert.equal((await patch({ isPlaceholder: true })).status, 500);
  assert.deepEqual([found().isPlaceholder, stripe.subscriptions.rows[0].status, db.supporter.rows], [false, 'canceled', []]);
  assert.equal((await patch({ isPlaceholder: true })).status, 200);
  assert.equal(found().isPlaceholder, true);
});

test('made a placeholder while a payment of theirs gets in between: it’s ended before the save is done, or the admin is told to try again', async (t) => {
  t.mock.method(console, 'error', () => {});
  for (const down of [false, true]) {
    fresh();
    await person('cal');
    const { update } = db.user;
    t.mock.method(db.user, 'update', async (query) => {
      // As Stripe's message about it leaves things.
      await db.supporter.create({ data: { userId: 'cal', stripeCustomerId: 'cus_cal', subscriptionId: 'sub_1', status: 'active' } });
      payingAtStripe();
      if (down) stripe.failOn['subscriptions.cancel'] = DOWN;
      return update(query);
    }, { times: 1 });
    assert.equal((await patch({ isPlaceholder: true })).status, down ? 503 : 200);
    if (down) {
      assert.deepEqual([found().isPlaceholder, db.supporter.rows.length], [true, 1]);
      stripe.failOn = {};
      assert.equal((await patch({ isPlaceholder: true })).status, 200);
    }
    assert.deepEqual([stripe.subscriptions.rows[0].status, db.supporter.rows], ['canceled', []]);
  }
});

test('late messages about someone made a placeholder: nothing to end, and no row comes back', async () => {
  const user = await supporter();
  assert.equal((await patch({ isPlaceholder: true })).status, 200);
  const [sub] = stripe.subscriptions.rows;
  for (const [type, object] of [
    ['customer.subscription.deleted', { ...sub, metadata: { userId: 'cal', stage: 'prod' } }],
    ['customer.subscription.updated', { ...sub, status: 'active', metadata: { userId: 'cal', stage: 'prod' } }],
    ['checkout.session.completed', { id: 'cs_1', customer: 'cus_cal', metadata: {} }]
  ]) {
    for (const isPlaceholder of [true, false]) {
      user.isPlaceholder = isPlaceholder;
      assert.equal(await handleEvent({ type, data: { object: structuredClone(object) } }), 'ignored', type);
      assert.deepEqual([db.supporter.rows, alerts], [[], []], type);
    }
  }
});

test('made a full member again, with a new address: joining makes a new Stripe customer, and the old one never hears of it', async () => {
  await supporter();
  assert.equal((await patch({ isPlaceholder: true })).status, 200);
  stripe.calls.length = 0;
  assert.equal((await patch({ isPlaceholder: false, email: 'someone@example.com' })).status, 200);
  assert.deepEqual(stripe.calls, []);
  await startSupport({ id: 'cal', email: 'someone@example.com' }, 499);
  assert.equal(at('customers.create')[0][0].email, 'someone@example.com');
  assert.deepEqual(db.supporter.rows.map((row) => row.stripeCustomerId), ['cus_1']);
  assert.ok(!JSON.stringify(stripe.calls).includes('cus_cal'));
});

test('saving a placeholder again, or making one a member, leaves Stripe alone', async () => {
  await person('cal', { isPlaceholder: true });
  assert.equal((await patch({ isPlaceholder: true })).status, 200);
  assert.equal((await patch({ isPlaceholder: false })).status, 200);
  assert.deepEqual(new Set(log), new Set(['user.update']));
});

test('a placeholder with a row left over: any save ends what’s live and clears it first, or says to try again', async (t) => {
  t.mock.method(console, 'error', () => {});
  for (const body of [{ firstName: 'Calvin' }, { isPlaceholder: true }, { isPlaceholder: false, email: 'new@example.com' }]) {
    fresh();
    await supporter({ isPlaceholder: true });
    stripe.fail = DOWN;
    assert.equal((await patch(body)).status, 503);
    assert.deepEqual([found().isPlaceholder, found().firstName, db.supporter.rows.length], [true, 'Cal', 1]);
    stripe.fail = null;
    assert.equal((await patch(body)).status, 200);
    assert.deepEqual([stripe.subscriptions.rows[0].status, db.supporter.rows, at('customers.update')], ['canceled', [], []]);
  }
});

test('an ordinary save of a member never looks at their support', async (t) => {
  await supporter();
  const look = t.mock.method(db.supporter, 'findUnique');
  assert.equal((await patch({ firstName: 'Calvin', isPlaceholder: false })).status, 200);
  assert.equal(look.mock.callCount(), 0);
  assert.deepEqual([log, db.supporter.rows[0].status], [['user.update'], 'active']);
});

test('signing up on a placeholder’s handle: the earlier person’s Stripe customer isn’t passed on', async () => {
  await supporter();
  await person('bob');
  await db.supporter.create({ data: { userId: 'bob', stripeCustomerId: 'cus_bob' } });
  assert.equal((await patch({ isPlaceholder: true })).status, 200);

  log.length = 0;
  const { status, json } = await signUp();
  assert.deepEqual([status, json.user?.id, found().isPlaceholder], [201, 'cal', false], json.error);
  assert.deepEqual(db.supporter.rows.map((row) => row.userId), ['bob']);
  // Signed out, then claimed. Nothing is left to ask Stripe about.
  assert.deepEqual(log, ['user.update', 'user.update']);
  assert.ok(!stripe.deleted.size);
});

test('a member who doesn’t exist: 404, and Stripe isn’t asked', async () => {
  assert.equal((await patch({ isPlaceholder: true }, 'nobody')).status, 404);
  assert.deepEqual(log, []);
});

test('no support row: all three work with Stripe down', async () => {
  stripe.fail = DOWN;
  await boss();
  await person('cal');
  assert.equal((await patch({ isPlaceholder: true })).status, 200);
  assert.equal((await remove()).status, 200);
  const user = await person('cal');
  assert.equal((await leave(user)).status, 200);
  assert.equal(found(), undefined);
  assert.deepEqual(stripe.calls.length, 0);
});

const told = () => stripe.calls.filter(([name]) => name === 'customers.update').map(([, ...args]) => args);

test('a new email set by an admin reaches Stripe; Stripe down doesn’t stop the change', async (t) => {
  const errors = t.mock.method(console, 'error', () => {});
  await supporter();
  assert.equal((await patch({ email: 'new@example.com' })).status, 200);
  assert.deepEqual(log, ['user.update', 'customers.update']); // saved first
  assert.deepEqual(told(), [['cus_cal', { email: 'new@example.com' }]]);

  stripe.fail = DOWN;
  assert.equal((await patch({ email: 'newer@example.com' })).status, 200);
  assert.equal(found().email, 'newer@example.com');
  loggedSafely(errors);
});

test('an admin saving the same email, capitals aside, tells Stripe nothing', async () => {
  await supporter({ email: 'Cal@Example.com' });
  assert.equal((await patch({ email: 'cal@example.com', firstName: 'Calvin' })).status, 200);
  assert.deepEqual(told(), []);
});

const link = async (user) => {
  await sendEmailConfirmation(user);
  return mail.at(-1).text.match(/\/verify-email\?token=([0-9a-f]{64})/)[1];
};

test('a new email, once confirmed, reaches Stripe; Stripe down doesn’t stop the change', async (t) => {
  const errors = t.mock.method(console, 'error', () => {});
  const user = await supporter({ emailVerifiedAt: null });
  user.email = 'changed@example.com';
  const token = await link(user);
  assert.deepEqual(told(), []); // not until it's confirmed
  assert.equal(await confirmEmail(token), 'verified');
  assert.deepEqual(told(), [['cus_cal', { email: 'changed@example.com' }]]);
  assert.equal(await confirmEmail(token), 'already');
  assert.equal(told().length, 1);

  user.emailVerifiedAt = null;
  user.email = 'new@example.com';
  stripe.fail = DOWN;
  assert.equal(await confirmEmail(await link(user)), 'verified');
  assert.ok(user.emailVerifiedAt);
  loggedSafely(errors);
});

// A key that doesn't know the customer

// Every way of leaving: what it answers when it works, and whether it did.
const WAYS = {
  'their own account': { go: async () => leave(found()), done: () => !found(), words: 'Couldn’t delete your account just now. Please try again.' },
  'removed by an admin': { go: remove, done: () => !found(), words: 'Couldn’t remove this member just now. Please try again.' },
  'made a placeholder': { go: () => patch({ isPlaceholder: true }), done: () => found().isPlaceholder, words: 'Couldn’t save this member just now. Please try again.' }
};

test('a key from another account: nobody who’s paying can leave, and nothing is wiped', async (t) => {
  const errors = t.mock.method(console, 'error', () => {});
  for (const [way, { go, done, words }] of Object.entries(WAYS)) {
    fresh();
    errors.mock.resetCalls();
    await supporter();
    stripe.unknown.add('cus_cal');
    const before = structuredClone(db.supporter.rows);
    assert.deepEqual(reply(await go()), [503, { error: words }], way);
    assert.equal(done(), false, way);
    assert.deepEqual(db.supporter.rows, before, way);
    assert.match(linesOf(errors), /member cal.*no customer cus_cal/, way);
    assert.doesNotMatch(linesOf(errors), /@|sk_/, way);
  }
});

test('their last payment failed: nothing is left to pay, and trouble with that never keeps them here', async (t) => {
  const errors = t.mock.method(console, 'error', () => {});
  for (const [way, { go, done }] of Object.entries(WAYS)) {
    for (const down of [false, true]) {
      fresh();
      errors.mock.resetCalls();
      await supporter();
      stripe.subscriptions.rows[0].status = 'past_due';
      stripe.invoices.rows.push({ id: 'in_2', customer: 'cus_cal', status: 'open', parent: { subscription_details: { subscription: 'sub_1' } } });
      if (down) stripe.failOn['invoices.voidInvoice'] = DOWN;
      assert.equal((await go()).status, 200, way);
      assert.ok(done(), way);
      assert.deepEqual([stripe.subscriptions.rows[0].status, stripe.invoices.rows[1].status], ['canceled', down ? 'open' : 'void'], way);
      assert.equal(errors.mock.callCount(), down ? 1 : 0, way);
      if (!down) continue;
      assert.match(linesOf(errors), /sub_1.*StripeConnectionError/);
      assert.doesNotMatch(linesOf(errors), /@|sk_/);

      // Stripe's message finishes it, though they've gone.
      stripe.failOn = {};
      await handleEvent({ type: 'customer.subscription.deleted', data: { object: { ...stripe.subscriptions.rows[0], metadata: { userId: 'cal', stage: 'prod' } } } });
      assert.equal(stripe.invoices.rows[1].status, 'void', way);
    }
  }
});

test('a customer deleted in Stripe’s dashboard: they can leave, with nothing to do by hand', async (t) => {
  const errors = t.mock.method(console, 'error', () => {});
  for (const [way, { go, done }] of Object.entries(WAYS)) {
    fresh();
    await supporter();
    stripe.deleted.add('cus_cal');
    assert.equal((await go()).status, 200, way);
    assert.ok(done(), way);
  }
  assert.equal(errors.mock.callCount(), 0);
});

// Someone who never paid

const HOUR = 60 * 60 * 1000;

test('opened the window and never paid: their customer is deleted at Stripe, however long ago', async () => {
  for (const [way, { go, done }] of Object.entries(WAYS)) {
    for (const ago of [0, HOUR, 7 * 24 * HOUR]) {
      fresh();
      await opened(ago);
      stripe.checkout.sessions.rows.push({ id: 'cs_1', customer: 'cus_cal', status: ago ? 'expired' : 'open' });
      assert.equal((await go()).status, 200, way);
      assert.ok(done(), way);
      assert.deepEqual(at('customers.del'), [['cus_cal']], `${way}, ${ago}`);
      assert.equal(stripe.checkout.sessions.rows[0].status, 'expired');
    }
  }
});

test('paid once and stopped: their customer is kept', async () => {
  for (const [way, { go, done }] of Object.entries(WAYS)) {
    fresh();
    await supporter();
    db.supporter.rows[0].status = 'canceled';
    stripe.subscriptions.rows[0].status = 'canceled';
    assert.equal((await go()).status, 200, way);
    assert.ok(done(), way);
    assert.deepEqual([at('subscriptions.cancel'), at('customers.del')], [[], []], way);
  }
});

test('a lost message: our row says they never paid, but they do. It ends first, and their customer is kept', async () => {
  for (const [way, { go, done }] of Object.entries(WAYS)) {
    fresh();
    await opened(7 * 24 * HOUR);
    payingAtStripe();
    assert.equal((await go()).status, 200, way);
    assert.ok(done(), way);
    assert.equal(stripe.subscriptions.rows[0].status, 'canceled', way);
    assert.deepEqual(at('customers.del'), [], way);
  }
});

test('a lost message, and what Stripe found can’t be ended: they can’t leave yet, even once Stripe is down', async (t) => {
  t.mock.method(console, 'error', () => {});
  for (const [way, { go, done, words }] of Object.entries(WAYS)) {
    fresh();
    await opened(7 * 24 * HOUR);
    payingAtStripe();
    stripe.failOn['subscriptions.cancel'] = DOWN;
    assert.deepEqual(reply(await go()), [503, { error: words }], way);
    stripe.fail = DOWN;
    assert.deepEqual(reply(await go()), [503, { error: words }], way);
    assert.equal(done(), false, way);

    stripe.fail = null;
    stripe.failOn = {};
    assert.equal((await go()).status, 200, way);
    assert.ok(done(), way);
  }
});

test('a lost message found while making them a placeholder: they can’t delete their account either until it’s ended', async (t) => {
  t.mock.method(console, 'error', () => {});
  const user = await opened(7 * 24 * HOUR);
  payingAtStripe();
  stripe.failOn['subscriptions.cancel'] = DOWN;
  assert.equal((await patch({ isPlaceholder: true })).status, 503);
  stripe.fail = DOWN;
  assert.equal((await leave(user)).status, 503);
});

const TROUBLES = {
  'Stripe down': (go) => { stripe.fail = DOWN; return go(); },
  'no key': (go) => withoutKey(go),
  'another account’s key': (go) => { stripe.unknown.add('cus_cal'); return go(); }
};

test('never paid, or stopped: Stripe down, no key or the wrong one never stops an account being deleted, and the log says whom to look up', async (t) => {
  const errors = t.mock.method(console, 'error', () => {});
  const { 'made a placeholder': placeholder, ...deletions } = WAYS;
  for (const [way, { go, done }] of Object.entries(deletions)) {
    for (const [trouble, during] of Object.entries(TROUBLES)) {
      for (const status of [null, 'canceled']) {
        fresh();
        errors.mock.resetCalls();
        await opened(7 * 24 * HOUR);
        db.supporter.rows[0].status = status;
        const why = `${way}, ${trouble}, ${status}`;
        assert.equal((await during(go)).status, 200, why);
        assert.ok(done(), why);
        assert.equal(errors.mock.callCount(), 1, why);
        assert.match(linesOf(errors), /cus_cal/, why);
        assert.doesNotMatch(linesOf(errors), /@|sk_/, why);
      }
    }
  }
});

test('never paid, or stopped: making them a placeholder waits until Stripe can say so', async (t) => {
  const errors = t.mock.method(console, 'error', () => {});
  const { go, done, words } = WAYS['made a placeholder'];
  for (const [trouble, during] of Object.entries(TROUBLES)) {
    for (const status of [null, 'canceled']) {
      fresh();
      errors.mock.resetCalls();
      await opened(7 * 24 * HOUR);
      db.supporter.rows[0].status = status;
      const why = `${trouble}, ${status}`;
      assert.deepEqual(reply(await during(go)), [503, { error: words }], why);
      assert.equal(done(), false, why);
      assert.equal(db.supporter.rows[0].status, status, why);
      assert.equal(errors.mock.callCount(), 1, why);
      assert.match(linesOf(errors), /member cal/, why);
      assert.doesNotMatch(linesOf(errors), /@|sk_/, why);

      stripe.fail = null;
      stripe.unknown.clear();
      assert.equal((await go()).status, 200, why);
      assert.ok(done(), why);
    }
  }
});

test('their customer can’t be deleted, or whether they paid can’t be checked: they still leave, and the log has the id', async (t) => {
  const errors = t.mock.method(console, 'error', () => {});
  for (const failing of ['customers.del', 'invoices.list']) {
    for (const [way, { go, done }] of Object.entries(WAYS)) {
      fresh();
      errors.mock.resetCalls();
      await opened(0); // within the hour, so they may be paying
      stripe.failOn[failing] = stripeError('StripePermissionError', { message: 'cal@example.com' });
      assert.equal((await go()).status, 200, `${way}, ${failing}`);
      assert.ok(done(), way);
      assert.ok(!stripe.deleted.size);
      if (failing === 'invoices.list') assert.deepEqual(at('customers.del'), []);
      assert.match(linesOf(errors), /cus_cal.*StripePermissionError/);
      assert.doesNotMatch(linesOf(errors), /@/);
    }
  }
});

// Claiming a placeholder

// A placeholder with a row left over: its earlier owner was just opening the
// payment window when they were made one.
const oldPlaceholder = () => opened(7 * 24 * HOUR, { isPlaceholder: true });

test('claiming a placeholder: the earlier person’s customer is cleaned up like any other', async () => {
  await oldPlaceholder();
  assert.equal((await signUp()).status, 201);
  assert.deepEqual(db.supporter.rows, []);
  assert.deepEqual(at('customers.del'), [['cus_cal']]);

  // They'd paid all along, so the admins hear that a refund may be due.
  fresh();
  await oldPlaceholder();
  payingAtStripe();
  assert.equal((await signUp()).status, 201);
  assert.equal(stripe.subscriptions.rows[0].status, 'canceled');
  assert.deepEqual(at('customers.del'), []);
  const [alert] = alerts.filter(({ title }) => title !== 'New member');
  assert.match(alert.body, /which has now ended.*cus_cal/);
});

test('claiming a placeholder, and Stripe’s answer to the cancel is lost: they’re in, and the admins hear that it may have ended', async (t) => {
  const errors = t.mock.method(console, 'error', () => {});
  await oldPlaceholder();
  payingAtStripe();
  stripe.failOn['subscriptions.cancel'] = DOWN;
  assert.equal((await signUp()).status, 201);
  const about = alerts.filter(({ title }) => title !== 'New member');
  assert.equal(about.length, 1);
  assert.match(`${about[0].title} ${about[0].body}`, /may have ended.*may have ended.*cus_cal/);
  assert.match(linesOf(errors), /cus_cal.*StripeConnectionError/);
  assert.doesNotMatch(linesOf(errors), /@|sk_/);
});

test('claiming a placeholder works with Stripe down, no key or the wrong one; only the clean-up is left, and logged', async (t) => {
  const errors = t.mock.method(console, 'error', () => {});
  for (const during of [
    () => { stripe.fail = DOWN; return signUp(); },
    () => { stripe.unknown.add('cus_cal'); return signUp(); },
    () => withoutKey(signUp)
  ]) {
    fresh();
    errors.mock.resetCalls();
    await oldPlaceholder();
    assert.equal((await during()).status, 201);
    assert.deepEqual([found().isPlaceholder, db.supporter.rows], [false, []]);
    assert.equal(errors.mock.callCount(), 1);
    assert.match(linesOf(errors), /cus_cal/);
    assert.doesNotMatch(linesOf(errors), /@|sk_/);
  }
});

test('claiming fails in our database: the earlier person’s customer is left alone', async (t) => {
  t.mock.method(console, 'error', () => {});
  await oldPlaceholder();
  t.mock.method(db, '$transaction', async () => { throw new Error('The database is down.'); });
  assert.equal((await signUp()).status, 500);
  assert.deepEqual(stripe.calls.length, 0);
});

test('signing up afresh, or on a placeholder who never opened the window: Stripe isn’t asked', async () => {
  assert.equal((await signUp()).status, 201);
  fresh();
  await person('cal', { isPlaceholder: true });
  assert.equal((await signUp()).status, 201);
  assert.equal(stripe.calls.length, 0);
});

// They joined twice at once, so they pay on a customer that our row doesn't have.
// Leaving can't find it: only Stripe's next message about it can.
test('the earlier person pays on a second customer: it ends at its next message, whoever has the account by then', async (t) => {
  t.mock.method(console, 'error', () => {});
  for (const claimed of [false, true]) {
    fresh();
    await supporter({ createdAt: new Date(Date.now() - 48 * HOUR) });
    stripe.created.cus_two = Date.now() - 24 * HOUR;
    stripe.subscriptions.rows.push({ ...structuredClone(stripe.subscriptions.rows[0]), id: 'sub_two', customer: 'cus_two', metadata: { userId: 'cal', stage: 'prod' } });
    assert.equal((await patch({ isPlaceholder: true })).status, 200);
    if (claimed) assert.equal((await signUp()).status, 201);
    const two = stripe.subscriptions.rows[1];
    assert.equal(two.status, 'active');

    const rows = structuredClone(db.supporter.rows);
    assert.equal(await handleEvent({ type: 'customer.subscription.updated', data: { object: structuredClone(two) } }), 'ended');
    assert.equal(two.status, 'canceled');
    assert.deepEqual(db.supporter.rows, rows);
    assert.match(alerts.at(-1).body, /cus_two/);
  }
});

// The earlier owner's sign-ins and links

const canUse = async (token) => (await call(getMe, { method: 'GET', token })).status !== 401;
db.eventSignup ??= { count: async () => 0 };
const devices = async () => {
  await db.pushToken.create({ data: { userId: 'cal', token: 'phone' } });
  await db.webPushSubscription.create({ data: { userId: 'cal', endpoint: 'browser' } });
};
const nothingLeft = (why) => {
  for (const name of ['pushToken', 'webPushSubscription', 'passwordResetToken', 'emailVerificationToken']) {
    assert.deepEqual(db[name].rows.filter((row) => row.userId === 'cal'), [], `${why}: ${name}`);
  }
};

test('made a placeholder: signed out everywhere, with no way back in', async () => {
  const user = await person('cal');
  const old = await appToken(user);
  await devices();
  await createPasswordResetToken('cal');
  const confirm = await link(user);
  assert.ok(await canUse(old));

  assert.equal((await patch({ isPlaceholder: true })).status, 200);
  assert.equal(await canUse(old), false);
  nothingLeft('made a placeholder');
  assert.ok(notices.some(({ type, userId }) => type === 'user_changed' && userId === 'cal'), 'open chats close');
  assert.equal(await confirmEmail(confirm), 'invalid');
});

test('made a placeholder, but signing them out fails: saving again finishes it', async (t) => {
  t.mock.method(console, 'error', () => {});
  const old = await appToken(await person('cal'));
  t.mock.method(db.passwordResetToken, 'deleteMany', async () => { throw new Error('The database is down.'); }, { times: 1 });
  assert.equal((await patch({ isPlaceholder: true })).status, 500);
  await createPasswordResetToken('cal');
  assert.equal((await patch({ isPlaceholder: true })).status, 200);
  assert.equal(await canUse(old), false);
  nothingLeft('saved again');
});

test('a placeholder claimed: the earlier person’s sign-in and links stop, and the new one’s work', async () => {
  // A placeholder from before they were signed out on being made one.
  const user = await person('cal', { isPlaceholder: true, email: 'new@example.com', emailVerifiedAt: null, betaApprovedAt: new Date() });
  const old = await appToken(user);
  await devices();
  const { token: oldReset } = await createPasswordResetToken('cal');
  const oldConfirm = await link(user);

  assert.equal((await signUp({ headers: { 'x-mg-client': 'app', host: 'dev.manchestergents.com' }, url: 'https://dev.manchestergents.com/api/register' })).status, 201);
  assert.equal(await canUse(old), false);
  assert.deepEqual([db.pushToken.rows, db.webPushSubscription.rows], [[], []]);
  assert.equal((await call(resetPassword, { body: { token: oldReset, password: 'their old password' } })).status, 400);
  assert.equal(await confirmEmail(oldConfirm), 'invalid');

  // Straight in on the test app, as its sign-up does, and their own link works.
  const signedIn = await call(signInApp, { body: { identifier: 'new@example.com', password: 'another good password' }, headers: { host: 'dev.manchestergents.com' } });
  assert.equal(signedIn.status, 200, signedIn.json.error);
  assert.ok(await canUse(signedIn.json.token));
  const [, theirs] = mail.at(-1).text.match(/\/verify-email\?token=([0-9a-f]{64})/);
  assert.equal(await confirmEmail(theirs), 'verified');
});

// The photos can't be deleted

test('photos can’t be deleted: 503 with its own words, account still here, and trying again finishes', async (t) => {
  t.mock.method(console, 'error', () => {});
  const user = await supporter();
  photosFail = true;
  const failed = await leave(user);
  assert.deepEqual(reply(failed), [503, { error: 'Couldn’t delete your photos just now, so your account is still here. Trying again is all that’s needed.' }]);
  assert.equal(failed.headers.get('cache-control'), 'no-store');
  assert.ok(found());

  photosFail = false;
  assert.deepEqual(reply(await leave(user)), [200, { deleted: true }]);
  assert.equal(at('subscriptions.cancel').length, 1);
});
