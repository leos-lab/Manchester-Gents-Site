// What the update server passes on about update checks (update-server/src/
// checks.js): which update each copy of the app is on, saved through the real
// route. Nothing of it is a member's.
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { db, load, reset } from './helpers/site.mjs';
import { isRuntimeVersion } from '../update-server/src/keys.js';

const { POST } = await load('app/api/internal/app-checks/route.js');
const { updateSums } = await load('lib/analytics/sums/updates.js');

const SECRET = 'test-analytics-secret';
const INSTALL = 'a'.repeat(43);
const id = (n) => `0000${n.toString(16).padStart(4, '0')}-1111-4222-8333-abcdefabcdef`;
const RUNTIME = 'aa74'.repeat(10);
const check = (rest = {}) => ({ install: INSTALL, platform: 'ios', runtimeVersion: RUNTIME, updateId: id(1), builtIn: false, onLatest: true, failed: [], ...rest });
const update = (rest = {}) => ({ id: id(1), platform: 'ios', runtimeVersion: RUNTIME, publishedAt: '2026-12-20T10:00:00.000Z', message: 'A fix', ...rest });
const install = (n) => `${n}`.padStart(43, 'b');

const request = (raw, authorization) =>
  new Request('https://www.manchestergents.com/api/internal/app-checks', { method: 'POST', headers: authorization ? { authorization } : {}, body: raw });
async function post(body, { authorization = `Bearer ${SECRET}`, raw = JSON.stringify(body) } = {}) {
  const res = await POST(request(raw, authorization));
  return { status: res.status, json: await res.json() };
}
const send = (checks, updates = []) => post({ checks, updates });
const saved = () => [db.appInstall, db.appInstallUpdate, db.appUpdate].map((table) => table.rows.length);

beforeEach(() => {
  reset();
  process.env.ANALYTICS_WRITE_SECRET = SECRET;
  process.env.COUNT_APPS = '1';
  delete process.env.ANALYTICS_OFF;
  delete process.env.MAINTENANCE_MODE;
});

test('a first check makes an install, what it was seen on, and the update', async () => {
  const reply = await send([check({ failed: [id(9)] })], [update()]);
  assert.deepEqual(reply, { status: 200, json: { ok: true } });
  assert.deepEqual(saved(), [1, 1, 1]);
  const row = db.appInstall.rows[0];
  assert.deepEqual(
    [row.id, row.platform, row.runtimeVersion, row.updateId, row.builtIn, row.onLatest, row.failedUpdateIds],
    [INSTALL, 'ios', RUNTIME, id(1), false, true, [id(9)]]
  );
  assert.deepEqual([db.appInstallUpdate.rows[0].installId, db.appInstallUpdate.rows[0].updateId], [INSTALL, id(1)]);
  assert.deepEqual(db.appUpdate.rows[0].publishedAt, new Date('2026-12-20T10:00:00.000Z'));
});

test('the same again makes neither twice, and only when it was last seen moves', async () => {
  await send([check()], [update()]);
  const before = new Date('2026-12-01T00:00:00Z');
  Object.assign(db.appInstall.rows[0], { firstSeenAt: before, lastSeenAt: before });
  db.appInstallUpdate.rows[0].firstSeenAt = before;

  await send([check()], [update({ message: 'Another message' })]);
  assert.deepEqual(saved(), [1, 1, 1]);
  assert.ok(db.appInstall.rows[0].lastSeenAt > before);
  assert.deepEqual(db.appInstall.rows[0].firstSeenAt, before);
  assert.deepEqual(db.appInstallUpdate.rows[0].firstSeenAt, before);
  assert.equal(db.appUpdate.rows[0].message, 'A fix');
});

test('a new update adds one and keeps the first date; the install holds the latest state', async () => {
  await send([check()]);
  const before = new Date('2026-12-01T00:00:00Z');
  db.appInstallUpdate.rows[0].firstSeenAt = before;
  await send([check({ updateId: id(2), onLatest: false, failed: [id(3)] })]);
  assert.deepEqual(db.appInstallUpdate.rows.map((row) => row.updateId), [id(1), id(2)]);
  assert.deepEqual(db.appInstallUpdate.rows[0].firstSeenAt, before);
  assert.deepEqual([db.appInstall.rows[0].updateId, db.appInstall.rows[0].onLatest, db.appInstall.rows[0].failedUpdateIds], [id(2), false, [id(3)]]);
});

test('a built-in version, or no update id, adds no update seen', async () => {
  await send([check({ builtIn: true }), check({ install: install(1), updateId: null })]);
  assert.deepEqual(saved(), [2, 0, 0]);
});

test('the same install twice in one body: the last one wins', async () => {
  await send([check(), check({ updateId: id(2), platform: 'android' })]);
  assert.deepEqual(saved(), [1, 1, 0]);
  assert.deepEqual([db.appInstall.rows[0].platform, db.appInstall.rows[0].updateId], ['android', id(2)]);
});

test('a bad check is left out without losing the good ones', async (t) => {
  t.mock.method(console, 'warn', () => {});
  const bad = [
    { install: 'a'.repeat(42) }, { install: 'a'.repeat(44) }, { install: `${'a'.repeat(42)}+` }, { install: 7 },
    { platform: 'web' }, { platform: 'IOS' },
    { runtimeVersion: '../1' }, { runtimeVersion: '' }, { runtimeVersion: 'a'.repeat(129) },
    { updateId: 'not-a-uuid' }, { updateId: `${id(1)}0` }, { updateId: undefined },
    { builtIn: 'false' }, { builtIn: null }, { onLatest: 1 },
    { failed: id(1) }, { failed: ['nope'] }, { failed: undefined }
  ];
  // Each with its own install, unless the install is what's wrong.
  const checks = [...bad.map((rest, n) => check({ install: install(n), ...rest })), null, 'x', [], check()];
  assert.equal((await send(checks)).status, 200);
  assert.deepEqual(db.appInstall.rows.map((row) => row.id), [INSTALL]);
});

test('ids are saved in lower case, and a long list of failed ones is cut', async () => {
  const failed = Array.from({ length: 25 }, (_, n) => id(n + 100).toUpperCase());
  await send([check({ updateId: id(1).toUpperCase(), failed })], [update({ id: id(1).toUpperCase() })]);
  const row = db.appInstall.rows[0];
  assert.equal(row.updateId, id(1));
  assert.deepEqual(row.failedUpdateIds, failed.slice(0, 10).map((each) => each.toLowerCase()));
  assert.equal(db.appInstallUpdate.rows[0].updateId, id(1));
  assert.equal(db.appUpdate.rows[0].id, id(1));
});

test('runtime versions are allowed as the update server allows them', async (t) => {
  t.mock.method(console, 'warn', () => {});
  for (const runtimeVersion of ['1', '1.0.0', 'a_b-c.d', 'a'.repeat(128), 'a..b', '.a', 'a/b', 'a b', 'a'.repeat(129), 'é']) {
    reset();
    await send([check({ runtimeVersion })]);
    assert.equal(db.appInstall.rows.length === 1, isRuntimeVersion(runtimeVersion), runtimeVersion);
  }
});

test('a bad update is left out, and a long message is cut at 500 characters', async (t) => {
  t.mock.method(console, 'warn', () => {});
  const bad = [
    { id: 'x' }, { platform: 'web' }, { runtimeVersion: '..' }, { publishedAt: 'yesterday' },
    { publishedAt: '2026-02-30T10:00:00.000Z' }, { publishedAt: '2026-13-01T10:00:00Z' }, { publishedAt: 1766224800000 }, { message: null },
    // Before there was an app. Postgres has no year 0, so it would lose the whole batch.
    { publishedAt: '0000-01-01T00:00:00Z' }, { publishedAt: '2019-12-31T23:59:59.999Z' }
  ];
  const long = `${'m'.repeat(499)}😀tail`;
  await send([], [...bad.map((rest, n) => update({ id: id(n + 20), ...rest })), null, update({ message: long }), update({ id: id(2), message: 'a\0b\ud800', publishedAt: '2026-12-20T10:00:00Z' })]);
  assert.deepEqual(db.appUpdate.rows.map((row) => row.id), [id(1), id(2)]);
  assert.equal(db.appUpdate.rows[0].message, `${'m'.repeat(499)}😀`); // never half a character
  assert.equal(db.appUpdate.rows[1].message, 'ab\ufffd'); // nothing the database would refuse
});

test('an update published from 2020 on is kept', async () => {
  await send([], [update({ publishedAt: '2020-01-01T00:00:00Z' })]);
  assert.equal(db.appUpdate.rows.length, 1);
});

test('how many entries were left out is logged, and nothing of them', async (t) => {
  const log = t.mock.method(console, 'warn', () => {});
  await send([check(), check()], [update()]); // the same copy twice isn't a bad entry
  assert.equal(log.mock.callCount(), 0);
  await send([check(), check({ platform: 'web' }), null], [update(), update({ id: 'secret detail' })]);
  assert.deepEqual(log.mock.calls.map((call) => call.arguments), [['Analytics: app check entries left out', 3]]);
});

test('a body of the wrong shape, or with over 500 checks or updates, is refused whole', async () => {
  const many = Array.from({ length: 501 }, (_, n) => check({ install: install(n) }));
  const bodies = [null, [], 'x', {}, { checks: [check()] }, { updates: [] }, { checks: {}, updates: [] }, { checks: [check()], updates: 'x' },
    { checks: many, updates: [] }, { checks: [check()], updates: Array.from({ length: 501 }, () => update()) }];
  for (const body of bodies) assert.equal((await post(body)).status, 400, JSON.stringify(body)?.slice(0, 60));
  assert.equal((await post(null, { raw: '{"checks":' })).status, 400);
  assert.equal((await post(null, { raw: '' })).status, 400);
  assert.deepEqual(saved(), [0, 0, 0]);
});

test('a full batch of 500 with failed ids fits; a body over the limit is refused', async () => {
  const failed = [1, 2, 3, 4, 5].map(id);
  const checks = Array.from({ length: 500 }, (_, n) => check({ install: install(n), platform: 'android', failed }));
  assert.equal((await send(checks, [update()])).status, 200);
  assert.equal(db.appInstall.rows.length, 500);
  reset();
  // No Content-Length to go by: it's counted as it arrives.
  const raw = JSON.stringify({ checks: [check()], updates: [], padding: 'x'.repeat(512 * 1024) });
  assert.equal((await post(null, { raw })).status, 400);
  assert.deepEqual(saved(), [0, 0, 0]);
});

test('copies that say the same are brought up to date in one query', async (t) => {
  const calls = [];
  for (const name of ['appInstall', 'appInstallUpdate', 'appUpdate']) {
    for (const method of ['create', 'createMany', 'update', 'updateMany', 'upsert', 'findUnique', 'findMany']) {
      const real = db[name][method];
      t.mock.method(db[name], method, (query) => {
        calls.push(`${name}.${method}`);
        return real.call(db[name], query);
      });
    }
  }
  const checks = Array.from({ length: 200 }, (_, n) => check({ install: install(n), updateId: id((n % 2) + 1) }));
  await send(checks, [update(), update({ id: id(2) })]);
  // One each to add, one for the runtime version, and one for each different state.
  assert.deepEqual(calls.sort(), ['appInstall.createMany', 'appInstall.updateMany', 'appInstall.updateMany', 'appInstall.updateMany', 'appInstallUpdate.createMany', 'appUpdate.createMany']);
});

test('a copy that moves to another runtime version is first seen on it then, and only then', async () => {
  const before = new Date('2026-12-01T00:00:00Z');
  await send([check(), check({ install: install(1) })]);
  for (const row of db.appInstall.rows) row.firstSeenAt = before;

  await send([check({ runtimeVersion: 'next', updateId: null, builtIn: true }), check({ install: install(1), updateId: id(2) })]);
  const [moved, stayed] = db.appInstall.rows;
  assert.equal(moved.runtimeVersion, 'next');
  assert.ok(moved.firstSeenAt > before);
  assert.deepEqual(stayed.firstSeenAt, before); // another update isn't another runtime version

  moved.firstSeenAt = before;
  await send([check({ runtimeVersion: 'next', updateId: null, builtIn: true })]);
  assert.deepEqual(moved.firstSeenAt, before);
});

test('a copy whose state misses out on the limit keeps its runtime version and date', async () => {
  const before = new Date('2026-12-01T00:00:00Z');
  const checks = Array.from({ length: 51 }, (_, n) => check({ install: install(n), runtimeVersion: `new-${n}` }));
  for (const { install: known } of checks) {
    await db.appInstall.create({ data: { id: known, platform: 'ios', runtimeVersion: RUNTIME, updateId: null, builtIn: true, onLatest: true, firstSeenAt: before, lastSeenAt: before } });
  }
  await send(checks);
  const kept = db.appInstall.rows.filter((row) => row.runtimeVersion === RUNTIME);
  assert.deepEqual(kept.map((row) => [row.id, row.firstSeenAt, row.lastSeenAt]), [[install(50), before, before]]);
  assert.ok(db.appInstall.rows.slice(0, 50).every((row) => row.firstSeenAt > before));
});

test('an old phone moving to a brand-new build doesn’t make that build look old', async () => {
  const days = (n) => new Date(Date.now() - n * 24 * 60 * 60 * 1000);
  // Both on the last build, which has an update. The old one never took it.
  await send([check({ updateId: null, builtIn: true }), check({ install: install(1) })], [update({ publishedAt: days(10).toISOString() })]);
  db.appInstall.rows[0].firstSeenAt = days(90);
  db.appInstall.rows[1].firstSeenAt = days(20);
  // It's given the new store build, which has no update yet.
  await send([check({ runtimeVersion: 'next', updateId: null, builtIn: true })]);
  const { needsStore } = updateSums({ installs: db.appInstall.rows, reached: db.appInstallUpdate.rows, updates: db.appUpdate.rows, now: new Date() });
  assert.equal(needsStore.ios, 0);
});

test('at most 50 different states are brought up to date, those most copies share first', async (t) => {
  const before = new Date('2026-12-01T00:00:00Z');
  // 58 copies that each say something of their own, then 2 pairs that agree.
  const states = [...Array.from({ length: 58 }, (_, n) => n + 10), 1, 1, 2, 2];
  const checks = states.map((state, n) => check({ install: install(n), updateId: id(state) }));
  for (const { install: known } of checks) {
    await db.appInstall.create({ data: { id: known, platform: 'ios', runtimeVersion: RUNTIME, updateId: null, builtIn: false, onLatest: false, firstSeenAt: before, lastSeenAt: before } });
  }
  const writes = t.mock.method(db.appInstall, 'updateMany');
  assert.equal((await send(checks)).status, 200);
  assert.equal(writes.mock.callCount(), 51); // and one for the runtime version they share
  const moved = db.appInstall.rows.filter((row) => row.lastSeenAt > before).map((row) => row.id);
  assert.equal(moved.length, 52); // both pairs, and 48 of the others
  for (const n of [58, 59, 60, 61]) assert.ok(moved.includes(install(n)), `copy ${n}`);
  // The rest wait for their next check; what each was seen on is kept all the same.
  assert.equal(db.appInstallUpdate.rows.length, 62);
});

test('what each copy was seen on is saved before the states, which a cut-off request may not reach', async (t) => {
  t.mock.method(console, 'error', () => {});
  t.mock.method(db.appInstall, 'updateMany', async () => {
    throw new Error('cut off');
  });
  assert.equal((await send([check()])).status, 500);
  assert.equal(db.appInstallUpdate.rows.length, 1);
});

// ---- switched off ----

const seen = async () => {
  await send([check({ failed: [id(9)] }), check({ install: install(1) })], [update()]);
  await send([check({ updateId: id(2) })]);
  assert.deepEqual(saved(), [2, 3, 1]);
};

test('a copy that says "off" is forgotten, with what it ran; the others stay', async () => {
  await seen();
  assert.deepEqual(await post({ checks: [], updates: [], off: [INSTALL, install(7)] }), { status: 200, json: { ok: true } });
  assert.deepEqual(saved(), [1, 1, 1]);
  assert.deepEqual([db.appInstall.rows[0].id, db.appInstallUpdate.rows[0].installId], [install(1), install(1)]);
});

test('said to be off and on in one body, it’s off', async () => {
  await seen();
  await post({ checks: [check(), check({ install: install(1) })], updates: [], off: [INSTALL] });
  assert.deepEqual(db.appInstall.rows.map((row) => row.id), [install(1)]);
});

test('a copy is forgotten with counting off too, and nothing else is saved', async () => {
  await seen();
  for (const [name, value, off] of [['COUNT_APPS', '0', INSTALL], ['ANALYTICS_OFF', '1', install(1)]]) {
    process.env[name] = value;
    assert.equal((await post({ checks: [check({ install: install(5) })], updates: [], off: [off] })).status, 200);
  }
  assert.deepEqual(saved(), [0, 0, 1]);
});

test('nobody is forgotten without the update server’s secret, or during maintenance', async () => {
  await seen();
  const body = { checks: [], updates: [], off: [INSTALL] };
  for (const authorization of [null, 'Bearer wrong', 'Bearer ']) assert.equal((await post(body, { authorization })).status, 401);
  process.env.ANALYTICS_READ_SECRET = 'the-portal-secret';
  assert.equal((await post(body, { authorization: 'Bearer the-portal-secret' })).status, 401);
  delete process.env.ANALYTICS_READ_SECRET;
  process.env.MAINTENANCE_MODE = '1';
  assert.equal((await post(body)).status, 503);
  assert.deepEqual(saved(), [2, 3, 1]);
});

test('an update server from before "off" sends none, and one that isn’t a list, or is too long, is refused', async (t) => {
  t.mock.method(console, 'warn', () => {});
  await seen();
  assert.equal((await send([], [])).status, 200);
  const forget = t.mock.method(db.appInstall, 'deleteMany');
  assert.equal((await post({ checks: [], updates: [], off: [] })).status, 200);
  for (const off of ['x', {}, null, INSTALL, Array(501).fill(INSTALL)]) assert.equal((await post({ checks: [], updates: [], off })).status, 400);
  // Only a whole code: nothing that could match more than one copy.
  for (const off of [null, 7, '', 'a', '%', {}, { contains: 'a' }, [INSTALL]]) assert.equal((await post({ checks: [], updates: [], off: [off] })).status, 200);
  assert.equal(forget.mock.callCount(), 0);
  assert.deepEqual(saved(), [2, 3, 1]);
});

test('no secret set: 503; a wrong or missing one: 401, whatever is sent', async () => {
  const body = { checks: [check()], updates: [] };
  for (const authorization of [null, 'Bearer wrong', SECRET, 'Bearer ']) {
    assert.equal((await post(body, { authorization })).status, 401, String(authorization));
  }
  assert.equal((await post(null, { authorization: null, raw: 'junk' })).status, 401);
  delete process.env.ANALYTICS_WRITE_SECRET;
  assert.equal((await post(body)).status, 503);
  assert.equal((await post(body, { authorization: null })).status, 503);
  assert.deepEqual(saved(), [0, 0, 0]);
});

test('with the apps not counted it answers ok and saves nothing', async () => {
  for (const [name, value] of [['COUNT_APPS', undefined], ['COUNT_APPS', '0'], ['ANALYTICS_OFF', '1']]) {
    process.env.COUNT_APPS = '1';
    delete process.env.ANALYTICS_OFF;
    if (value === undefined) delete process.env[name];
    else process.env[name] = value;
    assert.deepEqual(await send([check()], [update()]), { status: 200, json: { ok: true } });
    assert.deepEqual(saved(), [0, 0, 0]);
  }
});

test('nothing is saved during maintenance: 503, so the update server drops the batch', async () => {
  process.env.MAINTENANCE_MODE = '1';
  assert.equal((await send([check()], [update()])).status, 503);
  assert.deepEqual(saved(), [0, 0, 0]);
});

test('a database failure: 500 with no detail, only the code logged, and safe to send again', async (t) => {
  const log = t.mock.method(console, 'error', () => {});
  const failure = t.mock.method(db.appInstallUpdate, 'createMany', async () => {
    throw Object.assign(new Error(`secret detail ${INSTALL}`), { code: 'P2021' });
  });
  const reply = await send([check()], [update()]);
  assert.deepEqual(reply, { status: 500, json: { error: 'Something went wrong.' } });
  assert.deepEqual(log.mock.calls.map((call) => call.arguments), [['Analytics: saving app checks failed', 'P2021']]);
  failure.mock.restore();
  assert.equal((await send([check()], [update()])).status, 200);
  assert.deepEqual(saved(), [1, 1, 1]);
});
