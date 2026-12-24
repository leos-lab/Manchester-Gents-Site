// The daily visitor code (lib/analytics/visitorCode.js). Each test has its own
// days: the random values are remembered while the process runs.
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { load, reset, workerEnv } from './helpers/site.mjs';

const { visitorCode } = await load('lib/analytics/visitorCode.js');
beforeEach(reset);

function fakeKv() {
  const values = new Map();
  const puts = [];
  return {
    values,
    puts,
    get: async (key) => values.get(key) ?? null,
    put: async (key, value, { expirationTtl } = {}) => {
      puts.push({ key, expirationTtl });
      values.set(key, value);
    }
  };
}
const person = { ip: '203.0.113.7', userAgent: 'Mozilla/5.0 (test)' };

test('the same person on one day has one code; the next day another', async () => {
  workerEnv.VISIT_SALT = fakeKv();
  const day = '2027-03-01';
  const code = await visitorCode({ ...person, day });
  assert.match(code, /^[\w-]{22}$/);
  assert.ok(!code.includes(person.ip) && !code.includes('Mozilla'));
  assert.equal(await visitorCode({ ...person, day }), code);
  assert.notEqual(await visitorCode({ ...person, ip: '203.0.113.8', day }), code);
  assert.notEqual(await visitorCode({ ...person, userAgent: 'another', day }), code);
  assert.notEqual(await visitorCode({ ...person, day: '2027-03-02' }), code);
});

test('the random value lasts two days at most, and tomorrow’s is made ahead', async () => {
  const kv = (workerEnv.VISIT_SALT = fakeKv());
  await visitorCode({ ...person, day: '2027-03-31' });
  assert.deepEqual(
    [...kv.puts].sort((a, b) => a.key.localeCompare(b.key)),
    [{ key: '2027-03-31', expirationTtl: 172800 }, { key: '2027-04-01', expirationTtl: 259200 }]
  );
  assert.equal(Buffer.from(kv.values.get('2027-03-31'), 'base64url').length, 32);
  assert.notEqual(kv.values.get('2027-03-31'), kv.values.get('2027-04-01'));
  await visitorCode({ ...person, day: '2027-03-31' });
  assert.equal(kv.puts.length, 2);
});

test('a value another Worker made is used, not replaced', async () => {
  const kv = (workerEnv.VISIT_SALT = fakeKv());
  const value = Buffer.alloc(32, 1).toString('base64url');
  kv.values.set('2027-05-01', value);
  kv.values.set('2027-05-02', value);
  const code = await visitorCode({ ...person, day: '2027-05-01' });
  assert.equal(await visitorCode({ ...person, day: '2027-05-02' }), code); // same value, same code
  assert.deepEqual(kv.puts.map((p) => p.key), ['2027-05-03']);
});

test('no KV: still a code', async () => {
  const code = await visitorCode({ ...person, day: '2027-06-01' });
  assert.match(code, /^[\w-]{22}$/);
  assert.equal(await visitorCode({ ...person, day: '2027-06-01' }), code);
});

test('KV failing: still a code, and KV is asked again next time', async (t) => {
  t.mock.method(console, 'error', () => {});
  const down = async () => {
    throw new Error('KV is down');
  };
  workerEnv.VISIT_SALT = { get: down, put: down };
  const day = '2027-07-01';
  const code = await visitorCode({ ...person, day });
  assert.equal(await visitorCode({ ...person, day }), code);
  const kv = (workerEnv.VISIT_SALT = fakeKv());
  await visitorCode({ ...person, day });
  assert.ok(kv.values.has(day));
});

test('a refused write (another Worker’s got there first) uses theirs', async (t) => {
  t.mock.method(console, 'error', () => {});
  const theirs = Buffer.alloc(32, 2).toString('base64url');
  const kv = fakeKv();
  workerEnv.VISIT_SALT = {
    get: kv.get,
    put: async (key) => {
      kv.values.set(key, theirs);
      throw new Error('429 Too Many Requests');
    }
  };
  const code = await visitorCode({ ...person, day: '2027-08-01' });
  assert.equal(await visitorCode({ ...person, day: '2027-08-02' }), code);
});

test('writes refused, reads working: our own value only until KV has one', async (t) => {
  t.mock.method(console, 'error', () => {});
  const kv = fakeKv();
  workerEnv.VISIT_SALT = {
    get: kv.get,
    put: async () => {
      throw new Error('429 Too Many Requests');
    }
  };
  const day = '2027-09-01';
  const own = await visitorCode({ ...person, day });
  assert.equal(await visitorCode({ ...person, day }), own);
  const theirs = Buffer.alloc(32, 3).toString('base64url');
  kv.values.set(day, theirs);
  const after = await visitorCode({ ...person, day });
  assert.notEqual(after, own);
  kv.values.set('2027-09-02', theirs);
  assert.equal(await visitorCode({ ...person, day: '2027-09-02' }), after);
});
