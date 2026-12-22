import { test } from 'node:test';
import assert from 'node:assert/strict';
import { askJump, jumpDone, landing, pendingJump } from '../src/lib/chatJump.js';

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

// A list 600 tall, and a message 80 tall `top` down it.
const list = { top: 100, height: 600 };
const row = (top, height = 80) => ({ top: 100 + top, height });
const look = (step, top, shows = false) => step({ row: top === null ? null : row(top), list, shows });

test('a jump has landed once its message is in view and has stopped', () => {
  const step = landing();
  assert.equal(look(step, 260), 'wait', 'the first look can’t tell');
  assert.equal(look(step, 260), 'there');
});

test('a smooth scroll is left to finish', () => {
  const step = landing();
  assert.deepEqual([-900, -500, 100, 260, 260].map((top) => look(step, top)), ['wait', 'wait', 'wait', 'wait', 'there']);
});

test('settled in the wrong place, it’s scrolled again (N10)', () => {
  const step = landing();
  assert.deepEqual([610, 610, 260, 260].map((top) => look(step, top)), ['wait', 'again', 'wait', 'there']);
  const cut = landing();
  assert.deepEqual([560, 560].map((top) => look(cut, top)), ['wait', 'again'], 'half cut off isn’t there');
});

test('a row that isn’t drawn yet is asked for again', () => {
  const step = landing();
  assert.deepEqual([null, null, 260, 260].map((top) => look(step, top)), ['again', 'again', 'wait', 'there']);
});

test('one that never gets there is lost, not left somewhere else', () => {
  const never = landing();
  const looks = Array.from({ length: 20 }, () => look(never, 900));
  assert.deepEqual([looks[0], looks[1], looks.at(-1)], ['wait', 'again', 'lost']);
  const gone = landing();
  assert.equal(Array.from({ length: 20 }, () => look(gone, null)).at(-1), 'lost');
});

test('partly in view after every try, it’s left there', () => {
  const step = landing();
  assert.equal(Array.from({ length: 20 }, () => look(step, 560)).at(-1), 'there');
});

test('if the measuring is no help, the list’s word is taken', () => {
  const step = landing();
  assert.deepEqual([1, 2, 3, 4].map(() => look(step, null, true)), ['again', 'again', 'again', 'there']);
});

test('a message taller than the list is there when it fills it', () => {
  const step = landing();
  const tall = { row: row(-200, 1000), list, shows: true };
  assert.deepEqual([step(tall), step(tall)], ['wait', 'there']);
});

test('just after a fold: the list’s word isn’t taken, and one that’s busy gets longer', () => {
  const step = landing({ folded: true });
  // From the Duo's log: it moved 1.4 s after it was asked.
  for (let i = 0; i < 30; i += 1) assert.notEqual(step({ row: row(2000, 45), list, shows: true }), 'there');
  assert.equal(look(step, 300), 'wait');
  assert.equal(look(step, 300), 'there');
  const never = landing({ folded: true });
  let looks = 1;
  while (look(never, 900, true) !== 'lost') looks += 1;
  assert.equal(looks, 80);
});
