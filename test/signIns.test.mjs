// Noting sign-ins (lib/analytics/signIns.js), and where they start, are used and
// end: the real lib/auth.js, NextAuth itself and the real routes, with the
// stand-ins from helpers/site.mjs. What matters most is that counting never
// breaks or holds up a sign-in.
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire, register } from 'node:module';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import bcrypt from 'bcryptjs';
import { appToken, call, cookie, db, load, notices, reset } from './helpers/site.mjs';

const require = createRequire(import.meta.url);
const stand = (code) => `data:text/javascript,${encodeURIComponent(code)}`;
// The real one, which only a bundler imports cleanly.
const credentials = stand(`import provider from ${JSON.stringify(pathToFileURL(require.resolve('next-auth/providers/credentials')).href)}; export default provider.default;`);
register(
  stand(`
    export async function resolve(specifier, context, next) {
      return specifier === 'next-auth/providers/credentials' ? { url: ${JSON.stringify(credentials)}, shortCircuit: true } : next(specifier, context);
    }`),
  import.meta.url
);
const { default: NextAuth } = require('next-auth/next');

const { startSignIn, noteUse, endSignIn, endSignIns, forgetSignIns } = await load('lib/analytics/signIns.js');
const { settled } = await load('lib/analytics/afterReply.js');
const { bumpSessionVersion, bumpUserSessionVersion, signOutForGood } = await load('lib/sessionVersion.js');
const { getRequestUser } = await load('lib/requestUser.js');
const { authOptions } = await load('lib/auth.js?real');
const { POST: changePassword } = await load('app/api/profile/password/route.js');

const PASSWORD = 'a good password';
const NEXT_PASSWORD = 'another good password';
const passwordHash = await bcrypt.hash(PASSWORD, 4);
const MINUTE = 60 * 1000;
const ago = (minutes) => new Date(Date.now() - minutes * MINUTE);
const row = (id) => db.signIn.rows.find((each) => each.id === id);
const member = (id) => db.user.create({ data: { id, email: `${id}@example.com`, instagramHandle: id, passwordHash, emailVerifiedAt: new Date(), isTest: false } });
const signIn = (id, userId, rest = {}) => db.signIn.create({ data: { id, userId, kind: 'WEB', ...rest } });
const quiet = (t) => t.mock.method(console, 'error', () => {});
// What we logged: Node writes its own warnings the same way.
const kinds = (logged) => logged.mock.calls.map((c) => c.arguments).filter(([line]) => String(line).startsWith('Analytics:')).map((args) => args.at(-1));
const ended = () => db.signIn.rows.filter((each) => each.endedAt).map((each) => each.id);

let user;
beforeEach(async () => {
  await settled();
  reset();
  delete process.env.ANALYTICS_OFF;
  user = await member('cal');
});

test('signing in saves a row, and nothing about the browser', async () => {
  const id = await startSignIn({ userId: user.id, kind: 'WEB' });
  assert.deepEqual(Object.keys(db.signIn.rows[0]).sort(), ['appVersion', 'createdAt', 'endedAt', 'id', 'kind', 'lastUsedAt', 'osVersion', 'signedInAt', 'userId']); // createdAt: the test table's own
  assert.equal(db.signIn.rows[0].id, id);
  const { userId, kind, osVersion, appVersion, endedAt } = db.signIn.rows[0];
  assert.deepEqual({ userId, kind, osVersion, appVersion, endedAt }, { userId: 'cal', kind: 'WEB', osVersion: null, appVersion: null, endedAt: null });
});

test('with an id: that row once, and the same id again', async (t) => {
  const logged = quiet(t);
  const asked = { userId: user.id, kind: 'IPHONE_APP', osVersion: 'iOS 27.2', appVersion: '1.0.0 (5)', id: 'given' };
  assert.deepEqual(await Promise.all([startSignIn(asked), startSignIn(asked)]), ['given', 'given']);
  assert.equal(db.signIn.rows.length, 1);
  assert.deepEqual([row('given').osVersion, row('given').appVersion], ['iOS 27.2', '1.0.0 (5)']);
  assert.deepEqual(kinds(logged), []);
});

test('no table yet: sign-in goes on without it', async (t) => {
  const logged = quiet(t);
  t.mock.method(db.signIn, 'create', async () => {
    throw Object.assign(new Error('The table does not exist: secret detail'), { code: 'P2021' });
  });
  assert.equal(await startSignIn({ userId: user.id, kind: 'WEB' }), null);
  // Only the kind of error is logged.
  assert.deepEqual(kinds(logged), ['P2021']);
});

test('a write that’s stuck holds a sign-in up for a second at most, and may fail later', async (t) => {
  const logged = quiet(t);
  const unhandled = t.mock.fn();
  process.on('unhandledRejection', unhandled);
  t.after(() => process.off('unhandledRejection', unhandled));
  let fail;
  let reached;
  const writing = new Promise((resolve) => (reached = resolve));
  t.mock.method(db.signIn, 'create', () => {
    reached();
    return new Promise((_, reject) => (fail = reject));
  });
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const result = startSignIn({ userId: user.id, kind: 'WEB' });
  await writing;
  t.mock.timers.tick(1000);
  assert.equal(await result, null);
  t.mock.timers.reset();
  fail(Object.assign(new Error('Connection lost'), { code: 'P1017' }));
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(unhandled.mock.callCount(), 0);
  assert.deepEqual(kinds(logged), ['TimeoutError', 'P1017']);
});

// A write that gets through only after the limit; gives what startSignIn said.
async function savedLate(t, asked) {
  const create = db.signIn.create;
  let finish;
  let reached;
  const writing = new Promise((resolve) => (reached = resolve));
  const late = t.mock.method(db.signIn, 'create', async (query) => {
    reached();
    await new Promise((resolve) => (finish = resolve));
    return create(query);
  });
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const result = startSignIn({ userId: user.id, kind: 'WEB', ...asked });
  await writing;
  t.mock.timers.tick(1000);
  const id = await result;
  t.mock.timers.reset();
  finish();
  await settled(); // it's kept going after the reply
  late.mock.restore();
  return id;
}

test('saved after the limit: the row goes again, as no session knows it', async (t) => {
  quiet(t);
  const removals = t.mock.method(db.signIn, 'deleteMany');
  assert.equal(await savedLate(t), null);
  assert.equal(removals.mock.callCount(), 1);
  assert.equal(db.signIn.rows.length, 0);
});

test('saved after the limit with an id: it stays, as asking again finds it', async (t) => {
  quiet(t);
  assert.equal(await savedLate(t, { id: 'given' }), null);
  assert.equal(await startSignIn({ userId: user.id, kind: 'WEB', id: 'given' }), 'given');
  assert.deepEqual(db.signIn.rows.map((each) => each.id), ['given']);
});

test('stuck before the row is made: it isn’t made afterwards', async (t) => {
  quiet(t);
  let answer;
  let reached;
  const looking = new Promise((resolve) => (reached = resolve));
  t.mock.method(db.signInOptOut, 'findUnique', () => {
    reached();
    return new Promise((resolve) => (answer = resolve));
  });
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const result = startSignIn({ userId: user.id, kind: 'WEB' });
  await looking;
  t.mock.timers.tick(1000);
  assert.equal(await result, null);
  t.mock.timers.reset();
  answer(null);
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(db.signIn.rows.length, 0);
});

test('opted out, or counting switched off: no row', async () => {
  await db.signInOptOut.create({ data: { userId: user.id } });
  assert.equal(await startSignIn({ userId: user.id, kind: 'WEB' }), null);
  await member('mo');
  process.env.ANALYTICS_OFF = '1';
  assert.equal(await startSignIn({ userId: 'mo', kind: 'WEB' }), null);
  assert.equal(db.signIn.rows.length, 0);
});

test('last used moves at most every 5 minutes, and never on an ended row', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.now() });
  const updates = t.mock.method(db.signIn, 'updateMany');
  const [four, six, eight] = [ago(4), ago(6), ago(8)];
  await signIn('four', user.id, { lastUsedAt: four });
  await signIn('six', user.id, { lastUsedAt: six });
  await signIn('gone', user.id, { lastUsedAt: eight, endedAt: six });

  noteUse({ id: 'six', app: null });
  noteUse({ id: 'six', app: null });
  await settled();
  noteUse({ id: 'six', app: null });
  await settled();
  assert.equal(updates.mock.callCount(), 1);
  assert.deepEqual(row('six').lastUsedAt, new Date());

  noteUse({ id: 'four', app: null });
  noteUse({ id: 'gone', app: null });
  await settled();
  assert.deepEqual(row('four').lastUsedAt, four);
  assert.deepEqual([row('gone').lastUsedAt, row('gone').endedAt], [eight, six]);

  t.mock.timers.tick(5 * MINUTE);
  noteUse({ id: 'six', app: null });
  await settled();
  assert.deepEqual(row('six').lastUsedAt, new Date());
});

test('no id (an older session), or counting switched off: only the daily job', async (t) => {
  // A day no other test here has.
  t.mock.timers.enable({ apis: ['Date'], now: new Date('2029-02-01T12:00:00Z') });
  const updates = t.mock.method(db.signIn, 'updateMany');
  await db.pageVisit.create({ data: { id: 'old', day: new Date('2020-01-01T00:00:00Z') } });
  noteUse({ id: null, app: null });
  await settled();
  assert.equal(db.pageVisit.rows.length, 0);

  t.mock.timers.setTime(new Date('2029-02-02T12:00:00Z').getTime());
  process.env.ANALYTICS_OFF = '1';
  await signIn('off', user.id, { lastUsedAt: ago(60) });
  await db.pageVisit.create({ data: { id: 'old', day: new Date('2020-01-01T00:00:00Z') } });
  noteUse({ id: 'off', app: null });
  await settled();
  assert.equal(db.pageVisit.rows.length, 0);
  assert.deepEqual(row('off').lastUsedAt, ago(60));
  // Totals would fall as if members were leaving: zeros mean "no data".
  const { day, webOnly, appOnly, both } = db.activityDay.rows.at(-1);
  assert.deepEqual({ day, webOnly, appOnly, both }, { day: new Date('2029-02-02T00:00:00Z'), webOnly: 0, appOnly: 0, both: 0 });
  assert.equal(updates.mock.callCount(), 0);
  assert.equal(db.signIn.rows.length, 1);
});

test('a member deleted in between: no error', async (t) => {
  const logged = quiet(t);
  noteUse({ id: 'deleted', app: null });
  await settled();
  await endSignIn('deleted');
  assert.deepEqual(kinds(logged), []);
  assert.equal(db.signIn.rows.length, 0);
});

test('deleting a member removes their sign-ins and their opt-out', async () => {
  await member('mo');
  for (const id of ['cal', 'mo']) {
    await signIn(id, id);
    await db.signInOptOut.create({ data: { userId: id } });
  }
  await db.user.delete({ where: { id: 'cal' } });
  assert.deepEqual(db.signIn.rows.map((each) => each.userId), ['mo']);
  assert.deepEqual(db.signInOptOut.rows.map((each) => each.userId), ['mo']);
  // The real database does it by itself.
  const sql = readFileSync(new URL('../prisma/migrations/20261224120000_analytics/migration.sql', import.meta.url), 'utf8');
  for (const table of ['SignIn', 'SignInOptOut']) {
    assert.match(sql, new RegExp(`ALTER TABLE "${table}" ADD CONSTRAINT "${table}_userId_fkey" [^;]*ON DELETE CASCADE`));
  }
});

test('changing the password ends the others and keeps this one', async () => {
  await member('mo');
  for (const id of ['here', 'elsewhere']) await signIn(id, user.id);
  await signIn('theirs', 'mo');
  cookie.session = { user: { id: user.id, role: 'MEMBER', emailVerified: true, sessionVersion: 0 }, signInId: 'here' };
  // An id in the request itself counts for nothing.
  const { status, json } = await call(changePassword, { body: { currentPassword: PASSWORD, newPassword: NEXT_PASSWORD, signInId: 'elsewhere', keepSignInId: 'elsewhere' } });
  assert.equal(status, 200);
  assert.ok(json.sessionProof);
  assert.deepEqual(ended(), ['elsewhere']);
});

test('a reset link, and "log everyone out", end them all', async () => {
  await member('mo');
  const before = ago(60);
  await signIn('one', user.id);
  await signIn('two', user.id);
  await signIn('earlier', user.id, { endedAt: before });
  await signIn('theirs', 'mo');
  await bumpUserSessionVersion(user.id);
  assert.deepEqual(ended(), ['one', 'two', 'earlier']);
  assert.deepEqual(row('earlier').endedAt, before);
  await bumpSessionVersion();
  assert.deepEqual(ended(), ['one', 'two', 'earlier', 'theirs']);
});

test('rows are ended once the version has changed, before the chat server is told', async (t) => {
  // Someone signing in again while that's slow must not have their new row ended.
  const order = [];
  const updateMany = db.signIn.updateMany;
  t.mock.method(db.signIn, 'updateMany', async (query) => {
    order.push({ version: user.sessionVersion, everyone: db.globalSetting.rows.length, told: notices.length });
    return updateMany(query);
  });
  await bumpUserSessionVersion(user.id);
  await bumpSessionVersion();
  assert.deepEqual(order, [{ version: 1, everyone: 0, told: 0 }, { version: 1, everyone: 1, told: 1 }]);
  assert.equal(notices.length, 2);
});

test('an account claimed by someone new keeps none of the earlier sign-ins, nor their opt-out', async () => {
  await member('mo');
  for (const userId of [user.id, 'mo']) await db.signInOptOut.create({ data: { userId } });
  await signIn('one', user.id);
  await signIn('two', user.id, { endedAt: ago(60) });
  await signIn('theirs', 'mo');
  await signOutForGood(user.id);
  assert.deepEqual(db.signIn.rows.map((each) => each.id), ['theirs']);
  assert.deepEqual(db.signInOptOut.rows.map((each) => each.userId), ['mo']);
});

test('forgetting: one part failing doesn’t stop the other', async (t) => {
  quiet(t);
  await signIn('one', user.id);
  await db.signInOptOut.create({ data: { userId: user.id } });
  t.mock.method(db.signIn, 'deleteMany', async () => {
    throw new TypeError('secret detail');
  });
  await forgetSignIns(user.id);
  assert.equal(db.signInOptOut.rows.length, 0);
});

test('nobody’s id: nothing is ended or forgotten (Prisma would take that as everyone)', async (t) => {
  const updates = t.mock.method(db.signIn, 'updateMany');
  const deletes = t.mock.method(db.signIn, 'deleteMany');
  const optOuts = t.mock.method(db.signInOptOut, 'deleteMany');
  for (const nobody of [undefined, null]) {
    await endSignIn(nobody);
    await forgetSignIns(nobody);
  }
  assert.equal(updates.mock.callCount() + deletes.mock.callCount() + optOuts.mock.callCount(), 0);
});

test('a database that fails breaks no sign-out, password change or claim', async (t) => {
  const logged = quiet(t);
  const fail = async () => {
    throw new TypeError('secret detail');
  };
  t.mock.method(db.signIn, 'updateMany', fail);
  const deletes = t.mock.method(db.signIn, 'deleteMany', fail);
  await endSignIn('one');
  await endSignIns({ userId: user.id });
  assert.equal(await bumpUserSessionVersion(user.id), 1);
  await signOutForGood(user.id);
  assert.ok(await bumpSessionVersion());
  deletes.mock.restore(); // the daily clean-up may run now
  noteUse({ id: 'failing', app: null });
  await settled();
  assert.deepEqual(kinds(logged), Array(7).fill('TypeError'));
  assert.ok(logged.mock.calls.every((c) => !c.arguments.join(' ').includes('secret')));
});

test('who is asking comes with their sign-in; the app’s has none yet', async () => {
  const ask = (headers = {}) => getRequestUser(new Request('https://www.manchestergents.com/api/x', { headers }));
  cookie.session = { user: { id: user.id, role: 'MEMBER' }, signInId: 'here' };
  assert.equal((await ask()).signInId, 'here');
  cookie.session = { user: { id: user.id, role: 'MEMBER' } };
  assert.equal((await ask()).signInId, null);
  assert.equal((await ask({ authorization: `Bearer ${await appToken(user)}` })).signInId, null);
});

// A browser on the real site: NextAuth, with its cookies kept between requests.
function browser() {
  const cookies = {};
  const ask = async (action, { method = 'GET', body } = {}) => {
    const headers = {};
    let reply;
    const res = {
      getHeader: (name) => headers[name],
      setHeader: (name, value) => { headers[name] = value; },
      status: () => res,
      json: (value) => { reply = value; },
      send: (value) => { reply = value; },
      end: () => {}
    };
    const csrfToken = cookies['__Host-next-auth.csrf-token']?.split('|')[0];
    await NextAuth({ query: { nextauth: action }, cookies: { ...cookies }, headers: {}, method, body: { ...body, csrfToken, json: 'true' } }, res, authOptions);
    for (const line of [headers['Set-Cookie'] || []].flat()) {
      const [, name, value] = line.match(/^([^=]+)=([^;]*)/);
      if (value) cookies[name] = decodeURIComponent(value);
      else delete cookies[name];
    }
    return reply;
  };
  return {
    signIn: async (password) => {
      await ask(['csrf']);
      return ask(['callback', 'credentials'], { method: 'POST', body: { identifier: 'cal', password } });
    },
    session: () => ask(['session']),
    update: (data) => ask(['session'], { method: 'POST', body: { data } }),
    signOut: () => ask(['signout'], { method: 'POST' })
  };
}

test('NextAuth: signing in, a new password, and signing out', async () => {
  const [here, elsewhere] = [browser(), browser()];
  await elsewhere.signIn(PASSWORD);
  await here.signIn(PASSWORD);
  assert.equal(db.signIn.rows.length, 2);
  const [there, mine] = db.signIn.rows;
  const session = await here.session();
  assert.equal(session.signInId, mine.id);

  cookie.session = session;
  const { json } = await call(changePassword, { body: { currentPassword: PASSWORD, newPassword: NEXT_PASSWORD } });
  assert.ok(there.endedAt && !mine.endedAt);
  assert.equal((await elsewhere.session())?.user, undefined);

  // This browser moves on to the new version with its own row, whatever else it sends.
  const kept = await here.update({ sessionProof: json.sessionProof, signInId: there.id });
  assert.equal(kept.user.id, user.id);
  assert.equal(kept.signInId, mine.id);
  assert.equal((await here.session()).signInId, mine.id);

  await here.signOut();
  assert.ok(mine.endedAt);
  assert.equal(db.signIn.rows.length, 2);
});

test('NextAuth: signing in and out works with no table, and with no sign-in noted', async (t) => {
  quiet(t);
  const missing = async () => {
    throw Object.assign(new Error('The table does not exist'), { code: 'P2021' });
  };
  for (const name of ['create', 'updateMany', 'findMany']) t.mock.method(db.signIn, name, missing);
  t.mock.method(db.signInOptOut, 'findUnique', missing);
  const here = browser();
  await here.signIn(PASSWORD);
  const session = await here.session();
  assert.equal(session.user.id, user.id);
  assert.equal(session.signInId, null);
  await here.signOut();
  assert.equal((await here.session())?.user, undefined);
});

test('only a session that’s still valid counts as use', async () => {
  const session = (token) => authOptions.callbacks.session({ session: { user: {} }, token: { id: user.id, sessionVersion: '1', userSessionVersion: 0, ...token } });
  for (const id of ['valid', 'reset', 'everyone']) await signIn(id, user.id, { lastUsedAt: ago(60) });
  assert.equal(await session({ signInId: 'reset', userSessionVersion: 7 }), null);
  assert.equal(await session({ signInId: 'everyone', sessionVersion: '0' }), null);
  assert.equal((await session({ signInId: 'valid' })).signInId, 'valid');
  await settled();
  const used = db.signIn.rows.filter((each) => Date.now() - each.lastUsedAt < MINUTE).map((each) => each.id);
  assert.deepEqual(used, ['valid']);
});
