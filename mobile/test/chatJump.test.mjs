import { test } from 'node:test';
import assert from 'node:assert/strict';
import { askJump, jumpDone, pendingJump } from '../src/lib/chatJump.js';

test('a jump waits for its own chat, until that has got there', () => {
  askJump({ roomId: 'r1', messageId: 'm1' }, 0);
  assert.equal(pendingJump('r2', 1), null);
  assert.equal(pendingJump('r1', 1), 'm1');
  assert.equal(pendingJump('r1', 2), 'm1', 'another copy of the chat finds it too');
  jumpDone('m0');
  assert.equal(pendingJump('r1', 3), 'm1');
  jumpDone('m1');
  assert.equal(pendingJump('r1', 4), null);
});

test('it’s forgotten after a while, and a newer one replaces it', () => {
  askJump({ roomId: 'r1', messageId: 'm1' }, 0);
  askJump({ roomId: 'r2', messageId: 'm2' }, 0);
  assert.equal(pendingJump('r1', 1), null);
  assert.equal(pendingJump('r2', 60_000), null);
  assert.equal(pendingJump('r2', 1), null);
});
