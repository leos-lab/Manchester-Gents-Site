// Sign-ins in the iPhone and Android apps: what the app says about itself
// (lib/analytics/appAbout.js), and the row and the token that go with each
// sign-in, through the real routes. What matters most is that counting never
// signs anyone out or breaks a sign-in.
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import bcrypt from 'bcryptjs';
import { appToken, call, db, load, reset } from './helpers/site.mjs';
import { signChatToken as chatServerSign, verifyChatToken as chatServerVerify } from '../chat-server/src/token.js';

const { appAbout } = await load('lib/analytics/appAbout.js');
const { noteOldSignIn, noteUse, startSignIn } = await load('lib/analytics/signIns.js');
const { noteUse: noteElsewhere } = await load('lib/analytics/signIns.js?elsewhere'); // another instance, with its own memory
const { settled } = await load('lib/analytics/afterReply.js');
const { APP_TOKEN_TTL_SECONDS, oldTokenSignInId, refreshedAppToken, signAppToken, verifyAppToken } = await load('lib/appToken.js');
const { signChatToken, verifyChatToken } = await load('lib/chatToken.js');
const { getRequestUser } = await load('lib/requestUser.js');
const { requireAuth } = await load('lib/auth.js?real');
const { bumpSessionVersion, bumpUserSessionVersion } = await load('lib/sessionVersion.js');
const { POST: login } = await load('app/api/v1/auth/login/route.js');
const { GET: getMe } = await load('app/api/v1/me/route.js');
const { POST: changePassword } = await load('app/api/profile/password/route.js');

// The networking libraries' own forms: neither the app nor Expo sets one.
const ANDROID_UA = 'okhttp/4.9.2';
const IPHONE_UA = 'MCRGents/5 CFNetwork/3860.300.31 Darwin/27.2.0';

const PASSWORD = 'a good password';
const NEXT_PASSWORD = 'another good password';
const passwordHash = await bcrypt.hash(PASSWORD, 4);
const MINUTE = 60 * 1000;
const ago = (minutes) => new Date(Date.now() - minutes * MINUTE);
const h = (headers) => new Headers(headers);
// A token without an id, from a day no other test here uses: the site remembers an
// id for 5 minutes, and the same member and day would give the same one.
let days = 0;
const oldToken = () => appToken(user, { days: (days += 1) });
const ios = (version, app = '1.0.0 (5)') => ({ 'x-mg-app': `ios ${version}; ${app}` });
const row = (id) => db.signIn.rows.find((each) => each.id === id);
const versions = (id) => [row(id).osVersion, row(id).appVersion];
const member = (id, rest = {}) => db.user.create({ data: { id, email: `${id}@example.com`, instagramHandle: id, passwordHash, emailVerifiedAt: new Date(), isTest: false, ...rest } });
const signIn = (id, userId, rest = {}) => db.signIn.create({ data: { id, userId, kind: 'IPHONE_APP', ...rest } });
const signInApp = (headers = {}, body = {}) => call(login, { body: { identifier: 'cal', password: PASSWORD, ...body }, headers: { host: 'www.manchestergents.com', ...headers } });
const me = (token, headers = {}) => call(getMe, { method: 'GET', token, headers });
const claimsOf = (token) => JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString());
const quiet = (t) => t.mock.method(console, 'error', () => {});
const noTable = async () => {
  throw Object.assign(new Error('The table does not exist: secret detail'), { code: 'P2021' });
};

let user;
beforeEach(async () => {
  await settled();
  reset();
  delete process.env.ANALYTICS_OFF;
  process.env.COUNT_APPS = '1';
  db.eventSignup = { count: async () => 0 };
  user = await member('cal');
});

test('what the app says about itself', () => {
  assert.deepEqual(appAbout(h({ 'x-mg-app': 'ios 27.2; 1.0.0 (5)' })), { kind: 'IPHONE_APP', osVersion: 'iOS 27.2', appVersion: '1.0.0 (5)', off: false });
  assert.deepEqual(appAbout(h({ 'x-mg-app': 'android 16; 1.0.0 (4)' })), { kind: 'ANDROID_APP', osVersion: 'Android 16', appVersion: '1.0.0 (4)', off: false });
  // An older copy of the app: the kind from its User-Agent, versions unknown.
  assert.deepEqual(appAbout(h({ 'user-agent': ANDROID_UA })), { kind: 'ANDROID_APP', osVersion: null, appVersion: null, off: false });
  assert.deepEqual(appAbout(h({ 'user-agent': IPHONE_UA })), { kind: 'IPHONE_APP', osVersion: null, appVersion: null, off: false });
  assert.deepEqual(appAbout(h({ 'x-mg-app': 'off', 'user-agent': IPHONE_UA })), { kind: 'IPHONE_APP', osVersion: null, appVersion: null, off: true });
  assert.equal(appAbout(h({ 'x-mg-app': 'ios <script>; x'.repeat(50) })).osVersion, null);
  assert.equal(appAbout(h({})).kind, 'APP');
});

test('a header with parts missing, or made up, gives only what’s plainly right', () => {
  const about = (value, ua) => {
    const { kind, osVersion, appVersion, off } = appAbout(h({ 'x-mg-app': value, ...(ua ? { 'user-agent': ua } : {}) }));
    assert.equal(off, false);
    return [kind, osVersion, appVersion];
  };
  assert.deepEqual(about('ios 27.2'), ['IPHONE_APP', 'iOS 27.2', null]);
  assert.deepEqual(about('ios 27.2.1; '), ['IPHONE_APP', 'iOS 27.2.1', null]);
  assert.deepEqual(about('android; 1.0.0 (5)'), ['ANDROID_APP', null, '1.0.0 (5)']);
  assert.deepEqual(about('android 16; 1.0.0'), ['ANDROID_APP', 'Android 16', null]);
  assert.deepEqual(about('ios iPhone18,1; 1.0.0 (5) Ren\u00e9 phone'), ['IPHONE_APP', null, null]);
  assert.deepEqual(about('ios 27.2; 1.0.0 (5), ios 27.2; 1.0.0 (5)'), ['IPHONE_APP', 'iOS 27.2', null]); // sent twice
  assert.deepEqual(about('ios 27.2.1.4; 1.0.0.0 (5)'), ['IPHONE_APP', null, null]);
  assert.deepEqual(about('ios 27.2; 1.0.0 (5)'.padEnd(5000, '1'), ANDROID_UA), ['ANDROID_APP', null, null]);
  for (const odd of ['', ';', 'iosandroid 1', 'windows 11; 1.0.0 (5)', 'offline', '27.2; 1.0.0 (5)', '\u00e9']) assert.deepEqual(about(odd, IPHONE_UA), ['IPHONE_APP', null, null], odd);
});

test('a User-Agent that could be either, or neither, isn’t guessed', () => {
  const safari = 'Mozilla/5.0 (iPhone; CPU iPhone OS 27_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/27.2 Mobile/15E148 Safari/604.1';
  // MCRGents/1.0.0 is React Native's own networking on Android, which the app doesn't use.
  for (const ua of [safari, 'MCRGents/1.0.0', 'curl/8.7.1', 'node', `okhttp/4.9.2 ${IPHONE_UA}`, 'CFNetwork/1']) assert.equal(appAbout(h({ 'user-agent': ua })).kind, 'APP', ua);
});

test('signing in to the app makes one row, and its id travels in the token', async () => {
  const { status, json } = await signInApp({ ...ios('27.2'), 'user-agent': IPHONE_UA }, { sid: 'made up', signInId: 'made up' });
  assert.equal(status, 200);
  assert.equal(db.signIn.rows.length, 1);
  const [saved] = db.signIn.rows;
  assert.equal(verifyAppToken(json.token).sid, saved.id);
  assert.notEqual(saved.id, 'made up');
  const { userId, kind, osVersion, appVersion, endedAt } = saved;
  assert.deepEqual({ userId, kind, osVersion, appVersion, endedAt }, { userId: 'cal', kind: 'IPHONE_APP', osVersion: 'iOS 27.2', appVersion: '1.0.0 (5)', endedAt: null });
  assert.ok(!JSON.stringify(saved).includes('CFNetwork'));
  // Already noted, so /me has nothing to add.
  assert.equal((await me(json.token)).json.refreshedToken, undefined);
  assert.equal(db.signIn.rows.length, 1);
});

test('signing in with the switch off: still iPhone or Android, with no versions', async () => {
  await signInApp({ 'x-mg-app': 'off', 'user-agent': ANDROID_UA });
  const { kind, osVersion, appVersion } = db.signIn.rows[0];
  assert.deepEqual([kind, osVersion, appVersion], ['ANDROID_APP', null, null]);
});

test('a wrong password makes no row', async () => {
  assert.equal((await signInApp({}, { password: 'wrong' })).status, 401);
  assert.equal(db.signIn.rows.length, 0);
});

test('an old token gets a row at the next /me, once, even asked twice at once, and no new token', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.now() });
  const old = await oldToken();
  const both = await Promise.all([me(old, { 'user-agent': IPHONE_UA }), me(old, { 'user-agent': IPHONE_UA })]);
  assert.deepEqual(both.map(({ status, json }) => [status, Object.keys(json)]), [[200, ['me']], [200, ['me']]]);
  await settled();
  assert.equal(db.signIn.rows.length, 1);
  const [saved] = db.signIn.rows;
  const { sub, iat } = verifyAppToken(old);
  assert.deepEqual([saved.id, saved.userId, saved.kind, saved.osVersion], [oldTokenSignInId({ sub, iat }), 'cal', 'IPHONE_APP', null]);
  // Signed in when the token was given out, and used now.
  assert.deepEqual([saved.signedInAt.getTime(), Math.floor(saved.lastUsedAt / 1000)], [iat * 1000, Math.floor(Date.now() / 1000)]);
  // A later one moves that row on.
  t.mock.timers.tick(6 * MINUTE);
  assert.deepEqual(Object.keys((await me(old, ios('27.2'))).json), ['me']);
  await settled();
  assert.equal(db.signIn.rows.length, 1);
  assert.deepEqual([saved.osVersion, saved.lastUsedAt], ['iOS 27.2', new Date()]);
});

test('/me doesn’t wait for the row', async (t) => {
  let finish;
  let reached;
  const looking = new Promise((resolve) => (reached = resolve));
  t.mock.method(db.signInOptOut, 'findUnique', () => {
    reached();
    return new Promise((resolve) => (finish = resolve));
  });
  assert.equal((await me(await oldToken())).status, 200);
  assert.equal(db.signIn.rows.length, 0);
  await looking;
  finish(null);
  await settled();
  assert.equal(db.signIn.rows.length, 1);
});

test('an old token’s row is made only at /me, and looked for at most every 5 minutes', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.now() });
  const old = await oldToken();
  const asked = await getRequestUser(new Request('https://www.manchestergents.com/api/x', { headers: { authorization: `Bearer ${old}` } }));
  await settled();
  assert.equal(asked.signInId, oldTokenSignInId(claimsOf(old)));
  assert.equal(db.signIn.rows.length, 0);

  const looks = t.mock.method(db.signIn, 'findUnique');
  const create = t.mock.method(db.signIn, 'create', noTable);
  quiet(t);
  for (let i = 0; i < 3; i += 1) await me(old);
  await settled();
  assert.deepEqual([looks.mock.callCount(), create.mock.callCount()], [1, 1]);
  create.mock.restore();
  t.mock.timers.tick(6 * MINUTE);
  await me(old);
  await settled();
  assert.deepEqual(db.signIn.rows.map((each) => each.id), [asked.signInId]);
});

test('an ended row isn’t made again or brought back, and a token with an id never makes one', async () => {
  const old = await oldToken();
  const id = oldTokenSignInId(claimsOf(old));
  const before = ago(60);
  await signIn(id, user.id, { lastUsedAt: before, endedAt: before });
  await me(old, ios('27.2'));
  await me(await appToken(user, { sid: 'gone' }), ios('27.2'));
  await settled();
  assert.deepEqual(db.signIn.rows.map((each) => each.id), [id]);
  assert.deepEqual([row(id).lastUsedAt, row(id).endedAt, row(id).osVersion], [before, before, null]);
});

test('an old token due its refresh: the new one carries the same id, and there’s still one row', async () => {
  const old = await appToken(user, { days: 32 });
  const { refreshedToken } = (await me(old)).json;
  const claims = verifyAppToken(refreshedToken);
  assert.equal(claims.sid, oldTokenSignInId(claimsOf(old)));
  assert.equal(claims.exp - claims.iat, APP_TOKEN_TTL_SECONDS);
  assert.ok(Date.now() / 1000 - claims.iat < 60);
  assert.deepEqual(Object.keys((await me(refreshedToken)).json), ['me']);
  await settled();
  assert.deepEqual(db.signIn.rows.map((each) => each.id), [claims.sid]);
});

test('a password change with an old token keeps its row too', async () => {
  const old = await oldToken();
  await me(old);
  await settled();
  await signIn('elsewhere', user.id);
  const { json } = await call(changePassword, { token: old, body: { currentPassword: PASSWORD, newPassword: NEXT_PASSWORD } });
  assert.equal(verifyAppToken(json.token).sid, oldTokenSignInId(claimsOf(old)));
  assert.deepEqual(db.signIn.rows.filter((each) => each.endedAt).map((each) => each.id), ['elsewhere']);
});

test('a refreshed token, and one after a password change, keep the row', async () => {
  await member('mo');
  for (const id of ['here', 'elsewhere']) await signIn(id, user.id);
  await signIn('theirs', 'mo');
  const { refreshedToken } = (await me(await appToken(user, { days: 31, sid: 'here' }))).json;
  assert.equal(verifyAppToken(refreshedToken).sid, 'here');

  const { status, json } = await call(changePassword, {
    token: refreshedToken,
    // An id in the request itself counts for nothing.
    body: { currentPassword: PASSWORD, newPassword: NEXT_PASSWORD, sid: 'elsewhere', signInId: 'elsewhere' }
  });
  assert.equal(status, 200);
  const { sid, uv } = verifyAppToken(json.token);
  assert.deepEqual([sid, uv], ['here', 1]);
  assert.deepEqual(db.signIn.rows.filter((each) => each.endedAt).map((each) => each.id), ['elsewhere']);
  assert.equal((await me(json.token)).status, 200);
  assert.equal((await me(refreshedToken)).status, 401);
  assert.equal(db.signIn.rows.length, 3);
});

test('an expired, forged, revoked or wrong-version token gets nothing, and leaves no row', async () => {
  const good = await appToken(user);
  const claims = { sub: user.id, sv: '1', uv: 0, sid: 'mine' };
  await signIn('mine', user.id, { lastUsedAt: ago(60) });
  const bad = {
    expired: await appToken(user, { days: 61 }),
    forged: signChatToken({ ...claims, kind: 'app' }, 'another secret', 3600),
    'a chat token': signChatToken({ ...claims, kind: 'chat' }, process.env.APP_TOKEN_SECRET, 3600),
    'another member version': signAppToken({ ...claims, uv: 4 }),
    'another version for everyone': signAppToken({ ...claims, sv: '0' }),
    'somebody deleted': signAppToken({ ...claims, sub: 'nobody' })
  };
  for (const [what, token] of Object.entries(bad)) {
    const { status, json } = await me(token, ios('27.2'));
    assert.equal(status, 401, what);
    assert.equal(json.refreshedToken, undefined, what);
  }
  await bumpUserSessionVersion(user.id);
  assert.equal((await me(good)).status, 401);
  user.sessionVersion = 0;
  await bumpSessionVersion();
  await settled();
  assert.deepEqual(db.signIn.rows.map((each) => each.id), ['mine']);
  assert.deepEqual(versions('mine'), [null, null]);
  assert.ok(Date.now() - row('mine').lastUsedAt >= 60 * MINUTE);
});

test('a token with no date of issue makes no row', async () => {
  const part = (value) => Buffer.from(JSON.stringify(value)).toString('base64url');
  const unsigned = `${part({ alg: 'HS256', typ: 'JWT' })}.${part({ sub: user.id, sv: '1', uv: 0, kind: 'app', exp: Math.floor(Date.now() / 1000) + 3600 })}`;
  const { status, json } = await me(`${unsigned}.${createHmac('sha256', process.env.APP_TOKEN_SECRET).update(unsigned).digest('base64url')}`);
  assert.equal(status, 200);
  assert.equal(json.refreshedToken, undefined);
  await settled();
  assert.equal(db.signIn.rows.length, 0);
});

test('a row with that id but another member’s is never taken for this one’s', async () => {
  await member('mo');
  const old = await oldToken();
  const theirs = { lastUsedAt: ago(60) };
  await signIn(oldTokenSignInId(claimsOf(old)), 'mo', theirs);
  assert.equal(await startSignIn({ userId: user.id, kind: 'IPHONE_APP', id: db.signIn.rows[0].id }), null);
  assert.equal((await me(old, ios('27.2'))).status, 200);
  await settled();
  assert.equal(db.signIn.rows.length, 1);
  const { userId, lastUsedAt, osVersion } = db.signIn.rows[0];
  assert.deepEqual({ userId, lastUsedAt, osVersion }, { userId: 'mo', ...theirs, osVersion: null });
});

test('the id made from an old token: the same each time, and its own for each member and time', () => {
  const id = oldTokenSignInId({ sub: 'cal', iat: 1700000000 });
  assert.match(id, /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/);
  assert.equal(oldTokenSignInId({ sub: 'cal', iat: 1700000000 }), id);
  assert.notEqual(oldTokenSignInId({ sub: 'cal', iat: 1700000001 }), id);
  assert.notEqual(oldTokenSignInId({ sub: 'mo', iat: 1700000000 }), id);
});

test('no table yet: signing in, /me, a refresh and a password change work', async (t) => {
  const logged = quiet(t);
  for (const name of ['create', 'updateMany', 'findMany', 'findUnique', 'deleteMany']) t.mock.method(db.signIn, name, noTable);
  t.mock.method(db.signInOptOut, 'findUnique', noTable);
  const { status, json } = await signInApp(ios('27.2'));
  assert.equal(status, 200);
  assert.equal('sid' in claimsOf(json.token), false);
  for (let i = 0; i < 3; i += 1) {
    const reply = await me(json.token);
    assert.equal(reply.status, 200);
    assert.equal(reply.json.refreshedToken, undefined);
  }
  const { refreshedToken } = (await me(await appToken(user, { days: 31 }))).json;
  assert.equal((await me(refreshedToken)).status, 200);
  const changed = await call(changePassword, { token: json.token, body: { currentPassword: PASSWORD, newPassword: NEXT_PASSWORD } });
  assert.equal((await me(changed.json.token)).status, 200);
  await settled();
  assert.ok(logged.mock.calls.every((c) => !c.arguments.join(' ').includes('secret')));
});

test('opted out: signed in as usual, with no row and no new token', async () => {
  await db.signInOptOut.create({ data: { userId: user.id } });
  const { json } = await signInApp(ios('27.2'));
  assert.equal('sid' in claimsOf(json.token), false);
  for (let i = 0; i < 2; i += 1) assert.equal((await me(json.token)).json.refreshedToken, undefined);
  await settled();
  assert.equal(db.signIn.rows.length, 0);
});

test('a new iOS version updates the row; "off" clears both versions; an older app leaves them', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.now() });
  const updates = t.mock.method(db.signIn, 'updateMany');
  const { json } = await signInApp(ios('27.1'));
  const { id } = db.signIn.rows[0];
  const ask = async (headers) => {
    assert.equal((await me(json.token, headers)).status, 200);
    await settled();
  };
  await ask(ios('27.1'));
  assert.deepEqual(versions(id), ['iOS 27.1', '1.0.0 (5)']);
  t.mock.timers.tick(MINUTE);
  await ask(ios('27.2')); // within 5 minutes of the last note
  assert.deepEqual(versions(id), ['iOS 27.2', '1.0.0 (5)']);
  await ask(ios('27.2', '1.1.0 (6)'));
  assert.deepEqual(versions(id), ['iOS 27.2', '1.1.0 (6)']);

  // An older copy, a part that can't be read, or the same again: nothing changes, or is written.
  const before = updates.mock.callCount();
  await ask({ 'user-agent': IPHONE_UA });
  await ask(ios('27.beta', 'x'));
  await ask(ios('27.2', '1.1.0 (6)'));
  assert.deepEqual(versions(id), ['iOS 27.2', '1.1.0 (6)']);
  assert.equal(updates.mock.callCount(), before);

  await ask({ 'x-mg-app': 'off', 'user-agent': IPHONE_UA });
  assert.deepEqual([row(id).kind, ...versions(id)], ['IPHONE_APP', null, null]);
  await ask({ 'user-agent': IPHONE_UA });
  assert.deepEqual(versions(id), [null, null]);
  // Switched back on, then off again, all within the 5 minutes.
  await ask(ios('27.2'));
  assert.deepEqual(versions(id), ['iOS 27.2', '1.0.0 (5)']);
  await ask({ 'x-mg-app': 'off' });
  assert.deepEqual(versions(id), [null, null]);
});

// What a request says, noted by this instance or another.
const said = (header) => ({ id: 'phone', userId: 'cal', app: appAbout(h({ 'user-agent': IPHONE_UA, ...(header ? { 'x-mg-app': header } : {}) })) });
const phone = (rest) => signIn('phone', user.id, rest);
const inTime = (t) => t.mock.timers.enable({ apis: ['Date'], now: Date.now() + (days += 1) * 24 * 60 * MINUTE }); // what earlier tests left is long past

test('the 5 minutes hold for the row, whichever instance is asked', async (t) => {
  inTime(t);
  const used = ago(1);
  await phone({ lastUsedAt: used, osVersion: 'iOS 27.2', appVersion: '1.0.0 (5)' });
  for (const note of [noteUse, noteElsewhere]) note(said('ios 27.2; 1.0.0 (5)'));
  await settled();
  assert.deepEqual(row('phone').lastUsedAt, used);
  // Older than that, it moves.
  row('phone').lastUsedAt = ago(6);
  t.mock.timers.tick(5 * MINUTE);
  noteElsewhere(said('ios 27.2; 1.0.0 (5)'));
  await settled();
  assert.deepEqual(row('phone').lastUsedAt, new Date());
});

test('anything that differs from the row is saved at once, a first version too', async (t) => {
  inTime(t);
  const cases = [
    [{ osVersion: null, appVersion: null }, 'ios 27.2; 1.0.0 (5)'],
    [{ osVersion: 'iOS 27.2', appVersion: null }, 'ios 27.2; 1.0.0 (5)'],
    [{ osVersion: 'iOS 27.1', appVersion: '1.0.0 (5)' }, 'ios 27.2; 1.0.0 (5)'],
    [{ kind: 'APP', osVersion: 'iOS 27.2', appVersion: '1.0.0 (5)' }, 'ios 27.2; 1.0.0 (5)']
  ];
  for (const [saved, header] of cases) {
    db.signIn.rows.length = 0;
    await phone({ lastUsedAt: ago(1), ...saved });
    noteUse(said(header));
    await settled();
    assert.deepEqual([row('phone').kind, ...versions('phone')], ['IPHONE_APP', 'iOS 27.2', '1.0.0 (5)'], JSON.stringify(saved));
    t.mock.timers.tick(5 * MINUTE);
  }
});

test('"off" always clears what’s saved, whatever another instance did since', async (t) => {
  inTime(t);
  await phone();
  noteUse(said('off'));
  await settled();
  noteElsewhere(said('ios 27.2; 1.0.0 (5)'));
  await settled();
  assert.deepEqual(versions('phone'), ['iOS 27.2', '1.0.0 (5)']);
  noteUse(said('off'));
  await settled();
  assert.deepEqual(versions('phone'), [null, null]);
  // With nothing left to clear, the row isn't written again.
  const { lastUsedAt } = row('phone');
  t.mock.timers.tick(MINUTE);
  noteUse(said('off'));
  await settled();
  assert.deepEqual(row('phone').lastUsedAt, lastUsedAt);
});

test('a write that failed is tried again at the next request', async (t) => {
  inTime(t);
  quiet(t);
  await phone({ lastUsedAt: ago(1), osVersion: 'iOS 27.1' });
  for (const [header, saved] of [['ios 27.2; 1.0.0 (5)', ['iOS 27.2', '1.0.0 (5)']], ['off', [null, null]]]) {
    const broken = t.mock.method(db.signIn, 'updateMany', noTable);
    noteUse(said(header));
    await settled();
    broken.mock.restore();
    assert.notDeepEqual(versions('phone'), saved);
    noteUse(said(header));
    await settled();
    assert.deepEqual(versions('phone'), saved);
  }
});

test('an old token’s row: signed in when it was given out, if that can be right', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.now() });
  const now = Math.floor(Date.now() / 1000);
  const day = 24 * 60 * 60;
  const about = said('ios 27.2; 1.0.0 (5)').app;
  const signedIn = async (issuedAt) => {
    const id = `at ${issuedAt}`;
    noteOldSignIn({ id, userId: user.id, app: about, issuedAt });
    await settled();
    assert.deepEqual(versions(id), ['iOS 27.2', '1.0.0 (5)']);
    return row(id).signedInAt.getTime() / 1000;
  };
  for (const right of [now - 1, now - 59 * day]) assert.equal(await signedIn(right), right);
  for (const wrong of [now + 60, now - 61 * day, 0, -5, now - 10.5, NaN, Infinity, null, undefined, String(now - 5)]) assert.equal(Math.floor(await signedIn(wrong)), now, String(wrong));
});

test('an app of unknown type is put right once it says which it is, and never the other way', async () => {
  const { json } = await signInApp();
  const [saved] = db.signIn.rows;
  assert.equal(saved.kind, 'APP');
  await me(json.token, { 'x-mg-app': 'android 16; 1.0.0 (5)' });
  await settled();
  assert.deepEqual([saved.kind, saved.osVersion], ['ANDROID_APP', 'Android 16']);
  await me(json.token, { 'user-agent': 'something else' });
  await settled();
  assert.equal(saved.kind, 'ANDROID_APP');
});

test('use is noted on any signed-in request, admin ones too, and never on an ended row', async (t) => {
  const { __site: site } = globalThis;
  await member('ada', { role: 'ADMIN' });
  for (const id of ['one', 'two', 'gone']) await signIn(id, id === 'two' ? 'ada' : user.id, { lastUsedAt: ago(60), endedAt: id === 'gone' ? ago(30) : null });
  const asked = await getRequestUser(new Request('https://www.manchestergents.com/api/x', { headers: { authorization: `Bearer ${await appToken(user, { sid: 'one' })}`, ...ios('27.2') } }));
  assert.equal(asked.signInId, 'one');
  site.headers = { authorization: `Bearer ${await appToken(db.user.rows[1], { sid: 'two' })}`, ...ios('27.3') };
  assert.equal((await requireAuth('ADMIN')).user.id, 'ada');
  site.headers = { authorization: `Bearer ${await appToken(user, { sid: 'gone' })}`, ...ios('27.2') };
  // Not an admin: refused as before, whatever the token carries.
  assert.equal((await requireAuth('ADMIN')).status, 403);
  await settled();
  for (const id of ['one', 'two']) assert.ok(Date.now() - row(id).lastUsedAt < MINUTE, id);
  assert.deepEqual([versions('one')[0], versions('two')[0], versions('gone')[0]], ['iOS 27.2', 'iOS 27.3', null]);
  assert.ok(Date.now() - row('gone').lastUsedAt >= 60 * MINUTE);
});

test('counting apps switched off: no row, no new token, sign-in as before', async (t) => {
  // Time stands still, so two tokens made here are the same, dates included. A day
  // no other test has: the daily job isn't started from here either.
  t.mock.timers.enable({ apis: ['Date'], now: new Date('2029-03-01T12:00:00Z') });
  const touched = [db.signIn, db.signInOptOut, db.activityDay].flatMap((table) => ['create', 'findUnique', 'findMany', 'upsert', 'createMany'].map((name) => t.mock.method(table, name)));
  const today = (uv) => signChatToken({ sub: 'cal', sv: '1', uv, kind: 'app' }, process.env.APP_TOKEN_SECRET, APP_TOKEN_TTL_SECONDS);
  for (const [name, value] of [['COUNT_APPS', undefined], ['COUNT_APPS', '0'], ['ANALYTICS_OFF', '1']]) {
    process.env.COUNT_APPS = '1';
    if (value === undefined) delete process.env[name];
    else process.env[name] = value;
    user.sessionVersion = 0;
    user.passwordHash = passwordHash;
    const { json } = await signInApp(ios('27.2'));
    assert.equal(json.token, today(0));
    assert.deepEqual(Object.keys((await me(json.token, ios('27.2'))).json), ['me']);
    assert.deepEqual(Object.keys((await me(await appToken(user, { days: 29 }), ios('27.2'))).json), ['me']);
    assert.equal((await me(await appToken(user, { days: 31 }), ios('27.2'))).json.refreshedToken, today(0));
    const changed = await call(changePassword, { token: json.token, body: { currentPassword: PASSWORD, newPassword: NEXT_PASSWORD }, headers: ios('27.2') });
    assert.deepEqual(changed.json, { changed: true, token: today(1) });
    await settled();
  }
  assert.equal(touched.reduce((n, method) => n + method.mock.callCount(), 0), 0);
});

test('switched off again: a token that has an id still signs them in, and nothing is noted', async () => {
  await signIn('here', user.id, { lastUsedAt: ago(60) });
  const token = await appToken(user, { sid: 'here' });
  process.env.COUNT_APPS = '0';
  assert.equal((await me(token, ios('27.2'))).status, 200);
  globalThis.__site.headers = { authorization: `Bearer ${token}`, ...ios('27.2') };
  assert.equal((await requireAuth()).user.id, 'cal');
  // Its next token is as it would be today.
  assert.equal('sid' in claimsOf((await me(await appToken(user, { days: 31, sid: 'here' }))).json.refreshedToken), false);
  await settled();
  assert.deepEqual(versions('here'), [null, null]);
  assert.ok(Date.now() - row('here').lastUsedAt >= 60 * MINUTE);
  assert.equal(await startSignIn({ userId: user.id, kind: 'IPHONE_APP' }), null);
  // The website's own counting doesn't depend on it.
  assert.ok(await startSignIn({ userId: user.id, kind: 'WEB' }));
});

test('only the app’s own token is ever renewed', () => {
  assert.equal(refreshedAppToken(null), null);
  assert.equal(refreshedAppToken({ via: 'web', id: 'cal', signInId: 'x', tokenIssuedAt: 1 }), null);
});

test('the site’s and the chat server’s tokens are still the same, with or without an id', (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.now() });
  for (const claims of [{ sub: 'cal', sv: '1', uv: 0, kind: 'chat' }, { sub: 'cal', sv: '1', uv: 0, sid: 'here', kind: 'chat' }]) {
    const token = signChatToken(claims, 's', 60);
    assert.equal(chatServerSign(claims, 's', 60), token);
    assert.deepEqual(chatServerVerify(token, 's'), verifyChatToken(token, 's'));
    assert.equal(chatServerVerify(token, 's').sub, 'cal');
  }
});
