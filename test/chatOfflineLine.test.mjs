// When the website chat says it isn't connected (lib/chatOfflineLine.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { OFFLINE_LINE_MS, offlineLine } from '../lib/chatOfflineLine.js';

function line() {
  const s = { shown: [], timer: null };
  s.it = offlineLine({
    onChange: (on) => s.shown.push(on),
    setTimer: (fn, ms) => ((s.timer = { fn, ms }), 1),
    clearTimer: () => (s.timer = null)
  });
  s.pass = () => {
    const { fn } = s.timer;
    s.timer = null;
    fn();
  };
  return s;
}

test('a blip says nothing: only 2 to 3 seconds without a connection', () => {
  assert.ok(OFFLINE_LINE_MS >= 2000 && OFFLINE_LINE_MS <= 3000);
  const s = line();
  s.it.set(true);
  assert.equal(s.timer.ms, OFFLINE_LINE_MS);
  s.it.set(false);
  assert.deepEqual([s.timer, s.shown], [null, []]);
});

test('the wait is from when it dropped, not from the last try', () => {
  const s = line();
  s.it.set(true);
  const { timer } = s;
  s.it.set(true);
  assert.equal(s.timer, timer);
});

test('shown once, and gone at once when it’s back; then the same again', () => {
  const s = line();
  for (let i = 0; i < 2; i += 1) {
    s.it.set(true);
    s.pass();
    s.it.set(true);
    assert.equal(s.timer, null);
    s.it.set(false);
    s.it.set(false);
  }
  assert.deepEqual(s.shown, [true, false, true, false]);
});

test('the page has gone: nothing more', () => {
  const s = line();
  s.it.set(true);
  s.it.stop();
  assert.deepEqual([s.timer, s.shown], [null, []]);
  // React mounts twice in development.
  s.it.set(true);
  s.pass();
  assert.deepEqual(s.shown, [true]);
});
