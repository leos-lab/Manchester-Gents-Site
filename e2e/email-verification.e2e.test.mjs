// End-to-end: the email check at sign-up. Joins as a throwaway member (through
// the app's sign-up), checks what's closed until the address is confirmed,
// opens a confirmation link, then changes the address and is held back again.
// The member is deleted at the end.
//
// The real link only exists in the email, so the test puts its own hashed link
// in the database, as lib/emailVerification.js stores them. That needs the
// site's own DATABASE_URL (.env), and refuses any database whose name doesn't
// end in _dev or _uat. Side effects: one "New member" push to admins' phones,
// and up to three emails where the test site sends them (to EMAIL_REDIRECT_TO).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createHash, randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { loadSettings, api, login } from './lib.mjs';

const s = loadSettings();
const skip = !s.ready && `test members not set in ${s.file}`;
const ctx = {};
const stamp = Date.now();
const [local, domain] = String(s.a.email || 'e2e@example.com').split('@');
const address = (word) => `${local.split('+')[0]}+${word}-${stamp}@${domain}`.toLowerCase();
const PASSWORD = randomBytes(12).toString('hex');
const UNVERIFIED = 'email_unverified';

// A confirmation link for `email`, stored hashed. Returns the token.
async function addLink(email, expiresAt = new Date(Date.now() + 60 * 60 * 1000)) {
  const token = randomBytes(32).toString('hex');
  await ctx.prisma.emailVerificationToken.create({
    data: { userId: ctx.userId, email, tokenHash: createHash('sha256').update(token).digest('hex'), expiresAt }
  });
  return token;
}
const openLink = (token) => api(s.baseUrl)('POST', '/api/email/verify', { token });

before(async () => {
  if (skip) return;
  // Before anything else: never a live database.
  const { createPrismaClient } = await import('../lib/prisma.js');
  const prisma = createPrismaClient();
  const [{ db }] = await prisma.$queryRaw`select current_database()::text as db`;
  if (!/_(dev|uat)$/.test(db)) {
    await prisma.$disconnect();
    throw new Error(`Refusing to run against database "${db}".`);
  }
  ctx.prisma = prisma;

  const form = new FormData();
  form.append('file', new Blob([readFileSync(new URL('../mobile/assets/images/icon.png', import.meta.url))], { type: 'image/png' }), 'e2e.png');
  const upload = await fetch(`${s.baseUrl}/api/profile/photo`, { method: 'POST', headers: { 'X-MG-Client': 'app' }, body: form });
  const photo = await upload.json();
  assert.equal(upload.status, 201, JSON.stringify(photo));

  const res = await fetch(`${s.baseUrl}/api/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-MG-Client': 'app' },
    body: JSON.stringify({
      email: address('verify'),
      password: PASSWORD,
      hasInstagram: true,
      instagramHandle: `e2e_verify_${stamp}`,
      firstName: 'Verity',
      lastName: 'E2E',
      shareFirstName: true,
      profilePhotoUrl: photo.url,
      profilePhotoOriginalUrl: photo.url,
      termsConsentCulture: true,
      termsSafeSpace: true,
      termsNoHate: true,
      termsPrivacy: true,
      termsGuidelines: true,
      photoNoticeAgreed: true,
      ageConfirmed: true
    })
  });
  const json = await res.json();
  assert.equal(res.status, 201, JSON.stringify(json));
  ctx.userId = json.user.id;
  const row = await prisma.user.findUnique({ where: { id: ctx.userId }, select: { id: true } });
  assert.ok(row, 'the new member isn’t in DATABASE_URL’s database: it must be the one this site uses');
  await prisma.user.update({ where: { id: ctx.userId }, data: { isTest: true } });

  const session = await login(s.baseUrl, address('verify'), PASSWORD);
  ctx.session = session;
  ctx.NEW = api(s.baseUrl, session.token);
});

after(async () => {
  if (ctx.NEW) await ctx.NEW('DELETE', '/api/v1/me', { password: PASSWORD }).catch(() => {});
  if (ctx.prisma) {
    if (ctx.userId) await ctx.prisma.user.deleteMany({ where: { id: ctx.userId } }).catch(() => {});
    await ctx.prisma.$disconnect();
  }
});

async function assertClosed() {
  for (const [method, path, body] of [
    ['GET', '/api/v1/chat/token'],
    ['GET', '/api/v1/members'],
    ['GET', `/api/v1/members/${ctx.userId}`],
    ['POST', '/api/v1/me/avatar'],
    ['GET', '/api/v1/me/evenings'],
    ['POST', '/api/v1/push-tokens', { token: 'ExponentPushToken[e2e]', platform: 'ios' }],
    ['POST', '/api/v1/events/any/rsvp', {}]
  ]) {
    const { status, json } = await ctx.NEW(method, path, body);
    assert.deepEqual([status, json?.code], [403, UNVERIFIED], `${method} ${path}`);
    assert.match(json.error, /Confirm your email/);
  }
  const me = await ctx.NEW('GET', '/api/v1/me');
  assert.deepEqual([me.status, me.json.me.emailVerified], [200, false]);
}

test('a new member can sign in, but places, chat and members are closed', { skip }, async () => {
  assert.equal(ctx.session.user.emailVerified, false);
  assert.equal(ctx.session.chatToken, null);
  await assertClosed();
});

test('sending it again straight away is refused, with how long to wait', { skip }, async () => {
  // Its own link, sent just now: where email is off (the local runner), the
  // one from signing up was removed when it couldn't be sent.
  await addLink(address('verify'));
  const { status, json } = await ctx.NEW('POST', '/api/email/resend');
  assert.equal(status, 429, JSON.stringify(json));
  assert.ok(json.error);
});

test('made-up, expired and other-address links don’t work', { skip }, async () => {
  const wrong = await openLink('0'.repeat(64));
  assert.deepEqual([wrong.status, wrong.json.code], [400, 'invalid']);
  const expired = await openLink(await addLink(address('verify'), new Date(Date.now() - 1000)));
  assert.deepEqual([expired.status, expired.json.code], [400, 'expired']);
  const other = await openLink(await addLink(address('someone-else')));
  assert.deepEqual([other.status, other.json.code], [400, 'invalid']);
});

test('the link opens everything, on the same sign-in', { skip }, async () => {
  const token = await addLink(address('verify'));
  const { status, json } = await openLink(token);
  assert.deepEqual([status, json?.status], [200, 'verified'], JSON.stringify(json));
  assert.equal((await openLink(token)).json.status, 'already', 'opening it twice is fine');
  assert.equal((await ctx.NEW('GET', '/api/v1/me')).json.me.emailVerified, true);
  assert.equal((await ctx.NEW('GET', '/api/v1/chat/token')).status, 200);
  assert.equal((await ctx.NEW('GET', '/api/v1/members')).status, 200);
});

test('a new address has to be confirmed again', { skip }, async () => {
  const wrong = await ctx.NEW('POST', '/api/email/change', { email: address('changed'), password: 'not it' });
  assert.equal(wrong.status, 403);
  assert.notEqual(wrong.json.code, UNVERIFIED);
  const taken = await ctx.NEW('POST', '/api/email/change', { email: s.a.email, password: PASSWORD });
  assert.equal(taken.status, 409);
  const changed = await ctx.NEW('POST', '/api/email/change', { email: address('changed'), password: PASSWORD });
  // `sent` is false where email is off (the local runner).
  const { sent } = changed.json;
  assert.equal(typeof sent, 'boolean');
  assert.deepEqual([changed.status, changed.json], [200, { email: address('changed'), emailVerified: false, sent }]);
  assert.equal((await ctx.NEW('GET', '/api/v1/me')).json.me.emailLinkSent, sent);
  await assertClosed();
  assert.equal((await openLink(await addLink(address('changed')))).json.status, 'verified');
  assert.equal((await ctx.NEW('GET', '/api/v1/chat/token')).status, 200);
});
