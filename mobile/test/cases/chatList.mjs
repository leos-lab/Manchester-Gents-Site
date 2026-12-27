// The chat list's own cases, run by the app (mobile/test/chatList.test.mjs)
// and the website (test/chatList.test.mjs).
import assert from 'node:assert/strict';

function refresher(listRefresher) {
  let at = 0;
  let timers = [];
  const loads = []; // each one's { finish }
  const list = listRefresher({
    load: () => new Promise((resolve, reject) => loads.push({ finish: resolve, fail: reject })),
    now: () => at,
    setTimer: (fn, ms) => {
      const timer = { fn, due: at + ms };
      timers.push(timer);
      return timer;
    },
    clearTimer: (timer) => (timers = timers.filter((t) => t !== timer))
  });
  const settle = () => new Promise((r) => setImmediate(r));
  return {
    ...list,
    loads,
    settle,
    async pass(ms) {
      at += ms;
      const due = timers.filter((t) => t.due <= at);
      timers = timers.filter((t) => t.due > at);
      due.forEach((t) => t.fn());
      await settle();
    }
  };
}

export function chatListCases({ listRefresher, withRead, lastSaidBy, nightsKey }, test) {
  test('chat list: a burst of messages is one load', async () => {
    const list = refresher(listRefresher);
    for (let i = 0; i < 10; i += 1) list.refresh();
    assert.equal(list.loads.length, 0);
    await list.pass(250);
    assert.equal(list.loads.length, 1);
  });

  test('chat list: asked again during a load, it loads once more after it, not at once', async () => {
    const list = refresher(listRefresher);
    list.refresh({ now: true });
    assert.equal(list.loads.length, 1);
    let done = false;
    list.refresh().then(() => (done = true));
    list.refresh();
    await list.pass(400);
    assert.equal(list.loads.length, 1, 'never two at once');
    list.loads[0].finish();
    await list.settle();
    assert.equal(done, false, 'the one on its way may have missed it');
    await list.pass(599);
    assert.equal(list.loads.length, 1, 'a second between loads');
    await list.pass(1);
    assert.equal(list.loads.length, 2);
    list.loads[1].finish();
    await list.settle();
    assert.equal(done, true);
    await list.pass(5000);
    assert.equal(list.loads.length, 2);
  });

  test('chat list: "now" doesn’t wait for the one planned, and a failed load ends too', async () => {
    const list = refresher(listRefresher);
    list.refresh();
    const pulled = list.refresh({ now: true });
    assert.equal(list.loads.length, 1);
    list.loads[0].fail(new Error('offline'));
    await pulled;
    await list.pass(5000);
    assert.equal(list.loads.length, 1, 'the planned one went with it');
  });

  test('chat list: cancelled, nothing loads and nobody is left waiting', async () => {
    const list = refresher(listRefresher);
    const asked = list.refresh();
    list.cancel();
    await asked;
    await list.pass(5000);
    assert.equal(list.loads.length, 0);
  });

  test('chat list: a chat just read loses its count at once', () => {
    const rooms = [{ id: 'a', unread: 3, unreadMentions: 1 }, { id: 'b', unread: 2, unreadMentions: 0 }];
    assert.deepEqual(withRead(rooms, 'a'), [{ id: 'a', unread: 0, unreadMentions: 0 }, rooms[1]]);
    assert.equal(withRead(rooms, 'c'), rooms, 'the same list when nothing changes');
  });

  test('chat list: a row says who sent its last message', () => {
    const room = (kind, id, extra) => ({ kind, lastKind: 'TEXT', lastSender: { id, name: 'Bertie Wooster' }, ...extra });
    assert.equal(lastSaidBy(room('GROUP', 'b'), 'me'), 'Bertie: ');
    assert.equal(lastSaidBy(room('COMMUNITY', 'me'), 'me'), 'You: ');
    assert.equal(lastSaidBy(room('DIRECT', 'me'), 'me'), 'You: ');
    assert.equal(lastSaidBy(room('DIRECT', 'b'), 'me'), '');
    assert.equal(lastSaidBy(room('GROUP', 'b', { lastKind: 'SYSTEM' }), 'me'), '');
    assert.equal(lastSaidBy(room('EVENT', 'b', { lastKind: 'ANNOUNCEMENT' }), 'me'), '');
    assert.equal(lastSaidBy({ kind: 'GROUP', lastKind: 'TEXT' }, 'me'), '', 'an older chat server');
  });

  test('chat list: covers are asked for again when a night is added or its own cover changes, and not otherwise', () => {
    const night = (eventId, coverImageUrl, more) => ({ id: `r-${eventId}`, kind: 'EVENT', eventId, coverImageUrl, ...more });
    const rooms = [night('b', 'https://x/b.webp'), { id: 'dm', kind: 'DIRECT', eventId: null }, night('a', null)];
    const key = nightsKey(rooms);
    assert.deepEqual(JSON.parse(key).map(([eventId]) => eventId), ['a', 'b']);
    assert.equal(nightsKey([night('a', null, { unread: 3 }), night('b', 'https://x/b.webp')]), key, 'a new message, or another order');
    assert.notEqual(nightsKey([night('b', null), night('a', null)]), key, 'its cover was taken down');
    assert.notEqual(nightsKey(rooms.slice(0, 1)), key);
    assert.equal(nightsKey([]), '[]');
  });
}
