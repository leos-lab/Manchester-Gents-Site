import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { seenNow, START, unseen } from '../src/lib/chatBelow.js';
import { lookBelow } from '../src/lib/chatLook.js';
import { clearPlace, dropPlace, gapFor, holdPlace, placeNow, placing, takePlace, whereTo, windowAt } from '../src/lib/chatPlace.js';
import { EMPTY_WINDOW, openAround, openLatest, receive } from '../src/lib/chatWindow.js';

const msg = (n, extra) => ({ id: `m${String(n).padStart(4, '0')}`, createdAt: new Date(Date.UTC(2026, 11, 22, 10, 0, n)).toISOString(), sender: { id: 'b' }, kind: 'TEXT', ...extra });
const range = (from, to) => Array.from({ length: to - from + 1 }, (_, i) => msg(from + i));
const id = (n) => msg(n).id;
const w0 = openLatest(EMPTY_WINDOW, { messages: range(1, 50), hasOlder: true });
const all = seenNow(w0, START, () => true);
const at = (extra) => ({ w: w0, seen: all, myId: 'me', finding: null, toNewest: false, sticks: false, offset: 900, viewable: new Set([id(20), id(21), id(22)]), noted: { id: id(22), gap: -12 }, ...extra });

beforeEach(clearPlace);

const byFold = { byFold: true };

test('the place goes to the next copy of that chat, once', () => {
  const place = placeNow(at());
  holdPlace('r1', place);
  assert.equal(takePlace('r2', byFold), null);
  assert.equal(takePlace('r1', byFold), place);
  assert.equal(takePlace('r1', byFold), null);
});

test('the same chat opened another way (a notification, a profile): at its newest, and the place is gone', () => {
  holdPlace('r1', placeNow(at()));
  assert.equal(takePlace('r1', { byFold: false }), null);
  assert.equal(takePlace('r1', byFold), null);
  // Another chat opened that way leaves it alone.
  const place = placeNow(at());
  holdPlace('r1', place);
  takePlace('r2', { byFold: false });
  assert.equal(takePlace('r1', byFold), place);
});

test('a message picked in the search across the fold comes before the place, and before a jump that was on its way', () => {
  const place = placeNow(at());
  assert.deepEqual(whereTo(place, 'picked'), { jump: 'picked' });
  assert.deepEqual(whereTo(place, null), { id: id(22) });
  const jumping = placeNow(at({ finding: { id: id(3) } }));
  assert.deepEqual(whereTo(jumping, 'picked'), { jump: 'picked' });
  assert.deepEqual(whereTo(jumping, null), { jump: id(3) });
  assert.equal(whereTo({ w: w0, seen: all }, null), null);
});

test('folded and back before the new copy had opened: still kept', () => {
  const place = placeNow(at());
  holdPlace('r1', place);
  holdPlace('r1', null);
  assert.equal(takePlace('r1', byFold), place);
  holdPlace('r1', null);
  assert.equal(takePlace('r1', byFold), null);
});

test('left, opened from the list, or signed out: gone', () => {
  holdPlace('r1', placeNow(at()));
  dropPlace('r2');
  dropPlace('r1');
  assert.equal(takePlace('r1', byFold), null);
  holdPlace('r1', placeNow(at()));
  clearPlace();
  assert.equal(takePlace('r1', byFold), null);
});

test('further back: the newest message on screen, and how far it was from the foot', () => {
  const { id: message, gap, offset } = placeNow(at());
  assert.deepEqual([message, gap, offset], [id(22), -12, 900]);
  // Measured for another message (scrolled on since): that isn't used.
  assert.equal(placeNow(at({ noted: { id: id(30), gap: 5 } })).gap, 0);
  assert.equal(placeNow(at({ noted: null })).gap, 0);
  // One still being sent has another id by then.
  const w = receive(w0, msg(51, { id: 'pending:1', status: 'pending' }));
  assert.equal(placeNow(at({ w, viewable: new Set([id(50), 'pending:1']) })).id, id(50));
});

test('at the foot with nothing new, or on the way there: opened as usual', () => {
  assert.equal(placeNow(at({ sticks: true, offset: 0 })), null);
  assert.equal(placeNow(at({ toNewest: true })), null);
  assert.equal(placeNow(at({ seen: null })), null);
});

test('at the foot with messages it hasn’t shown yet: they’re kept as new', () => {
  const place = placeNow(at({ w: receive(w0, msg(51)), sticks: true, offset: 0 }));
  assert.equal(place.id, undefined);
  assert.equal(place.seen, all);
});

test('on the way to a message, that’s the place; on the way to a kept place, it’s still that one', () => {
  assert.equal(placeNow(at({ finding: { id: id(3) } })).jump, id(3));
  const place = placeNow(at());
  assert.equal(placeNow(at({ finding: { id: place.id, place }, offset: 0, viewable: new Set([id(50)]) })), place);
});

test('the new copy: 3 waited below and 2 came during the fold: 5 new, none read until they’re on screen', () => {
  let w = w0;
  for (const m of range(51, 53)) w = receive(w, m);
  const place = placeNow(at({ w }));
  const next = windowAt(place, { messages: range(6, 55), hasOlder: true });
  assert.equal(next.messages.length, 55);
  assert.equal(next.away, false);
  assert.equal(unseen(next, place.seen, 'me'), 5);
  const look = { w: next, seen: place.seen, below: 0, myId: 'me', following: true, coming: false, sticks: false };
  const back = lookBelow({ ...look, offset: place.offset, viewable: new Set([id(20), id(21), id(22)]) });
  assert.deepEqual([back.shown, back.read], [5, false]);
  assert.deepEqual(lookBelow({ ...look, ...back, offset: 0, viewable: new Set() }).read, true);
});

test('more than a page came: the place is kept, as an older part of the chat', () => {
  const place = placeNow(at());
  const next = windowAt(place, { messages: range(151, 200), hasOlder: true });
  assert.equal(next.hasNewer, true);
  assert.equal(next.newest.id, id(50));
  assert.ok(next.messages.some((m) => m.id === place.id));
  // At the foot there's no place to keep: the newest.
  assert.equal(windowAt({ w: w0, seen: all }, { messages: range(151, 200), hasOlder: true }).messages.at(-1).id, id(200));
});

test('an older part of the chat, after a jump, stays that', () => {
  const w = openAround(openLatest(EMPTY_WINDOW, { messages: range(151, 200), hasOlder: true }), { messages: range(20, 60), hasOlder: true, hasNewer: true });
  const place = placeNow(at({ w, seen: { createdAt: msg(200).createdAt, id: id(200) }, sticks: true, offset: 0, viewable: new Set([id(59), id(60)]), noted: null }));
  assert.equal(place.id, id(60));
  const next = windowAt(place, { messages: range(152, 201), hasOlder: true });
  assert.equal(next.hasNewer, true);
  assert.equal(next.messages.at(-1).id, id(60));
});

test('what’s being sent stays, once', () => {
  const w = receive(w0, msg(51, { id: 'pending:1', clientId: 'c1', status: 'pending', sender: { id: 'me' } }));
  const next = windowAt(placeNow(at({ w })), { messages: range(1, 50), hasOlder: true });
  assert.equal(next.messages.at(-1).clientId, 'c1');
  const sent = windowAt(placeNow(at({ w })), { messages: [...range(2, 50), msg(51, { clientId: 'c1' })], hasOlder: true });
  assert.deepEqual(sent.messages.filter((m) => m.clientId === 'c1').map((m) => m.id), [id(51)]);
});

test('put back: scrolled to until it’s where it was, in a list of another shape', () => {
  const list = { top: 100, height: 600 };
  const row = (gap, height = 50) => ({ top: 700 - gap - height, height });
  const step = placing(-12);
  assert.equal(step({ row: null, list }), 'again'); // not drawn yet
  assert.equal(step({ row: row(300), list }), 'wait');
  assert.equal(step({ row: row(300), list }), 'again');
  assert.equal(step({ row: row(-12), list }), 'wait');
  assert.equal(step({ row: row(-12), list }), 'there');
  // Hardly any of it showed, and it's shorter here: some of it still does.
  assert.equal(gapFor(-300, 200), -160);
  assert.equal(gapFor(-300, 20), 0);
  assert.equal(gapFor(24, 50), 24);
});

test('put back: a list that doesn’t answer yet (the iPhone is still unfolding) isn’t where it should be, however often it’s asked', () => {
  // From the Duo's log: asked nine times in 0.8 s, and it moved 1.4 s in.
  const list = { top: 134, height: 440 };
  const step = placing(-24);
  const foot = { newest: { top: 510, height: 45 }, oldest: null };
  const stuck = { row: { top: -1602, height: 45 }, list, ...foot };
  assert.equal(step(stuck), 'wait');
  for (let i = 0; i < 20; i += 1) assert.equal(step(stuck), 'again');
  const there = { row: { top: 574 - gapFor(-24, 45) - 45, height: 45 }, list, newest: null, oldest: null };
  assert.equal(step(there), 'wait');
  assert.equal(step(there), 'there');
});

test('put back: as near as it gets, at either end of the list', () => {
  const list = { top: 0, height: 600 };
  const settle = (look) => {
    const step = placing(0);
    step(look);
    return step(look);
  };
  // The whole chat fits, or it's at the first message: it can't come lower.
  assert.equal(settle({ row: { top: 100, height: 50 }, list, newest: null, oldest: { top: 20, height: 50 } }), 'there');
  assert.equal(settle({ row: { top: 100, height: 50 }, list, newest: null, oldest: { top: -20, height: 50 } }), 'again');
  // At the newest: it can't come higher.
  assert.equal(settle({ row: { top: 590, height: 50 }, list, newest: { top: 540, height: 50 }, oldest: null }), 'there');
  assert.equal(settle({ row: { top: 590, height: 50 }, list, newest: { top: 700, height: 50 }, oldest: null }), 'again');
});

test('put back: it gives up in the end, and says so', () => {
  const list = { top: 0, height: 600 };
  for (const look of [() => ({ row: { top: 100, height: 50 }, list }), () => ({ row: null, list }), (n) => ({ row: { top: n * 10, height: 50 }, list })]) {
    const step = placing(0);
    let looks = 1;
    let now = step(look(looks));
    while (now === 'wait' || now === 'again') {
      assert.ok(looks < 100);
      looks += 1;
      now = step(look(looks));
    }
    assert.equal(now, 'lost');
  }
});

test('folded again before the member has moved it: the same place, whatever the list says is on screen', () => {
  const place = placeNow(at({ held: { id: id(9), gap: -20 }, offset: 0, sticks: true, viewable: new Set([id(50)]) }));
  assert.deepEqual([place.id, place.gap, place.seen], [id(9), -20, all]);
});
