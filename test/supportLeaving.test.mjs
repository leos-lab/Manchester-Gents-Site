// Unit tests for leaving the club while supporting it (npm run test:unit):
// payments end before anything else, and if Stripe can't confirm that, nothing
// is deleted. Through the real routes; Stripe and Pinstripe are stand-ins.
import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import bcrypt from 'bcryptjs';
import { appToken, call, cookie, db, load, mail, reset, stripe, stripeError } from './helpers/site.mjs';

Object.assign(process.env, {
  STRIPE_SECRET_KEY: 'sk_test_madeup',
  PINSTRIPE_API_URL: 'https://pinstripe.test',
  PINSTRIPE_MANAGEMENT_TOKEN: 'madeup'
});

const deleteMe = (await load('app/api/v1/me/route.js')).DELETE;
const admin = await load('app/api/admin/members/[userId]/route.js');
const { confirmEmail, sendEmailConfirmation } = await load('lib/emailVerification.js');

// What was called, in order.
const log = [];
globalThis.fetch = async (url, { method }) => {
  log.push(`photos ${method} ${new URL(url).pathname}`);
  return Response.json({ success: true, data: {} });
};
for (const name of ['delete', 'update']) {
  const real = db.user[name];
  db.user[name] = async (query) => {
    log.push(`user.${name}`);
    return real(query);
  };
}
db.linkPreview = { findMany: async () => [] };

const DOWN = stripeError('StripeConnectionError', { message: 'No answer about cal@example.com (sk_test_madeup)' });
const PASSWORD = 'a good password';
const passwordHash = await bcrypt.hash(PASSWORD, 4);
const PHOTOS = 'photos DELETE /api/sites/manchestergents/members/cal';
const PAYMENTS_END = ['checkout.sessions.list', 'subscriptions.list', 'subscriptions.cancel'];

const person = (id, extra) =>
  db.user.create({ data: { id, email: `${id}@example.com`, firstName: 'Cal', instagramHandle: id, passwordHash, emailVerifiedAt: new Date(), welcomeEmailSentAt: new Date(), ...extra } });
const boss = () => person('boss', { role: 'ADMIN' });

async function supporter(extra) {
  const user = await person('cal', extra);
  await db.supporter.create({ data: { userId: 'cal', stripeCustomerId: 'cus_cal', subscriptionId: 'sub_1', status: 'active' } });
  stripe.subscriptions.rows.push({ id: 'sub_1', customer: 'cus_cal', status: 'active', start_date: 1, cancel_at: null, items: { data: [{ id: 'si_1', current_period_end: 2, price: { unit_amount: 499 } }] } });
  return user;
}

const found = (id = 'cal') => db.user.rows.find((user) => user.id === id);
const leave = async (user, password = PASSWORD) => call(deleteMe, { method: 'DELETE', body: { password }, token: await appToken(user) });
const remove = () => call(admin.DELETE, { method: 'DELETE', params: { userId: 'cal' } });
const patch = (body, userId = 'cal') => call(admin.PATCH, { method: 'PATCH', body, params: { userId } });
const reply = ({ status, json }) => [status, json];

// The log line says which member and what kind of failure, never who they are.
function loggedSafely(errors) {
  const lines = errors.mock.calls.map((c) => c.arguments.join(' ')).join('\n');
  assert.match(lines, /cal.*StripeConnectionError/);
  assert.doesNotMatch(lines, /@|sk_|Cal\b/);
}

beforeEach(() => {
  reset();
  log.length = 0;
  cookie.admin = { user: { id: 'boss', role: 'ADMIN' } };
  const push = (entry) => {
    log.push(entry[0]);
    return Array.prototype.push.call(stripe.calls, entry);
  };
  Object.defineProperty(stripe.calls, 'push', { value: push });
});

test('deleting your own account: payments end, then photos, then the account', async () => {
  const user = await supporter();
  assert.deepEqual(reply(await leave(user)), [200, { deleted: true }]);
  assert.deepEqual(log, [...PAYMENTS_END, PHOTOS, 'user.delete']);
  assert.equal(found(), undefined);
});

test('Stripe down: 503 “Couldn’t delete your account just now. Please try again.”; photos and account still there', async (t) => {
  const errors = t.mock.method(console, 'error', () => {});
  const user = await supporter();
  stripe.fail = DOWN;
  assert.deepEqual(reply(await leave(user)), [503, { error: 'Couldn’t delete your account just now. Please try again.' }]);
  assert.deepEqual(log, ['checkout.sessions.list']); // no photos, no delete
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
  assert.deepEqual(log, [...PAYMENTS_END, 'user.delete']);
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
  assert.deepEqual(log, [...PAYMENTS_END, 'user.update']);
  assert.equal(found().isPlaceholder, true);
});

test('saving a placeholder again, or making one a member, leaves Stripe alone', async () => {
  await supporter({ isPlaceholder: true });
  assert.equal((await patch({ isPlaceholder: true })).status, 200);
  assert.equal((await patch({ isPlaceholder: false })).status, 200);
  assert.deepEqual(log, ['user.update', 'user.update']);
});

test('signing up on a placeholder’s handle: the earlier person’s Stripe customer isn’t passed on', async () => {
  const { POST } = await load('app/api/register/route.js');
  await supporter();
  await person('bob');
  await db.supporter.create({ data: { userId: 'bob', stripeCustomerId: 'cus_bob' } });
  assert.equal((await patch({ isPlaceholder: true })).status, 200);
  assert.equal(db.supporter.rows[0].stripeCustomerId, 'cus_cal');

  log.length = 0;
  const { status, json } = await call(POST, {
    body: {
      ...Object.fromEntries(['termsConsentCulture', 'termsSafeSpace', 'termsNoHate', 'termsPrivacy', 'termsGuidelines', 'photoNoticeAgreed', 'ageConfirmed', 'shareFirstName'].map((name) => [name, true])),
      email: 'new@example.com',
      password: PASSWORD,
      instagramHandle: 'cal',
      firstName: 'New',
      lastName: 'Gent',
      profilePhotoUrl: 'pinstripe:1',
      profilePhotoOriginalUrl: 'pinstripe:1'
    }
  });
  assert.deepEqual([status, json.user?.id, found().isPlaceholder], [201, 'cal', false], json.error);
  assert.deepEqual(db.supporter.rows.map((row) => row.userId), ['bob']);
  assert.deepEqual(log, ['user.update'], 'Stripe isn’t asked');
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
  t.mock.method(console, 'error', () => {});
  const user = await supporter({ emailVerifiedAt: null });
  const token = await link(user);
  assert.deepEqual(told(), []); // not until it's confirmed
  assert.equal(await confirmEmail(token), 'verified');
  assert.deepEqual(told(), [['cus_cal', { email: 'cal@example.com' }]]);
  assert.equal(await confirmEmail(token), 'already');
  assert.equal(told().length, 1);

  user.emailVerifiedAt = null;
  user.email = 'new@example.com';
  stripe.fail = DOWN;
  assert.equal(await confirmEmail(await link(user)), 'verified');
  assert.ok(user.emailVerifiedAt);
});
