// "I'm under 18" (npm run test:unit): it's kept, it signs them out everywhere,
// and signing in again says their account is blocked instead of asking again,
// on the website and in every app, until an admin unblocks them.
import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { renderToStaticMarkup } from 'react-dom/server';
import bcrypt from 'bcryptjs';
import { appToken, call, cookie, db, load, notices, reset } from './helpers/site.mjs';

const { default: NextAuth } = createRequire(import.meta.url)('next-auth/next');
const { authOptions } = await load('lib/auth.js?real');
const { getMemberSessionState, storyDue } = await load('lib/sessionVersion.js');
const { getRequestUser } = await load('lib/requestUser.js');
const { ADULTS_ONLY } = await load('lib/adultsOnly.js');
const { GET, PATCH } = await load('app/api/v1/me/route.js');
const { POST: signInApp } = await load('app/api/v1/auth/login/route.js');
const { DELETE: unblock } = await load('app/api/admin/members/[userId]/under-18/route.js');
const { default: AdultsOnlyPage } = await load('app/adults-only/page.js');

const PASSWORD = 'a good password';
const passwordHash = await bcrypt.hash(PASSWORD, 4);
const JOINED = new Date('2025-11-01T10:00:00Z');
const row = () => db.user.rows.find((each) => each.id === 'nate');
const patch = async (body) => call(PATCH, { method: 'PATCH', body, token: await appToken(row()) });
const inTheApp = (password = PASSWORD) => call(signInApp, { body: { identifier: 'nate@example.com', password }, headers: { host: 'www.manchestergents.com' } });
// The website's own form: { url } with `error` in it, or none if they're in.
async function onTheWebsite(password = PASSWORD) {
  const cookies = {};
  const post = async (action, method, body) => {
    const headers = {};
    let sent;
    const res = {
      getHeader: (name) => headers[name.toLowerCase()],
      setHeader: (name, value) => {
        headers[name.toLowerCase()] = value;
        if (name.toLowerCase() === 'set-cookie') for (const line of [value].flat()) cookies[line.split('=')[0]] = decodeURIComponent(line.split(';')[0].split('=').slice(1).join('='));
      },
      status: () => res,
      json: (body) => void (sent = body),
      send: (body) => void (sent = body),
      end: () => {},
      redirect: (url) => void (sent = { url })
    };
    await NextAuth({ query: { nextauth: action }, cookies: { ...cookies }, headers: {}, method, body }, res, authOptions);
    return sent;
  };
  const { csrfToken } = await post(['csrf'], 'GET');
  const { url } = await post(['callback', 'credentials'], 'POST', { csrfToken, json: 'true', identifier: 'nate@example.com', password });
  return new URL(url).searchParams.get('error');
}

beforeEach(async () => {
  reset();
  await db.user.create({ data: { id: 'nate', firstName: 'Nate', lastName: 'Test', shareFirstName: true, email: 'nate@example.com', instagramHandle: 'nate', passwordHash, emailVerifiedAt: JOINED, createdAt: JOINED, ageConfirmedAt: null, under18At: null } });
});

test('“I’m under 18” is kept, with our own date, and ends every sign-in they have', async () => {
  const old = await appToken(row());
  await db.pushToken.create({ data: { token: 'ExponentPushToken[x]', userId: 'nate', platform: 'ios' } });
  const before = Date.now();
  assert.equal((await patch({ under18: true, under18At: '2001-01-01T00:00:00Z' })).status, 200);
  assert.ok(row().under18At.getTime() >= before && row().under18At.getTime() <= Date.now());
  assert.equal(row().ageConfirmedAt, null);

  assert.equal((await call(GET, { method: 'GET', token: old })).status, 401, 'the app');
  assert.equal(await getRequestUser(new Request('https://x', { headers: { Authorization: `Bearer ${old}` } })), null);
  assert.equal(await authOptions.callbacks.session({ session: { user: {} }, token: { id: 'nate', sessionVersion: '1', userSessionVersion: 0 } }), null, 'the website');
  assert.equal(db.pushToken.rows.length, 0, 'no more alerts');
  assert.ok(notices.some((notice) => notice.type === 'user_changed' && notice.userId === 'nate'), 'the chat lets go of them too');
  assert.ok(row(), 'nothing is deleted');
});

test('only “yes, I’m under 18” says so: nothing else blocks anyone', async () => {
  for (const under18 of [false, 'yes', null]) assert.equal((await patch({ under18 })).status, 400, String(under18));
  assert.equal((await patch({ under18At: '2001-01-01T00:00:00Z' })).status, 200);
  assert.equal((await patch({ ageConfirmed: true, whatsNewSeen: true })).status, 200);
  assert.equal(row().under18At, null);
  assert.equal((await inTheApp()).status, 200);
  assert.equal(await onTheWebsite(), null);
});

test('signing in again: blocked, not asked again, on the website and in the app', async () => {
  await patch({ under18: true });
  const { status, json } = await inTheApp();
  assert.deepEqual([status, json.code, json.token], [403, ADULTS_ONLY, undefined]);
  // An app from before this shows the words as they are.
  assert.match(json.error, /adults only.*blocked.*hello@manchestergents\.com/);
  assert.equal(await onTheWebsite(), ADULTS_ONLY);
  // As often as they like.
  assert.equal((await inTheApp()).status, 403);
  assert.equal(await onTheWebsite(), ADULTS_ONLY);
});

test('with a wrong password, nobody’s told anything about the account', async () => {
  await patch({ under18: true });
  assert.equal((await inTheApp('not this one')).status, 401);
  assert.match(await onTheWebsite('not this one'), /isn’t right/);
});

test('no way round it: they can’t say they’re 18 or over instead, before or after', async () => {
  await patch({ under18: true });
  assert.equal((await call(PATCH, { method: 'PATCH', body: { ageConfirmed: true }, token: await appToken({ id: 'nate', sessionVersion: 0 }) })).status, 401);
  // Both at once, which neither the website nor the app sends.
  reset();
  await db.user.create({ data: { id: 'nate', email: 'nate@example.com', passwordHash, emailVerifiedAt: JOINED, createdAt: JOINED, firstName: 'Nate', lastName: 'Test', shareFirstName: true } });
  await patch({ under18: true, ageConfirmed: true });
  assert.ok(row().under18At);
  assert.equal(row().ageConfirmedAt ?? null, null);
});

test('an admin can unblock them: they can sign in, and are asked again', async () => {
  await patch({ whatsNewSeen: true });
  await patch({ under18: true });
  const undo = () => call(unblock, { method: 'DELETE', params: { userId: 'nate' } });
  assert.equal((await undo()).status, 401, 'admins only');
  assert.ok(row().under18At);

  cookie.admin = { user: { id: 'boss', role: 'ADMIN' } };
  assert.equal((await undo()).status, 200);
  assert.equal(row().under18At, null);
  assert.equal((await inTheApp()).status, 200);
  assert.equal(await onTheWebsite(), null);
  assert.equal(storyDue(await getMemberSessionState('nate')), 'age');
  assert.equal((await call(unblock, { method: 'DELETE', params: { userId: 'nobody' } })).status, 404);
});

test('the page they land on says it’s blocked, and doesn’t ask', async () => {
  const markup = renderToStaticMarkup(await AdultsOnlyPage()).replaceAll('&#x27;', '’');
  for (const text of ['Sorry, the club is for adults only.', 'your account is blocked', 'Email the club', 'Close']) assert.ok(markup.includes(text), text);
  assert.doesNotMatch(markup, /I’m 18 or over|I’m under 18|Skip</);
  // Not for someone who's signed in: they aren't blocked.
  cookie.session = { user: { id: 'other', emailVerified: true } };
  await assert.rejects(async () => AdultsOnlyPage(), (error) => error.redirect === '/');
});
