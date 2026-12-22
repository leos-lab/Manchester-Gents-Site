// The email check at sign-up, through the real routes: the link, sending it
// again, changing address, and what's closed until it's confirmed.
import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import bcrypt from 'bcryptjs';
import { appToken, call, cookie, db, load, mail, reset, setMailFails } from './helpers/site.mjs';

const { checkVerificationRecord, confirmEmail, resendWaitSeconds, sendEmailConfirmation } = await load('lib/emailVerification.js');
const { EMAIL_UNVERIFIED_MESSAGE, appLink, isOpenBeforeEmailCheck, verifyEmailHref } = await load('lib/emailCheck.js');
const verify = (await load('app/api/email/verify/route.js')).POST;
const resend = (await load('app/api/email/resend/route.js')).POST;
const change = (await load('app/api/email/change/route.js')).POST;

const PASSWORD = 'a good password';
const passwordHash = await bcrypt.hash(PASSWORD, 4);
const HOUR = 60 * 60 * 1000;

const member = (extra = {}) =>
  db.user.create({ data: { email: 'alfie@example.com', firstName: 'Alfie', instagramHandle: 'alfie', passwordHash, emailVerifiedAt: null, welcomeEmailSentAt: null, ...extra } });
const linkToken = (m = mail.at(-1)) => m.text.match(/\/verify-email\?token=([0-9a-f]{64})/)[1];
const sentSoFar = () => mail.map((m) => [m.to, m.subject]);

beforeEach(reset);

test('a link: valid, already confirmed, used, expired, or for another address', () => {
  const now = new Date('2027-01-01T12:00:00Z');
  const user = { email: 'a@example.com', emailVerifiedAt: null };
  const record = { email: 'a@example.com', usedAt: null, expiresAt: new Date(now.getTime() + 1), user };
  assert.equal(checkVerificationRecord(record, now), 'ok');
  assert.equal(checkVerificationRecord({ ...record, expiresAt: now }, now), 'expired');
  assert.equal(checkVerificationRecord({ ...record, usedAt: now }, now), 'invalid');
  assert.equal(checkVerificationRecord({ ...record, usedAt: now, user: { ...user, emailVerifiedAt: now } }, now), 'already');
  assert.equal(checkVerificationRecord({ ...record, user: { ...user, email: 'b@example.com' } }, now), 'invalid');
  assert.equal(checkVerificationRecord({ ...record, user: { email: 'b@example.com', emailVerifiedAt: now } }, now), 'invalid');
  assert.equal(checkVerificationRecord(null, now), 'invalid');
});

test('opening the link confirms the address once, and sends one welcome email', async () => {
  const user = await member();
  await sendEmailConfirmation(user);
  const token = linkToken();
  // Stored hashed, for 48 hours.
  const [row] = db.emailVerificationToken.rows;
  assert.equal(JSON.stringify(row).includes(token), false);
  assert.ok(Math.abs(row.expiresAt - Date.now() - 48 * HOUR) < 5000);

  const first = await call(verify, { body: { token } }); // signed out: the link works on any device
  assert.deepEqual([first.status, first.json], [200, { emailVerified: true, status: 'verified' }]);
  assert.ok(user.emailVerifiedAt instanceof Date);
  const second = await call(verify, { body: { token } });
  assert.deepEqual([second.status, second.json.status], [200, 'already']);
  assert.deepEqual(sentSoFar(), [
    ['alfie@example.com', 'Confirm your email for Manchester Gents'],
    ['alfie@example.com', 'Welcome to Manchester Gents']
  ]);
});

test('two clicks at once: one confirms, one welcome email', async () => {
  await sendEmailConfirmation(await member());
  const token = linkToken();
  const statuses = await Promise.all([confirmEmail(token), confirmEmail(token)]);
  assert.deepEqual(statuses.sort(), ['already', 'verified']);
  assert.equal(mail.filter((m) => m.subject.startsWith('Welcome')).length, 1);
});

test('a welcome email that fails doesn’t undo the confirmation', async () => {
  const user = await member();
  await sendEmailConfirmation(user);
  setMailFails(true);
  assert.equal((await call(verify, { body: { token: linkToken() } })).status, 200);
  assert.ok(user.emailVerifiedAt);
});

test('expired, unknown, missing and old-address links are refused in plain words', async () => {
  const user = await member();
  await sendEmailConfirmation(user);
  const token = linkToken();
  db.emailVerificationToken.rows[0].expiresAt = new Date(Date.now() - 1);
  const expired = await call(verify, { body: { token } });
  assert.deepEqual([expired.status, expired.json.code], [400, 'expired']);
  assert.match(expired.json.error, /run out/);

  db.emailVerificationToken.rows[0].expiresAt = new Date(Date.now() + HOUR);
  user.email = 'new@example.com'; // e.g. an admin corrected it
  for (const body of [{ token }, { token: 'f'.repeat(64) }, { token: 42 }, {}, null]) {
    const res = await call(verify, { body });
    assert.deepEqual([res.status, res.json.code], [400, 'invalid'], JSON.stringify(body));
  }
  assert.equal(user.emailVerifiedAt, null);
});

test('resend: a new link at most once a minute, and the earlier one stops working', async () => {
  const user = await member();
  const token = await appToken(user);
  await sendEmailConfirmation(user);
  const old = linkToken();

  const tooSoon = await call(resend, { token });
  assert.equal(tooSoon.status, 429);
  assert.ok(tooSoon.json.retryAfter > 0 && tooSoon.json.retryAfter <= 60);
  assert.equal(tooSoon.headers.get('retry-after'), String(tooSoon.json.retryAfter));
  assert.equal(mail.length, 1);

  db.emailVerificationToken.rows[0].createdAt = new Date(Date.now() - 61_000);
  const again = await call(resend, { token });
  assert.deepEqual([again.status, again.json.email], [200, 'alfie@example.com']);
  assert.equal((await call(verify, { body: { token: old } })).json.code, 'invalid');
  assert.equal((await call(verify, { body: { token: linkToken() } })).json.status, 'verified');

  const sent = mail.length;
  assert.deepEqual((await call(resend, { token })).json, { emailVerified: true });
  assert.equal(mail.length, sent, 'nothing sent once confirmed');
  assert.equal((await call(resend)).status, 401);
});

test('resend says so when the email can’t be sent', async () => {
  const token = await appToken(await member());
  setMailFails(true);
  const res = await call(resend, { token });
  assert.equal(res.status, 502);
  assert.match(res.json.error, /couldn’t send/);
});

test('the wait counts down from a minute', () => {
  const now = new Date('2027-01-01T12:00:00Z');
  const ago = (ms) => new Date(now.getTime() - ms);
  assert.equal(resendWaitSeconds(null, now), 0);
  assert.equal(resendWaitSeconds(ago(0), now), 60);
  assert.equal(resendWaitSeconds(ago(59_500), now), 1);
  assert.equal(resendWaitSeconds(ago(60_000), now), 0);
});

test('changing address: needs the password and a free address, then has to be confirmed', async () => {
  const user = await member({ emailVerifiedAt: new Date(), welcomeEmailSentAt: new Date() });
  await member({ email: 'taken@example.com', instagramHandle: 'bertie' });
  await db.passwordResetToken.create({ data: { userId: user.id, tokenHash: 'x' } });
  const token = await appToken(user);
  const attempt = (body) => call(change, { token, body });

  assert.equal((await call(change, { body: { email: 'new@example.com', password: PASSWORD } })).status, 401);
  assert.equal((await attempt({ email: 'new@example.com', password: 'wrong' })).status, 403);
  assert.equal((await attempt({ email: 'taken@example.com', password: PASSWORD })).status, 409);
  for (const [body, words] of [
    [{ email: 'nonsense', password: PASSWORD }, 'Enter a valid email address.'],
    [{ password: PASSWORD }, 'Enter a valid email address.'],
    [{ email: 'new@example.com' }, 'Enter your password.'],
    [{ email: 'ALFIE@example.com', password: PASSWORD }, 'That’s already your email address.']
  ]) {
    const res = await attempt(body);
    assert.deepEqual([res.status, res.json.error], [400, words]);
  }
  assert.ok(user.emailVerifiedAt, 'nothing changed so far');
  assert.equal(mail.length, 0);

  const done = await attempt({ email: ' New@Example.com ', password: PASSWORD });
  assert.deepEqual([done.status, done.json], [200, { email: 'new@example.com', emailVerified: false }]);
  assert.deepEqual([user.email, user.emailVerifiedAt], ['new@example.com', null]);
  assert.equal(db.passwordResetToken.rows.length, 0, 'reset links sent to the old address stop working');
  assert.deepEqual(sentSoFar(), [['new@example.com', 'Confirm your email for Manchester Gents']]);

  assert.equal((await call(verify, { body: { token: linkToken() } })).json.status, 'verified');
  assert.equal(mail.length, 1, 'no second welcome email');
});

test('fixing a mistyped address at sign-up: the first link dies, the welcome email still comes', async () => {
  const user = await member();
  await sendEmailConfirmation(user);
  const old = linkToken();
  await call(change, { token: await appToken(user), body: { email: 'right@example.com', password: PASSWORD } });
  assert.equal((await call(verify, { body: { token: old } })).json.code, 'invalid');
  assert.equal((await call(verify, { body: { token: linkToken() } })).json.status, 'verified');
  assert.deepEqual(sentSoFar().at(-1), ['right@example.com', 'Welcome to Manchester Gents']);
});

const GATED = [
  ['app/api/v1/chat/token/route.js', 'GET'],
  ['app/api/v1/members/route.js', 'GET'],
  ['app/api/v1/members/[userId]/route.js', 'GET'],
  ['app/api/v1/events/[eventId]/rsvp/route.js', 'POST'],
  ['app/api/profile/photo/route.js', 'POST'],
  ['app/api/v1/me/avatar/route.js', 'POST'],
  ['app/api/v1/me/avatar/route.js', 'PUT'],
  ['app/api/v1/me/avatar/from-reference/route.js', 'POST'],
  ['app/api/v1/chat/images/route.js', 'POST'],
  ['app/api/v1/chat/rooms/[roomId]/photo/route.js', 'POST']
];

test('until it’s confirmed: 403 with a code for new apps and words for old ones', async () => {
  const user = await member({ termsAgreed: true });
  const token = await appToken(user);
  for (const [path, method] of GATED) {
    const handler = (await load(path))[method];
    const res = await call(handler, { method, token, params: { userId: 'x', eventId: 'x', roomId: 'x' }, body: method === 'GET' ? undefined : {} });
    assert.deepEqual([res.status, res.json], [403, { error: EMAIL_UNVERIFIED_MESSAGE, code: 'email_unverified' }], `${method} ${path}`);
  }
});

test('the website’s sign-in cookie is held to the same check', async () => {
  const { GET } = await load('app/api/v1/chat/token/route.js');
  const signup = (await load('app/api/events/[eventId]/signup/route.js')).POST;
  const user = await member({ termsAgreed: true });
  for (const [emailVerified, status] of [[false, 403], [undefined, 403], [true, 200]]) {
    cookie.session = { user: { id: user.id, role: 'MEMBER', emailVerified } };
    assert.equal((await call(GET, { method: 'GET' })).status, status, String(emailVerified));
  }
  const rsvp = await call(signup, { params: { eventId: 'x' }, body: {} });
  assert.deepEqual([rsvp.status, rsvp.json.code], [403, 'email_unverified']);
});

test('once it’s confirmed the gate opens straight away, with the same sign-in', async () => {
  const { GET } = await load('app/api/v1/chat/token/route.js');
  const user = await member();
  const token = await appToken(user);
  await sendEmailConfirmation(user);
  assert.equal((await call(GET, { method: 'GET', token })).status, 403);
  await call(verify, { body: { token: linkToken() } });
  assert.equal((await call(GET, { method: 'GET', token })).status, 200);
});

test('signing up: a confirmation email instead of the welcome one, for claimed placeholders too', async () => {
  const { POST } = await load('app/api/register/route.js');
  const details = {
    email: 'New.Gent@example.com',
    password: PASSWORD,
    hasInstagram: true,
    instagramHandle: 'newgent',
    firstName: 'New',
    lastName: 'Gent',
    shareFirstName: true,
    profilePhotoUrl: 'pinstripe:1',
    profilePhotoOriginalUrl: 'pinstripe:1',
    termsConsentCulture: true,
    termsSafeSpace: true,
    termsNoHate: true,
    termsPrivacy: true,
    termsGuidelines: true,
    photoNoticeAgreed: true,
    ageConfirmed: true
  };
  // Placeholders from before the check were marked confirmed by the migration.
  const placeholder = await member({ email: 'p@placeholder', instagramHandle: 'newgent', isPlaceholder: true, emailVerifiedAt: new Date(), welcomeEmailSentAt: new Date() });
  const res = await call(POST, { body: details });
  assert.equal(res.status, 201, res.json?.error);
  assert.deepEqual([placeholder.email, placeholder.emailVerifiedAt, placeholder.isPlaceholder], ['new.gent@example.com', null, false]);
  assert.deepEqual(sentSoFar(), [['new.gent@example.com', 'Confirm your email for Manchester Gents']]);
  assert.match(mail[0].text, /Hi New,/);
  await call(verify, { body: { token: linkToken() } });
  assert.equal(sentSoFar().at(-1)[1], 'Welcome to Manchester Gents');

  setMailFails(true);
  const second = await call(POST, { body: { ...details, email: 'other@example.com', instagramHandle: 'other' } });
  assert.equal(second.status, 201, 'an email that can’t be sent doesn’t stop them joining');
});

test('pages open before confirming, the way back, and the app link for each copy of the site', () => {
  for (const path of ['/verify-email', '/privacy', '/guidelines', '/photo-notice', '/delete-account', '/get-the-app/ios', '/login', '/reset-password']) {
    assert.equal(isOpenBeforeEmailCheck(path), true, path);
  }
  for (const path of ['/', '/events', '/events/login', '/members', '/chat', '/profile', '/dashboard', '/admin', '/loginx']) {
    assert.equal(isOpenBeforeEmailCheck(path), false, path);
  }
  assert.equal(verifyEmailHref('/'), '/verify-email');
  assert.equal(verifyEmailHref('/chat?room=1&x=2'), '/verify-email?next=%2Fchat%3Froom%3D1%26x%3D2');
  assert.deepEqual(['prod', 'uat', 'dev'].map(appLink), ['mcrgents://', 'mcrgents.uat://', 'mcrgents.dev://']);
});
