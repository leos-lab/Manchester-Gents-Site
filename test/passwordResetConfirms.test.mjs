// Resetting a password through the emailed link also confirms the address it
// was sent to: it proves the same thing as the "Confirm your email" link.
import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { call, cookie, db, load, mail, reset } from './helpers/site.mjs';

const forgot = (await load('app/api/auth/forgot-password/route.js')).POST;
const resetPassword = (await load('app/api/auth/reset-password/route.js')).POST;
const adminLink = (await load('app/api/admin/members/[userId]/reset-link/route.js')).POST;

const joined = new Date('2025-11-01T10:00:00Z');
const member = (extra = {}) =>
  db.user.create({
    data: { email: 'alfie@example.com', firstName: 'Alfie', instagramHandle: 'alfie', passwordHash: 'x', createdAt: joined, emailVerifiedAt: null, welcomeEmailSentAt: joined, ...extra }
  });
const tokenIn = (text) => text.match(/\/reset-password\?token=([0-9a-f]{64})/)[1];
const emailedToken = async () => {
  assert.equal((await call(forgot, { body: { identifier: 'alfie' } })).status, 200);
  return tokenIn(mail.at(-1).text);
};
const use = async (token) => {
  const res = await call(resetPassword, { body: { token, password: 'A new passw0rd!', confirmPassword: 'A new passw0rd!' } });
  assert.equal(res.status, 200, JSON.stringify(res.json));
};
const welcomes = () => mail.filter((m) => m.subject.startsWith('Welcome')).length;

beforeEach(reset);

test('the emailed link confirms an existing member, with no second welcome email', async () => {
  const user = await member();
  await use(await emailedToken());
  assert.ok(user.emailVerifiedAt instanceof Date);
  assert.equal(welcomes(), 0);
});

test('a new member who never opened their first link gets their welcome email', async () => {
  const user = await member({ welcomeEmailSentAt: null });
  await use(await emailedToken());
  assert.ok(user.emailVerifiedAt && user.welcomeEmailSentAt);
  assert.equal(welcomes(), 1);
});

test('a link an admin made to send by hand confirms nothing', async () => {
  const user = await member();
  cookie.admin = { user: { id: 'boss', role: 'ADMIN' } };
  const { json } = await call(adminLink, { params: { userId: user.id } });
  await use(tokenIn(json.url));
  assert.equal(user.emailVerifiedAt, null);
});

test('a link sent to an address that has since changed confirms nothing', async () => {
  const user = await member();
  const token = await emailedToken();
  user.email = 'other@example.com'; // e.g. an admin corrected it
  await use(token);
  assert.equal(user.emailVerifiedAt, null);
});

test('an address already confirmed keeps its date', async () => {
  const confirmed = new Date('2027-01-01T09:00:00Z');
  const user = await member({ emailVerifiedAt: confirmed });
  await use(await emailedToken());
  assert.equal(user.emailVerifiedAt, confirmed);
});
