// The website chat's token request (lib/chatTokenRequest.js, W7).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { askChatToken, untilAnswered } from '../lib/chatTokenRequest.js';

const answer = (status, body) => async () => new Response(typeof body === 'string' ? body : JSON.stringify(body), { status });

test('a token, and where the chat server is', async () => {
  assert.deepEqual(await askChatToken(answer(200, { token: 't', chatUrl: 'wss://chat' })), { token: 't', chatUrl: 'wss://chat' });
  assert.deepEqual(await askChatToken(answer(200, { token: 't', chatUrl: null })), { token: 't', chatUrl: null });
});

test('signed out: only a 401, or the 403 for an address that isn’t confirmed', async () => {
  assert.deepEqual(await askChatToken(answer(401, { error: 'Not authenticated.' })), { signedOut: true, unverified: false });
  assert.deepEqual(await askChatToken(answer(401, '<html>')), { signedOut: true, unverified: false });
  assert.deepEqual(await askChatToken(answer(403, { code: 'email_unverified' })), { signedOut: true, unverified: true });
});

test('no network, a 502 and anything else throw: not signed out', async () => {
  await assert.rejects(askChatToken(async () => Promise.reject(new TypeError('Failed to fetch'))));
  for (const [status, body] of [[502, '<html>Bad gateway</html>'], [502, {}], [503, { error: 'maintenance' }], [500, { error: 'x' }], [403, { error: 'Blocked' }], [403, '<html>'], [429, {}], [200, '<html>Wi-Fi sign-in</html>'], [200, {}]])
    await assert.rejects(askChatToken(answer(status, body)), `${status} ${JSON.stringify(body)}`);
});

const tick = () => new Promise((resolve) => setImmediate(resolve));
function asking(ask, random = () => 0.5) {
  const s = { delays: [], answers: [], fails: 0, retry: null };
  s.it = untilAnswered(ask, {
    onAnswer: (a) => s.answers.push(a),
    onFail: () => (s.fails += 1),
    setTimer: (fn, ms) => {
      s.delays.push(ms);
      s.retry = fn;
      return 1;
    },
    clearTimer: () => {},
    random
  });
  return s;
}

test('the first one is asked for until it’s answered, further apart, then no more', async () => {
  let down = true;
  let asked = 0;
  const s = asking(async () => {
    asked += 1;
    if (down) throw new Error('502');
    return { signedOut: true };
  });
  await tick();
  for (let i = 0; i < 6; i += 1) {
    s.retry();
    await tick();
  }
  assert.deepEqual(s.delays, [500, 1000, 2000, 5000, 10000, 20000, 20000]);
  assert.equal(s.fails, 7);
  // Back online: at once.
  down = false;
  s.it.now();
  await tick();
  assert.deepEqual(s.answers, [{ signedOut: true }]);
  s.it.now();
  s.retry();
  await tick();
  assert.equal(asked, 8);
});

test('one at a time, and none once the page has gone', async () => {
  let resolve;
  let asked = 0;
  const s = asking(() => {
    asked += 1;
    return new Promise((r) => (resolve = r));
  });
  s.it.now();
  assert.equal(asked, 1);
  s.it.stop();
  resolve({ token: 't' });
  await tick();
  assert.deepEqual(s.answers, []);
});

test('the waits are spread, from half to one and a half times each', async () => {
  const waits = [500, 1000, 2000, 5000, 10000, 20000, 20000];
  for (const [random, times] of [[() => 0, 0.5], [() => 0.9, 1.4]]) {
    const s = asking(async () => Promise.reject(new Error('502')), random);
    await tick();
    while (s.delays.length < waits.length) {
      s.retry();
      await tick();
    }
    assert.deepEqual(s.delays, waits.map((ms) => ms * times));
    s.it.stop();
  }
});

test('it gives up on an answer before the chat server gives up on the connection (10 seconds)', async (t) => {
  const waits = [];
  t.mock.method(AbortSignal, 'timeout', (ms) => (waits.push(ms), undefined));
  await askChatToken(answer(200, { token: 't' }));
  assert.equal(waits.length, 1);
  assert.ok(waits[0] <= 9000 && waits[0] >= 5000, `${waits[0]}`);
});
