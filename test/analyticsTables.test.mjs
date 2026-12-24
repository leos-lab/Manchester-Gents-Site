// The analytics tables as the test database stands in for them, and a check that
// their migration is safe to run before the code that uses it.
import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { db, reset } from './helpers/site.mjs';

beforeEach(reset);

const TABLES = ['signIn', 'signInOptOut', 'activityDay', 'pageVisit', 'webJoin', 'appInstall', 'appInstallUpdate', 'appUpdate'];
const day = (date) => new Date(`${date}T00:00:00Z`);
const duplicate = { code: 'P2002' };

test('every analytics table is there, and reset empties it', async () => {
  for (const name of TABLES) await db[name].create({ data: {} });
  reset();
  for (const name of TABLES) assert.equal(await db[name].count(), 0, name);
});

test('a sign-in starts now, not ended, with no versions', async () => {
  const before = Date.now();
  const row = await db.signIn.create({ data: { userId: 'u1', kind: 'WEB' } });
  assert.ok(row.signedInAt.getTime() >= before && row.lastUsedAt.getTime() >= before);
  assert.deepEqual([row.endedAt, row.osVersion, row.appVersion], [null, null, null]);
});

test('an install starts with no failed updates and is first and last seen now', async () => {
  const install = await db.appInstall.create({ data: { id: 'i1' } });
  assert.deepEqual(install.failedUpdateIds, []);
  assert.ok(install.firstSeenAt instanceof Date && install.lastSeenAt instanceof Date);
  const update = await db.appInstallUpdate.create({ data: { installId: 'i1', updateId: 'a' } });
  assert.ok(update.firstSeenAt instanceof Date);
});

test('gt and lte compare, and a missing value matches neither', async () => {
  for (const [id, endedAt] of [['a', day('2026-12-01')], ['b', day('2026-12-02')], ['c', null]]) {
    await db.signIn.create({ data: { id, endedAt } });
  }
  const ids = async (endedAt) => (await db.signIn.findMany({ where: { endedAt } })).map((row) => row.id);
  assert.deepEqual(await ids({ gt: day('2026-12-01') }), ['b']);
  assert.deepEqual(await ids({ lte: day('2026-12-01') }), ['a']);
  assert.deepEqual(await ids({ lt: day('2026-12-02') }), ['a']);
});

test('a date is found by its time, not by being the same object', async () => {
  await db.activityDay.create({ data: { day: day('2026-12-24'), webOnly: 0, appOnly: 0, both: 0 } });
  assert.ok(await db.activityDay.findUnique({ where: { day: day('2026-12-24') } }));
  assert.equal(await db.activityDay.count({ where: { day: day('2026-12-23') } }), 0);
});

test('a second row with the same key is refused, as Prisma does', async () => {
  const cases = [
    ['activityDay', { day: day('2026-12-24') }, { day: day('2026-12-25') }],
    ['signInOptOut', { userId: 'u1' }, { userId: 'u2' }],
    ['appInstallUpdate', { installId: 'i1', updateId: 'a' }, { installId: 'i1', updateId: 'b' }],
    ['appUpdate', { id: 'a' }, { id: 'b' }],
    ['user', { id: 'u1' }, { id: 'u2' }]
  ];
  for (const [name, first, other] of cases) {
    await db[name].create({ data: first });
    await assert.rejects(db[name].create({ data: { ...first } }), duplicate, name);
    await db[name].create({ data: other });
    assert.equal(await db[name].count(), 2, name);
  }
});

test('createMany adds them all, or none when one is a duplicate', async () => {
  const update = (updateId) => ({ installId: 'i1', updateId });
  assert.deepEqual(await db.appInstallUpdate.createMany({ data: [update('a')] }), { count: 1 });
  await assert.rejects(db.appInstallUpdate.createMany({ data: [update('b'), update('a')] }), duplicate);
  assert.equal(await db.appInstallUpdate.count(), 1);
});

test('createMany with skipDuplicates leaves out what is there or repeated', async () => {
  await db.pageVisit.create({ data: { id: 'a' } });
  const result = await db.pageVisit.createMany({ data: [{ id: 'a' }, { id: 'b' }, { id: 'b' }, {}], skipDuplicates: true });
  assert.deepEqual(result, { count: 2 });
  assert.equal(await db.pageVisit.count(), 3);
});

// Code can reach live before its migration, and sign-in reads every User column.
test('the migration adds nothing to User and drops nothing', () => {
  const sql = readFileSync(new URL('../prisma/migrations/20261224120000_analytics/migration.sql', import.meta.url), 'utf8');
  assert.match(sql, /CREATE TABLE "SignIn"/);
  assert.doesNotMatch(sql, /ALTER TABLE "User"/);
  assert.doesNotMatch(sql, /\bDROP\b/);
});
