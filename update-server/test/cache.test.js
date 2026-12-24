// Pointers are read from storage at most once per 30 s per channel /
// platform / runtime version, hits and misses alike.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createPointerCache } from '../src/app.js';
import { pointerKey } from '../src/keys.js';
import { RUNTIME, fakeStorage, parseMultipart, startServer, updateHeaders } from './helpers.js';

const pointer = (which) =>
  JSON.stringify({ schema: 1, current: { kind: 'manifest', id: which, body: JSON.stringify({ which }), signature: 'sig="eA==", keyid="main"' }, history: [] });

test('pointer reads are cached for the TTL, then read again', async () => {
  let clock = 1_000_000;
  const storage = fakeStorage();
  const key = pointerKey('production', 'ios', RUNTIME);
  const srv = await startServer({ storage, cacheTtlMs: 30_000, now: () => clock });
  const which = async (over) => {
    const res = await fetch(`${srv.base}/manifest`, { headers: updateHeaders(over) });
    if (res.status === 204) return 204;
    return JSON.parse(parseMultipart(res.headers.get('content-type'), await res.text())[0].body).which;
  };
  try {
    // A miss is cached too.
    assert.equal(await which(), 204);
    assert.equal(await which(), 204);
    assert.equal(storage.calls.get, 1);

    // Published meanwhile: still 204 until the TTL runs out.
    storage.set(key, pointer('first'));
    clock += 29_000;
    assert.equal(await which(), 204);
    assert.equal(storage.calls.get, 1);
    clock += 1_000;
    assert.equal(await which(), 'first');
    assert.equal(storage.calls.get, 2);

    // Many launches inside the TTL: one read.
    for (let i = 0; i < 20; i++) assert.equal(await which(), 'first');
    assert.equal(storage.calls.get, 2);

    // A new publish shows up after the TTL.
    storage.set(key, pointer('second'));
    clock += 30_001;
    assert.equal(await which(), 'second');
    assert.equal(storage.calls.get, 3);

    // Each pointer has its own entry.
    assert.equal(await which({ 'expo-platform': 'android' }), 204);
    assert.equal(storage.calls.get, 4);
    assert.equal(await which(), 'second');
    assert.equal(storage.calls.get, 4);
  } finally {
    await srv.close();
  }
});

// Anyone can ask about made-up runtime versions, so the cache can't keep them all.
function reader(options) {
  const storage = fakeStorage();
  const get = createPointerCache({ storage, ...options });
  return async (key) => {
    const before = storage.calls.get;
    await get(key);
    return storage.calls.get - before; // 1 if it had to go to storage
  };
}

test('keeps 500 pointers at most, dropping the oldest', async () => {
  const reads = reader({ now: () => 0 });
  for (let i = 0; i < 500; i++) await reads(`k${i}`);
  assert.equal(await reads('k0'), 0);
  assert.equal(await reads('made-up'), 1);
  assert.equal(await reads('k499'), 0);
  assert.equal(await reads('k0'), 1);
});

test('a pointer read again counts as new', async () => {
  let time = 0;
  const reads = reader({ ttlMs: 1000, now: () => time, max: 2 });
  await reads('a');
  await reads('b');
  time = 1000;
  assert.equal(await reads('a'), 1);
  await reads('c');
  assert.equal(await reads('a'), 0);
  assert.equal(await reads('b'), 1);
});
