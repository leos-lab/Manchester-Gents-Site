import { test } from 'node:test';
import assert from 'node:assert/strict';
import { keyboardOverlap } from '../src/lib/keyboardRoom.js';

// The Android tester's phone: 923pt tall, a 336pt keyboard, a 110pt status
// bar and header above the chat (F8).
const phone = { screen: 923, keyboard: 336 };

test('a chat that ends at the foot of the screen makes room for the whole keyboard', () => {
  assert.equal(keyboardOverlap({ ...phone, bottom: 110 + 813 }), 336);
  // What went wrong: taking the chat to start at the top of the screen.
  assert.equal(keyboardOverlap({ ...phone, bottom: 0 + 813 }), 226);
});

test('above a tab bar, only for what the keyboard covers', () => {
  assert.equal(keyboardOverlap({ ...phone, bottom: 923 - 80 }), 256);
  // On its way up, still behind the tab bar.
  assert.equal(keyboardOverlap({ screen: 923, keyboard: 60, bottom: 923 - 80 }), 0);
});

test('no keyboard, no room; not measured yet, all of it', () => {
  assert.equal(keyboardOverlap({ screen: 923, keyboard: 0, bottom: 923 }), 0);
  assert.equal(keyboardOverlap({ ...phone, bottom: null }), 336);
});
