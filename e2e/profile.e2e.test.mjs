// End-to-end: the profile page's account endpoints, called with the app token
// (both accept the website session too). Photo preferences on member A;
// password change on member B, which is always put back to the password in
// the e2e env file, even if a test fails half way. Account deletion isn't
// tested: it would remove the shared test member.
//
//   npm run test:e2e
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { loadSettings, api, login } from './lib.mjs';

const s = loadSettings();
const skip = !s.ready && `test members not set in ${s.file}`;
const ctx = {};

const PREFS = ['generalPhotoConsent', 'groupFaceConsent', 'otherFaceConsent', 'taggingConsent'];
const TEMP_PASSWORD = `e2e-temp-${Date.now().toString(36)}`;

before(async () => {
  if (skip) return;
  ctx.a = await login(s.baseUrl, s.a.email, s.a.password);
  ctx.A = api(s.baseUrl, ctx.a.token);
  const { json } = await ctx.A('GET', '/api/v1/me');
  ctx.originalPrefs = json.me.photoConsents;
});

after(async () => {
  if (skip) return;
  // Photo preferences back as they were (a never-answered one stays false).
  if (ctx.originalPrefs) {
    const restore = Object.fromEntries(
      PREFS.filter((k) => typeof ctx.originalPrefs[k] === 'boolean').map((k) => [k, ctx.originalPrefs[k]])
    );
    if (Object.keys(restore).length) await ctx.A('PATCH', '/api/v1/me', restore);
  }
  // B's password: if it's still the temporary one, change it back.
  const original = await api(s.baseUrl)('POST', '/api/v1/auth/login', { identifier: s.b.email, password: s.b.password });
  if (original.status === 200) return;
  const temp = await api(s.baseUrl)('POST', '/api/v1/auth/login', { identifier: s.b.email, password: TEMP_PASSWORD });
  if (temp.status !== 200) {
    console.error(`Couldn't sign in as B with either password (${original.status}/${temp.status}). Run node e2e/setup.mjs.`);
    return;
  }
  const back = await api(s.baseUrl, temp.json.token)('POST', '/api/profile/password', {
    currentPassword: TEMP_PASSWORD,
    newPassword: s.b.password
  });
  if (back.status !== 200) console.error(`Restoring B's password failed: ${back.status} ${back.json?.error}. Run node e2e/setup.mjs.`);
});

test('photo preferences: update and read back', { skip }, async () => {
  assert.ok(ctx.originalPrefs, '/api/v1/me returns photoConsents');
  for (const key of PREFS) assert.ok(key in ctx.originalPrefs, `photoConsents.${key}`);

  // Flip each one (never answered counts as off).
  const next = Object.fromEntries(PREFS.map((k) => [k, ctx.originalPrefs[k] !== true]));
  const startedAt = Date.now();
  const patched = await ctx.A('PATCH', '/api/v1/me', next);
  assert.equal(patched.status, 200, patched.json?.error);
  assert.deepEqual(patched.json.me.photoConsents, next);

  const again = await ctx.A('GET', '/api/v1/me');
  assert.deepEqual(again.json.me.photoConsents, next);
  assert.ok(new Date(again.json.me.consentUpdatedAt).getTime() >= startedAt - 60_000, 'consentUpdatedAt is set');

  // One at a time leaves the others alone.
  const one = await ctx.A('PATCH', '/api/v1/me', { taggingConsent: !next.taggingConsent });
  assert.equal(one.status, 200);
  assert.deepEqual(one.json.me.photoConsents, { ...next, taggingConsent: !next.taggingConsent });
});

test('photo preferences: only true or false is accepted', { skip }, async () => {
  const bad = await ctx.A('PATCH', '/api/v1/me', { generalPhotoConsent: 'yes' });
  assert.equal(bad.status, 400);
  const anon = await api(s.baseUrl)('PATCH', '/api/v1/me', { generalPhotoConsent: true });
  assert.equal(anon.status, 401);
});

test('change password: refused without sign-in, with the wrong password or a short one', { skip }, async () => {
  const anon = await api(s.baseUrl)('POST', '/api/profile/password', { currentPassword: s.b.password, newPassword: TEMP_PASSWORD });
  assert.equal(anon.status, 401);

  const b = await login(s.baseUrl, s.b.email, s.b.password);
  const B = api(s.baseUrl, b.token);
  const wrong = await B('POST', '/api/profile/password', { currentPassword: 'not-my-password', newPassword: TEMP_PASSWORD });
  assert.equal(wrong.status, 403);
  const short = await B('POST', '/api/profile/password', { currentPassword: s.b.password, newPassword: '123' });
  assert.equal(short.status, 400);

  // Nothing changed: the original password still works and the token is still valid.
  assert.equal((await B('GET', '/api/v1/me')).status, 200);
  await login(s.baseUrl, s.b.email, s.b.password);
});

test('change password: new password works, other sign-ins end, then change it back', { skip }, async () => {
  const b = await login(s.baseUrl, s.b.email, s.b.password);
  const other = await login(s.baseUrl, s.b.handle || s.b.email, s.b.password); // e.g. another phone
  const B = api(s.baseUrl, b.token);

  const changed = await B('POST', '/api/profile/password', { currentPassword: s.b.password, newPassword: TEMP_PASSWORD });
  assert.equal(changed.status, 200, changed.json?.error);
  assert.ok(changed.json.token, 'the app gets a fresh token');

  // Signed out elsewhere (and the token that made the change is replaced).
  assert.equal((await api(s.baseUrl, other.token)('GET', '/api/v1/me')).status, 401);
  assert.equal((await B('GET', '/api/v1/me')).status, 401);
  // The fresh token keeps this device signed in.
  const fresh = api(s.baseUrl, changed.json.token);
  assert.equal((await fresh('GET', '/api/v1/me')).status, 200);

  // Old password refused, new one works.
  const old = await api(s.baseUrl)('POST', '/api/v1/auth/login', { identifier: s.b.email, password: s.b.password });
  assert.equal(old.status, 401);
  const withNew = await login(s.baseUrl, s.b.email, TEMP_PASSWORD);

  // Back to the original, so later runs still work.
  const back = await api(s.baseUrl, withNew.token)('POST', '/api/profile/password', {
    currentPassword: TEMP_PASSWORD,
    newPassword: s.b.password
  });
  assert.equal(back.status, 200, back.json?.error);
  await login(s.baseUrl, s.b.email, s.b.password);
});
