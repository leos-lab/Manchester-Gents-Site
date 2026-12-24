// Counting refused sign-ins and floods (lib/securityCounts.js), and the private
// address the portal's watcher reads them from.
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { db, load, reset, workerEnv } from './helpers/site.mjs';

// Limits only count on Workers.
Object.defineProperty(globalThis.navigator, 'userAgent', { value: 'Cloudflare-Workers' });
const counts = await load('lib/securityCounts.js');
const { settled } = await load('lib/analytics/afterReply.js');
const { isRateLimited } = await load('lib/rateLimit.js');
const { POST: appLogin } = await load('app/api/v1/auth/login/route.js');
const { GET } = await load('app/api/internal/security/route.js');

const SECRET = 'the-watcher-secret';
const HOST = 'uat.manchestergents.com';

beforeEach(() => {
  reset();
  delete process.env.MAINTENANCE_MODE;
  Object.assign(process.env, { SECURITY_COUNTS: '1', SECURITY_READ_SECRET: SECRET });
  counts.GATHER.ms = 0;
});

const rows = () => db.securityCount.rows.map(({ kind, count }) => [kind, count]).sort();
const ask = (authorization = `Bearer ${SECRET}`) => GET(new Request(`https://${HOST}/api/internal/security`, { headers: { host: HOST, ...(authorization && { authorization }) } }));

test('a burst is written once, not once each', async (t) => {
  const write = t.mock.method(db.securityCount, 'upsert');
  for (let i = 0; i < 40; i += 1) counts.noteSecurity('sign_in_failed');
  counts.noteSecurity('sign_in_blocked');
  await settled();
  assert.deepEqual(rows(), [['sign_in_blocked', 1], ['sign_in_failed', 40]]);
  assert.equal(write.mock.callCount(), 2);
});

test('the same ten minutes add up in one row, which says nothing of who', async () => {
  counts.noteSecurity('sign_in_failed', new Date('2026-12-26T10:01:00Z'));
  await settled();
  counts.noteSecurity('sign_in_failed', new Date('2026-12-26T10:09:59Z'));
  counts.noteSecurity('sign_in_failed', new Date('2026-12-26T10:10:00Z'));
  await settled();
  const kept = db.securityCount.rows.map(({ createdAt, ...row }) => ({ ...row, at: row.at.toISOString() }));
  assert.deepEqual(kept, [
    { id: '2026-12-26T10:00:00.000Z sign_in_failed', at: '2026-12-26T10:00:00.000Z', kind: 'sign_in_failed', count: 2 },
    { id: '2026-12-26T10:10:00.000Z sign_in_failed', at: '2026-12-26T10:10:00.000Z', kind: 'sign_in_failed', count: 1 }
  ]);
});

test('work a Worker stopped part-way doesn’t stop the counting for good', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-12-26T10:00:00Z') });
  counts.GATHER.ms = 60; // still waiting, as far as the next ones know
  counts.noteSecurity('sign_in_failed');
  counts.GATHER.ms = 0;
  t.mock.timers.setTime(Date.parse('2026-12-26T10:00:31Z'));
  counts.noteSecurity('sign_in_failed');
  await settled();
  assert.equal(db.securityCount.rows.reduce((sum, { count }) => sum + count, 0), 2);
});

test('off unless switched on, and a kind it doesn’t know is a mistake', async () => {
  for (const value of ['0', '', undefined]) {
    if (value === undefined) delete process.env.SECURITY_COUNTS;
    else process.env.SECURITY_COUNTS = value;
    counts.noteSecurity('sign_in_failed');
  }
  await settled();
  assert.deepEqual(rows(), []);
  process.env.SECURITY_COUNTS = '1';
  assert.throws(() => counts.noteSecurity('someone@example.com'));
});

test('a database that can’t take it breaks nothing, and the log says only the kind of error', async (t) => {
  const log = t.mock.method(console, 'error', () => {});
  t.mock.method(db.securityCount, 'upsert', async () => {
    throw Object.assign(new Error('secret detail'), { code: 'P2021' });
  });
  counts.noteSecurity('sign_in_failed');
  await settled();
  assert.ok(log.mock.callCount() >= 1);
  assert.ok(!JSON.stringify(log.mock.calls.map((call) => call.arguments)).includes('secret detail'));
});

test('each limit that turns someone away is counted as what it is; visits aren’t', async () => {
  const blocked = { RL_LOGIN: 'sign_in_blocked', RL_LOGIN_IP: 'sign_in_blocked', RL_SIGNUP: 'sign_up_blocked', RL_RESET: 'reset_blocked', RL_UPLOAD: 'upload_blocked', RL_VISIT: null, RL_VISIT_ALL: null };
  for (const [limiter, kind] of Object.entries(blocked)) {
    reset();
    for (const success of [true, false]) {
      workerEnv[limiter] = { limit: async () => ({ success }) };
      await isRateLimited(new Request('https://x.test/', { headers: { 'cf-connecting-ip': '203.0.113.7' } }), limiter);
    }
    await settled();
    assert.deepEqual(rows(), kind ? [[kind, 1]] : [], limiter);
    delete workerEnv[limiter];
  }
});

test('the app’s sign-in: a wrong password counts, an empty form doesn’t', async () => {
  const send = (body) => appLogin(new Request(`https://${HOST}/api/v1/auth/login`, { method: 'POST', headers: { host: HOST }, body: JSON.stringify(body) }));
  assert.equal((await send({ identifier: 'nobody@example.com', password: 'wrong' })).status, 401);
  assert.equal((await send({})).status, 400);
  await settled();
  assert.deepEqual(rows(), [['sign_in_failed', 1]]);
});

test('the website’s sign-in counts a wrong password in the same place', () => {
  // The tests stand in for lib/auth.js, so this reads it.
  const source = readFileSync(new URL('../lib/auth.js', import.meta.url), 'utf8');
  assert.match(source, /if \(!user \|\| user\.isPlaceholder \|\| !isValid\) \{\s+noteSecurity\('sign_in_failed'\);/);
});

test('the watcher’s address: the last two hours, and each admin by a code and a name', async () => {
  await db.user.create({ data: { id: 'a1', role: 'ADMIN', firstName: 'Ada', shareFirstName: true, instagramHandle: 'ada', email: 'ada@example.com', sessionVersion: 3 } });
  await db.user.create({ data: { id: 'm1', role: 'MEMBER', instagramHandle: 'max', email: 'max@example.com' } });
  counts.noteSecurity('sign_in_failed', new Date(Date.now() - 3 * 60 * 60 * 1000));
  counts.noteSecurity('sign_in_failed');
  await settled();
  const reply = await ask();
  assert.equal(reply.status, 200);
  assert.equal(reply.headers.get('cache-control'), 'no-store');
  const body = await reply.json();
  assert.equal(body.stage, 'uat');
  assert.equal(body.counting, true);
  assert.deepEqual(body.windows.map(({ kind, count }) => [kind, count]), [['sign_in_failed', 1]]);
  assert.equal(body.admins.length, 1);
  const [{ ref, name, changes }] = body.admins;
  assert.match(ref, /^[0-9a-f]{16}$/);
  assert.ok(name);
  assert.equal(changes, 3);
  // Neither ids nor addresses leave the site.
  assert.ok(!/a1"|@example/.test(JSON.stringify(body)));
});

test('nobody gets in without the secret, and it’s shut until there is one', async () => {
  for (const wrong of ['', 'Bearer ', 'Bearer nope', SECRET]) assert.equal((await ask(wrong)).status, 401);
  delete process.env.SECURITY_READ_SECRET;
  assert.equal((await ask()).status, 503);
});

test('without its table the address says so', async (t) => {
  t.mock.method(console, 'error', () => {});
  t.mock.method(db.securityCount, 'findMany', async () => {
    throw Object.assign(new Error(), { code: 'P2021' });
  });
  assert.equal((await ask()).status, 503);
});

test('the migration only adds a table', () => {
  const folder = readdirSync(new URL('../prisma/migrations/', import.meta.url)).find((name) => name.endsWith('_security_counts'));
  const sql = readFileSync(new URL(`../prisma/migrations/${folder}/migration.sql`, import.meta.url), 'utf8');
  const statements = sql.replace(/^--.*$/gm, '').split(';').map((each) => each.trim()).filter(Boolean);
  assert.ok(statements.length && statements.every((each) => /^CREATE (TABLE|INDEX) "SecurityCount/.test(each)), sql);
});
