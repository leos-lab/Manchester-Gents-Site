import { test } from 'node:test';
import assert from 'node:assert/strict';
import { START, seenNow } from '../src/lib/chatBelow.js';
import { lookBelow } from '../src/lib/chatLook.js';
import { addNewer, EMPTY_WINDOW, openAround, openLatest, receive } from '../src/lib/chatWindow.js';

// How the list gets there, burst and all: chatFollow.test.mjs.
const msg = (n) => ({ id: `m${String(n).padStart(3, '0')}`, createdAt: new Date(Date.UTC(2026, 11, 22, 10, n)).toISOString(), sender: { id: 'b' }, kind: 'TEXT' });
const range = (from, to) => Array.from({ length: to - from + 1 }, (_, i) => msg(from + i));
const ids = (...n) => new Set(n.map((i) => msg(i).id));

// A chat on screen: `look(change)` is a look with what has changed since.
function chat(w) {
  const at = { w, seen: seenNow(w, START, () => true), below: 0, shown: 0, myId: 'me', following: true, coming: false, sticks: true, offset: 0, viewable: new Set() };
  const look = (change) => {
    Object.assign(at, change);
    const { read, ...now } = lookBelow(at);
    Object.assign(at, now);
    return { below: now.below, shown: now.shown, read };
  };
  return { at, look };
}
const is = (count, read = false) => ({ below: count, shown: count, read });
const opened = () => openLatest(EMPTY_WINDOW, { messages: range(51, 100), hasOlder: true });

// Jumped back, three arrived, then scrolled down to the end of what's loaded.
function backWithThreeNew() {
  const { at, look } = chat(opened());
  look({ w: openAround(at.w, { messages: range(1, 50), hasOlder: false, hasNewer: true }), following: false, sticks: false, offset: 900 });
  for (const n of [101, 102, 103]) look({ w: receive(at.w, msg(n)) });
  assert.deepEqual(look({ offset: 0, viewable: ids(48, 49, 50) }), is(3));
  const last = addNewer(at.w, { messages: range(51, 103), hasNewer: false }, at.w.newest, at.w.breaks);
  assert.equal(last.hasNewer, false);
  return { at, look, last };
}

test('the last page goes in below: the new ones aren’t read by where the list was before', () => {
  const { look, last } = backWithThreeNew();
  assert.deepEqual(look({ w: last, coming: true }), is(3));
  // Events from before the list moved.
  assert.deepEqual(look({ offset: 0 }), is(3));
  assert.deepEqual(look({ viewable: ids(101, 102, 103) }), is(3));
  // It has moved, and follows again.
  assert.deepEqual(look({ offset: 3000, viewable: ids(49, 50, 51), coming: false }), is(3));
  assert.deepEqual(look({ following: true }), is(3));
  // Scrolled to: read once.
  assert.deepEqual(look({ offset: 200, viewable: ids(99, 100, 101) }), is(2));
  assert.deepEqual(look({ offset: 0, viewable: ids(101, 102, 103) }), is(0, true));
  assert.deepEqual(look(), is(0));
});

test('really at the end and nothing touched: it’s read once the list has settled', () => {
  const { look, last } = backWithThreeNew();
  assert.deepEqual(look({ w: last, coming: true }), is(3));
  assert.deepEqual(look({ coming: false }), is(3));
  assert.deepEqual(look({ following: true, offset: 0 }), is(0, true));
});

test('a page of new ones goes in further back: not seen by where the list was before', () => {
  const { at, look } = backWithThreeNew();
  const page = addNewer(at.w, { messages: range(51, 101), hasNewer: true }, at.w.newest, at.w.breaks);
  assert.deepEqual(look({ w: page, coming: true, viewable: ids(100, 101) }), is(3));
  assert.deepEqual(look({ coming: false, viewable: ids(49, 50, 51) }), is(3));
});

test('at the foot: not seen because it should scroll in, only once it has; the button says nothing meanwhile', () => {
  const { at, look } = chat(opened());
  for (const offset of [0, 47, 70, 300]) assert.deepEqual(look({ coming: true, offset, w: receive(at.w, msg(101)) }), { below: 1, shown: 0, read: false });
  assert.deepEqual(look({ coming: false, offset: 0 }), is(0, true));
});

test('it stopped short: the message is counted, and read when it’s scrolled to', () => {
  const { at, look } = chat(opened());
  look({ coming: true, offset: 70, w: receive(at.w, msg(101)) });
  assert.deepEqual(look({ coming: false }), is(1));
  assert.deepEqual(look({ offset: 0 }), is(0, true));
});

test('further up, it’s counted at once', () => {
  const { at, look } = chat(opened());
  assert.deepEqual(look({ sticks: false, offset: 500, coming: true, w: receive(at.w, msg(101)) }), is(1));
  // On the way down by the button: the count stays until they've been seen.
  assert.deepEqual(look({ sticks: true }), is(1));
  assert.deepEqual(look({ coming: false, offset: 0 }), is(0, true));
});
