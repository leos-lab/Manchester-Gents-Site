// The cases for chatBelow.js, run on the app's copy (../chatBelow.test.mjs)
// and on the website's (test/chatBelow.test.mjs at the repo's root).
import assert from 'node:assert/strict';

export function chatBelowCases({ START, countText, latestLabel, seenNow, unseen }, test) {
  const at = (n) => new Date(Date.UTC(2026, 11, 22, 10, n)).toISOString();
  const theirs = (n, more) => ({ id: `m${n}`, createdAt: at(n), sender: { id: 'b' }, kind: 'TEXT', ...more });
  const mine = (n, more) => theirs(n, { sender: { id: 'me' }, ...more });
  const win = (messages, waiting = []) => ({ messages, waiting });
  const all = () => true;
  const none = () => false;

  test('a chat opens with nothing new; what arrives below is counted until it’s been on screen', () => {
    assert.equal(unseen(win([theirs(1)]), null, 'me'), 0, 'not open yet');
    let w = win([theirs(1), theirs(2)]);
    let seen = seenNow(w, START, all);
    assert.deepEqual(seen, { createdAt: at(2), id: 'm2' });
    w = win([...w.messages, theirs(3), theirs(4), theirs(5)]);
    seen = seenNow(w, seen, (m) => m.id < 'm3');
    assert.equal(unseen(w, seen, 'me'), 3);
    seen = seenNow(w, seen, (m) => m.id < 'm5');
    assert.equal(unseen(w, seen, 'me'), 1, 'two scrolled to');
    seen = seenNow(w, seen, none);
    assert.equal(unseen(w, seen, 'me'), 1, 'scrolled back up: they stay seen');
    assert.equal(unseen(w, seenNow(w, seen, all), 'me'), 0);
  });

  test('the first message in a chat with none is new until it’s shown', () => {
    const seen = seenNow(win([]), START, all);
    assert.equal(unseen(win([theirs(1)]), seen, 'me'), 1);
  });

  test('further back in the chat, what waits to be loaded counts too', () => {
    const seen = { createdAt: at(9), id: 'm9' };
    const w = win([theirs(1), theirs(2)], [theirs(10), theirs(11)]);
    assert.deepEqual(seenNow(w, seen, all), seen, 'older ones on screen change nothing');
    assert.equal(unseen(w, seen, 'me'), 2);
  });

  test('one that waits and has been loaded meanwhile counts once', () => {
    const w = win([theirs(1), theirs(2)], [theirs(2), theirs(3)]);
    assert.equal(unseen(w, { createdAt: at(1), id: 'm1' }, 'me'), 2);
  });

  test('your own, the chat’s own lines and deleted ones aren’t new', () => {
    const w = win([mine(2), theirs(3, { kind: 'SYSTEM', sender: null }), theirs(4, { deleted: true }), theirs(5, { sender: null })]);
    assert.equal(unseen(w, { createdAt: at(1), id: 'm1' }, 'me'), 1);
  });

  test('one still being sent has this device’s time, so it never hides one of theirs', () => {
    const w = win([theirs(1), mine(50, { status: 'pending' })]);
    const seen = seenNow(w, START, all);
    assert.equal(seen.id, 'm1');
    assert.equal(unseen(win([theirs(1), theirs(2), mine(50, { status: 'pending' })]), seen, 'me'), 1);
  });

  test('two at the same moment are told apart', () => {
    const w = win([theirs(1), theirs(2, { createdAt: at(1) })]);
    assert.equal(unseen(w, { createdAt: at(1), id: 'm1' }, 'me'), 1);
  });

  test('the button says how many', () => {
    assert.deepEqual([countText(1), countText(99), countText(100)], ['1', '99', '99+']);
    assert.equal(latestLabel(0), 'Go to the latest messages');
    assert.equal(latestLabel(3), 'Go to the latest messages, 3 new');
  });
}
