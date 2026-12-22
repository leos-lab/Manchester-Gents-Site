import { test } from 'node:test';
import assert from 'node:assert/strict';
import { START, seenNow } from '../src/lib/chatBelow.js';
import { lookBelow } from '../src/lib/chatLook.js';
import { addNewer, EMPTY_WINDOW, openAround, openLatest, receive } from '../src/lib/chatWindow.js';

const msg = (n) => ({ id: `m${String(n).padStart(3, '0')}`, createdAt: new Date(Date.UTC(2026, 11, 22, 10, n)).toISOString(), sender: { id: 'b' }, kind: 'TEXT' });
const range = (from, to) => Array.from({ length: to - from + 1 }, (_, i) => msg(from + i));
const ids = (...n) => new Set(n.map((i) => msg(i).id));

// A chat on screen: `look(change)` is a look with what has changed since.
function chat(w) {
  const at = { w, seen: seenNow(w, START, () => true), below: 0, myId: 'me', following: true, offset: 0, viewable: new Set() };
  const look = (change) => {
    Object.assign(at, change);
    const { read, ...now } = lookBelow({ ...at, arrived: Boolean(change?.w) });
    Object.assign(at, now);
    return { below: now.below, read };
  };
  return { at, look };
}
const opened = () => openLatest(EMPTY_WINDOW, { messages: range(51, 100), hasOlder: true });

// Jumped back, three arrived, then scrolled down to the end of what's loaded.
function backWithThreeNew() {
  const { at, look } = chat(opened());
  look({ w: openAround(at.w, { messages: range(1, 50), hasOlder: false, hasNewer: true }), following: false, offset: 900 });
  for (const n of [101, 102, 103]) look({ w: receive(at.w, msg(n)) });
  assert.deepEqual(look({ offset: 0, viewable: ids(48, 49, 50) }), { below: 3, read: false });
  const last = addNewer(at.w, { messages: range(51, 103), hasNewer: false }, at.w.newest, at.w.breaks);
  assert.equal(last.hasNewer, false);
  return { at, look, last };
}

test('the last page goes in below: the new ones aren’t read by where the list was before', () => {
  const { look, last } = backWithThreeNew();
  assert.deepEqual(look({ w: last }), { below: 3, read: false });
  // Events from before the list moved.
  assert.deepEqual(look({ offset: 0 }), { below: 3, read: false });
  assert.deepEqual(look({ viewable: ids(101, 102, 103) }), { below: 3, read: false });
  // It has moved, and follows again.
  assert.deepEqual(look({ offset: 3000, viewable: ids(49, 50, 51) }), { below: 3, read: false });
  assert.deepEqual(look({ following: true }), { below: 3, read: false });
  // Scrolled to: read once.
  assert.deepEqual(look({ offset: 200, viewable: ids(99, 100, 101) }), { below: 2, read: false });
  assert.deepEqual(look({ offset: 0, viewable: ids(101, 102, 103) }), { below: 0, read: true });
  assert.deepEqual(look(), { below: 0, read: false });
});

test('really at the end and nothing touched: it’s read once the list has settled', () => {
  const { look, last } = backWithThreeNew();
  assert.deepEqual(look({ w: last }), { below: 3, read: false });
  assert.deepEqual(look({ following: true, offset: 0 }), { below: 0, read: true });
});

test('one that comes while it settles is read then too, if it’s on screen', () => {
  const { at, look } = chat(opened());
  assert.deepEqual(look({ following: false, w: receive(at.w, msg(101)) }), { below: 1, read: false });
  assert.deepEqual(look({ following: true }), { below: 0, read: true });
});

test('at the newest end a new message is read at once, or as it scrolls in; further up it’s counted', () => {
  const { at, look } = chat(opened());
  assert.deepEqual(look({ w: receive(at.w, msg(101)) }), { below: 0, read: true });
  assert.deepEqual(look({ offset: 70, w: receive(at.w, msg(102)) }), { below: 0, read: true });
  assert.deepEqual(look({ offset: 500, w: receive(at.w, msg(103)) }), { below: 1, read: false });
  assert.deepEqual(look({ offset: 70 }), { below: 1, read: false }, 'near the end, but not on screen');
  assert.deepEqual(look({ offset: 0 }), { below: 0, read: true });
});
