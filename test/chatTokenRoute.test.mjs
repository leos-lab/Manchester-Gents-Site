// The chat token route (app/api/v1/chat/token): who gets a token, who's told
// they're signed out (401, and the chat stops), and what a database that
// doesn't answer looks like (503, and the chat tries again).
import { afterEach, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { appToken, call, cookie, db, load, reset } from './helpers/site.mjs';

const { GET } = await load('app/api/v1/chat/token/route.js');
const { verifyChatToken } = await load('lib/chatToken.js');
const { askChatToken } = await load('lib/chatTokenRequest.js');

const queryRaw = db.$queryRaw;
const databaseDown = () => {
  db.$queryRaw = async () => {
    throw new Error('Can’t reach the database');
  };
};
beforeEach(reset);
afterEach(() => {
  db.$queryRaw = queryRaw;
});

const ask = (options = {}) => call(GET, { method: 'GET', ...options });
const member = (extra = {}) => db.user.create({ data: { firstName: 'Alfie', emailVerifiedAt: new Date(), ...extra } });
// The sign-in cookie, as lib/auth.js makes it. NextAuth gives no session when
// its lookup fails, just as when the session has ended.
const cookieOf = (user, extra = {}) => ({ id: user.id, sub: user.id, sessionVersion: '1', userSessionVersion: user.sessionVersion, ...extra });

test('signed in: a token, for them', async () => {
  const user = await member({ sessionVersion: 3 });
  cookie.token = cookieOf(user);
  cookie.session = { user: { id: user.id, role: 'MEMBER', emailVerified: true, sessionVersion: 3 } };
  const { status, json } = await ask();
  assert.equal(status, 200);
  const { sub, sv, uv, kind } = verifyChatToken(json.token, process.env.CHAT_TOKEN_SECRET);
  assert.deepEqual([sub, sv, uv, kind], [user.id, '1', 3, 'chat']);
});

test('no answer from the database: 503, which the chat tries again after', async () => {
  cookie.token = cookieOf(await member());
  databaseDown();
  const { status, json, headers } = await ask();
  assert.equal(status, 503);
  assert.equal(json.token, undefined);
  assert.equal(headers.get('cache-control'), 'no-store');
  await assert.rejects(askChatToken(async () => new Response(JSON.stringify(json), { status })));
});

test('the database is back by the second look: still 503, and no token without a session', async () => {
  cookie.token = cookieOf(await member());
  const { status, json } = await ask();
  assert.deepEqual([status, json.token], [503, undefined]);
});

test('really signed out: 401, whatever the reason', async () => {
  const user = await member({ sessionVersion: 2 });
  for (const [why, token] of [
    ['no cookie, or one that’s expired or not ours', null],
    ['the member’s sessions were ended (a new password)', cookieOf(user, { userSessionVersion: 1 })],
    ['a cookie from before members had their own version', cookieOf(user, { userSessionVersion: undefined })],
    ['everyone was signed out', cookieOf(user, { sessionVersion: '0' })],
    ['the member has gone', cookieOf({ id: 'gone', sessionVersion: 0 })],
    ['a cookie for nobody', { sessionVersion: '1' }]
  ]) {
    cookie.token = token;
    const { status, json } = await ask();
    assert.deepEqual([status, json], [401, { error: 'Not authenticated.' }], why);
  }
});

test('no cookie: 401 without asking the database', async () => {
  databaseDown();
  assert.equal((await ask()).status, 401);
});

test('an address that isn’t confirmed: still 403', async () => {
  const user = await member({ emailVerifiedAt: null });
  cookie.token = cookieOf(user);
  cookie.session = { user: { id: user.id, role: 'MEMBER', emailVerified: false, sessionVersion: 0 } };
  const { status, json } = await ask();
  assert.deepEqual([status, json.code], [403, 'email_unverified']);
});

test('the app: its own token decides, not a cookie beside it', async () => {
  const user = await member({ betaApprovedAt: new Date() });
  assert.equal((await ask({ token: await appToken(user) })).status, 200);
  cookie.token = cookieOf(user);
  assert.equal((await ask({ token: 'not one of ours' })).status, 401);
  const old = await appToken(user);
  user.sessionVersion += 1;
  assert.equal((await ask({ token: old })).status, 401);
});
