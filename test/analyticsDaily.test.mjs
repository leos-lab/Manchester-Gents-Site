// The daily totals and clean-up (lib/analytics/daily.js, sums/kinds.js).
// runDaily remembers the day it has asked about for as long as the process
// runs, so each test has its own day, later than the one before.
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { load, reset, db } from './helpers/site.mjs';

const { inUse, kindTotals } = await load('lib/analytics/sums/kinds.js');
const { runDaily, COUNTED_MEMBER } = await load('lib/analytics/daily.js');
beforeEach(() => {
  reset();
  delete process.env.ANALYTICS_SKIP;
});

const DAY = 24 * 60 * 60 * 1000;
const ago = (now, days) => new Date(now.getTime() - days * DAY);
const signIn = (now, kind, signedIn, used, rest = {}) => ({ userId: 'a', kind, signedInAt: ago(now, signedIn), lastUsedAt: ago(now, used), endedAt: null, ...rest });
const member = (id, rest = {}) => db.user.create({ data: { id, email: `${id}@example.com`, isTest: false, ...rest } });

test('a sign-in is in use for 30 days after its last use', () => {
  const now = new Date('2027-01-15T12:00:00Z');
  assert.equal(inUse(signIn(now, 'IPHONE_APP', 200, 1), now), true);
  assert.equal(inUse(signIn(now, 'IPHONE_APP', 200, 30), now), true);
  assert.equal(inUse(signIn(now, 'IPHONE_APP', 200, 31), now), false);
  assert.equal(inUse(signIn(now, 'ANDROID_APP', 2, 1, { endedAt: ago(now, 1) }), now), false);
});

test('a website cookie ends 30 days after signing in, unless it was renewed', () => {
  const now = new Date('2027-01-15T12:00:00Z');
  assert.equal(inUse(signIn(now, 'WEB', 31, 20), now), false);
  assert.equal(inUse(signIn(now, 'WEB', 31, 0), now), true);
  assert.equal(inUse(signIn(now, 'WEB', 29, 20), now), true);
});

test('totals count members, not sign-ins, and only those in use', () => {
  const now = new Date('2027-01-15T12:00:00Z');
  const rows = [signIn(now, 'WEB', 1, 1), signIn(now, 'WEB', 2, 1), signIn(now, 'IPHONE_APP', 3, 1)];
  assert.deepEqual(kindTotals(rows, now), { webOnly: 0, appOnly: 0, both: 1 });
  rows.push(
    signIn(now, 'WEB', 1, 1, { userId: 'b' }),
    signIn(now, 'APP', 1, 1, { userId: 'c' }),
    signIn(now, 'ANDROID_APP', 1, 1, { userId: 'd' }),
    signIn(now, 'WEB', 90, 60, { userId: 'd' }),
    signIn(now, 'WEB', 90, 60, { userId: 'e' })
  );
  assert.deepEqual(kindTotals(rows, now), { webOnly: 1, appOnly: 2, both: 1 });
});

test('who is counted: not test members, placeholders or those in ANALYTICS_SKIP', () => {
  assert.deepEqual(COUNTED_MEMBER(), { isTest: false, isPlaceholder: false, email: { notIn: [], mode: 'insensitive' } });
  process.env.ANALYTICS_SKIP = ' One@Example.com, two@example.com,';
  assert.deepEqual(COUNTED_MEMBER().email.notIn, ['one@example.com', 'two@example.com']);
  process.env.ANALYTICS_SKIP = '   ';
  assert.deepEqual(COUNTED_MEMBER().email.notIn, []);
});

test('the first call of a UK day saves the totals, once', async () => {
  const now = new Date('2027-06-30T23:30:00Z'); // 1 July in the UK
  process.env.ANALYTICS_SKIP = 'review@example.com';
  await member('web');
  await member('app');
  await member('test', { isTest: true });
  await member('held', { isPlaceholder: true });
  await member('review');
  for (const [userId, kind] of [['web', 'WEB'], ['app', 'IPHONE_APP'], ['test', 'WEB'], ['held', 'WEB'], ['review', 'IPHONE_APP']]) {
    await db.signIn.create({ data: signIn(now, kind, 1, 1, { userId }) });
  }
  assert.deepEqual([await runDaily(now), await runDaily(now)], [true, false]);
  assert.equal(db.activityDay.rows.length, 1);
  const { day, webOnly, appOnly, both } = db.activityDay.rows[0];
  assert.deepEqual({ day, webOnly, appOnly, both }, { day: new Date('2027-07-01T00:00:00Z'), webOnly: 1, appOnly: 1, both: 0 });
});

test('visits and joins go after 13 months, sign-ins and installs 12 months after last use', async () => {
  const now = new Date('2027-07-15T12:00:00Z');
  await member('a');
  for (const [id, day] of [['old', '2026-06-14'], ['kept', '2026-06-15']]) {
    await db.pageVisit.create({ data: { id, day: new Date(`${day}T00:00:00Z`) } });
    await db.webJoin.create({ data: { id, day: new Date(`${day}T00:00:00Z`) } });
  }
  for (const [id, used] of [['old', '2026-07-14'], ['kept', '2026-07-15']]) {
    const at = new Date(`${used}T12:00:00Z`);
    await db.signIn.create({ data: { id, userId: 'a', kind: 'WEB', signedInAt: at, lastUsedAt: at } });
    await db.appInstall.create({ data: { id, lastSeenAt: at } });
  }
  assert.equal(await runDaily(now), true);
  for (const table of [db.pageVisit, db.webJoin, db.signIn, db.appInstall]) assert.deepEqual(table.rows.map((row) => row.id), ['kept']);
});

test('a month with no such date stops at its last day', async () => {
  const now = new Date('2028-03-31T12:00:00Z'); // 13 months before: 28 February 2027
  for (const [id, day] of [['old', '2027-02-27'], ['kept', '2027-02-28']]) {
    await db.pageVisit.create({ data: { id, day: new Date(`${day}T00:00:00Z`) } });
  }
  await runDaily(now);
  assert.deepEqual(db.pageVisit.rows.map((row) => row.id), ['kept']);
});

test('a day another instance has claimed is left alone, without an error for Prisma to log', async (t) => {
  const now = new Date('2028-04-01T12:00:00Z');
  await db.activityDay.create({ data: { day: new Date('2028-04-01T00:00:00Z'), webOnly: 3, appOnly: 2, both: 1 } });
  await db.pageVisit.create({ data: { id: 'old', day: new Date('2020-01-01T00:00:00Z') } });
  const create = t.mock.method(db.activityDay, 'create');
  assert.equal(await runDaily(now), false);
  assert.equal(db.pageVisit.rows.length, 1);
  assert.deepEqual(db.activityDay.rows.map((row) => row.webOnly), [3]);
  assert.equal(create.mock.callCount(), 0);
});

test('a claim that fails is tried again only after a few minutes', async (t) => {
  const logged = t.mock.method(console, 'error', () => {});
  const create = t.mock.method(db.activityDay, 'createMany', async () => {
    throw Object.assign(new Error('The table does not exist: secret detail'), { code: 'P2021' });
  });
  const now = new Date('2028-05-01T12:00:00Z');
  assert.equal(await runDaily(now), false);
  assert.equal(await runDaily(new Date(now.getTime() + 60000)), false);
  assert.equal(create.mock.callCount(), 1);
  assert.deepEqual(logged.mock.calls[0].arguments.slice(1), ['P2021']);
  create.mock.restore();
  assert.equal(await runDaily(new Date(now.getTime() + 6 * 60000)), true);
});

test('ANALYTICS_SKIP finds an address whatever its capitals', async () => {
  process.env.ANALYTICS_SKIP = 'Review@example.com';
  await member('kept');
  await member('review', { email: 'reVIEW@Example.com' });
  const counted = await db.user.findMany({ where: COUNTED_MEMBER() });
  assert.deepEqual(counted.map((user) => user.id), ['kept']);
  const { email } = COUNTED_MEMBER();
  assert.deepEqual((await db.user.findMany({ where: { email: { in: email.notIn, mode: 'insensitive' } } })).map((user) => user.id), ['review']);
  assert.equal(await db.user.count({ where: { email: { in: email.notIn } } }), 0);
});

test('one part of the clean-up failing doesn’t stop the others', async (t) => {
  const logged = t.mock.method(console, 'error', () => {});
  const now = new Date('2028-05-20T12:00:00Z');
  const long = new Date('2020-01-01T00:00:00Z');
  await db.pageVisit.create({ data: { id: 'visit', day: long } });
  await db.webJoin.create({ data: { id: 'join', day: long } });
  await db.signIn.create({ data: { id: 'signIn', userId: 'a', kind: 'WEB', signedInAt: long, lastUsedAt: long } });
  await db.appInstall.create({ data: { id: 'install', lastSeenAt: long } });
  t.mock.method(db.pageVisit, 'deleteMany', async () => {
    throw Object.assign(new Error('secret detail'), { code: 'P2021' });
  });
  // Before it has even started.
  t.mock.method(db.signIn, 'deleteMany', () => {
    throw new TypeError('secret detail');
  });
  assert.equal(await runDaily(now), true);
  assert.deepEqual([db.webJoin.rows.length, db.appInstall.rows.length], [0, 0]);
  assert.deepEqual(logged.mock.calls.map((c) => c.arguments.slice(1)), [['P2021'], ['TypeError']]);
});

test('the clean-up asks for one thing at a time: the page’s own connections are few', async (t) => {
  let running = 0;
  let most = 0;
  let asked = 0;
  for (const table of [db.pageVisit, db.webJoin, db.signIn, db.appInstall]) {
    t.mock.method(table, 'deleteMany', async () => {
      asked += 1;
      most = Math.max(most, (running += 1));
      await new Promise((resolve) => setImmediate(resolve));
      running -= 1;
    });
  }
  await runDaily(new Date('2028-05-25T12:00:00Z'));
  assert.deepEqual([asked, most], [4, 1]);
});

test('a failed clean-up or total doesn’t throw, and the other is still done', async (t) => {
  const logged = t.mock.method(console, 'error', () => {});
  const fail = async () => {
    throw new TypeError('secret detail');
  };
  const broken = t.mock.method(db.pageVisit, 'deleteMany', fail);
  await member('a');
  let now = new Date('2028-06-01T12:00:00Z');
  await db.signIn.create({ data: signIn(now, 'WEB', 1, 1) });
  assert.equal(await runDaily(now), true);
  assert.equal(db.activityDay.rows[0].webOnly, 1);
  broken.mock.restore();

  t.mock.method(db.signIn, 'findMany', fail);
  now = new Date('2028-06-02T12:00:00Z');
  await db.pageVisit.create({ data: { id: 'old', day: new Date('2020-01-01T00:00:00Z') } });
  assert.equal(await runDaily(now), true);
  assert.equal(db.pageVisit.rows.length, 0);
  assert.deepEqual(logged.mock.calls.map((c) => c.arguments[1]), ['TypeError', 'TypeError']);
});
