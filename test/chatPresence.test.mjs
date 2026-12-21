// The website chat's presence rules: when a chat is marked read, and when a
// chat that isn't being looked at leaves its room on the chat server (so
// the member's phone and browser get pushes). No server needed.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ChatClient } from '../lib/chatClient.js';
import { AWAY_AFTER_MS, awayTimer, canMarkRead } from '../lib/chatPresence.js';

class FakeSocket {
  static last = null;
  constructor() {
    this.sent = [];
    FakeSocket.last = this;
  }
  send(text) {
    this.sent.push(JSON.parse(text));
  }
  close() {}
}

async function readyClient() {
  const client = new ChatClient({ url: 'fake://chat', getToken: async () => 'token', WebSocketImpl: FakeSocket, setTimer: () => 0, clearTimer: () => {} });
  client.connect();
  const socket = FakeSocket.last;
  await socket.onopen();
  client.handle(JSON.stringify({ type: 'ready', ref: 'auth', user: { id: 'alex', name: 'Alex', readReceipts: true } }));
  const reply = (payload) => client.handle(JSON.stringify(payload));
  const sent = (type) => socket.sent.filter((m) => m.type === type);
  return { client, socket, reply, sent };
}

test('reads: only while the tab is visible and focused and the chat is connected', () => {
  assert.equal(canMarkRead({ visible: true, focused: true, status: 'ready' }), true);
  assert.equal(canMarkRead({ visible: false, focused: true, status: 'ready' }), false);
  assert.equal(canMarkRead({ visible: true, focused: false, status: 'ready' }), false);
  assert.equal(canMarkRead({ visible: true, focused: true, status: 'offline' }), false, 'never queued to go out after the tab is hidden');
  assert.equal(canMarkRead({ visible: true, focused: true, status: 'connecting' }), false);
});

test('a read is never queued while the chat is not connected', async () => {
  const { client, socket } = await readyClient();
  client.status = 'offline';
  assert.equal(client.queue.length, 0);
  client.markRead('r1');
  assert.equal(client.queue.length, 0, 'not queued');
  client.status = 'ready';
  client.markRead('r1');
  assert.deepEqual(
    socket.sent.filter((m) => m.type === 'read').map((m) => m.roomId),
    ['r1']
  );
});

test('a hidden chat leaves its room, is not re-joined on reconnect, and re-joins when shown', async () => {
  const { client, reply, sent } = await readyClient();
  const joining = client.join({ roomId: 'r1' });
  reply({ type: 'joined', roomId: 'r1', messages: [], ref: sent('join').at(-1).ref });
  await joining;
  const rejoined = [];
  client.on('rejoined', (r) => rejoined.push(r.roomId));

  client.hide('r1');
  client.hide('r1');
  assert.equal(sent('leave').length, 1, 'once');
  client.rejoinOpen();
  assert.equal(sent('join').length, 1, 'a hidden chat is not re-joined on reconnect');

  client.show('r1');
  assert.equal(sent('join').length, 2);
  reply({ type: 'joined', roomId: 'r1', messages: [], ref: sent('join').at(-1).ref });
  await new Promise((r) => setImmediate(r));
  assert.deepEqual(rejoined, ['r1'], 'the chat merges what it missed');
  client.show('r1');
  assert.equal(sent('join').length, 2, 'showing a chat in sight does nothing');

  client.hide('r1');
  client.leave('r1');
  assert.equal(sent('leave').length, 2, 'closing a hidden chat sends no second leave');
  client.show('r1');
  assert.equal(sent('join').length, 2, 'a closed chat is not re-joined');
});

test('away timer: hidden for the grace period leaves; back sooner, nothing happens; back later, re-joins', () => {
  assert.equal(AWAY_AFTER_MS, 30_000);
  const timers = new Map();
  let next = 1;
  const events = [];
  const away = awayTimer({
    onAway: () => events.push('away'),
    onBack: () => events.push('back'),
    setTimer: (fn, ms) => (timers.set(next, { fn, ms }), next++),
    clearTimer: (id) => timers.delete(id)
  });
  const fire = () => [...timers].forEach(([id, t]) => (timers.delete(id), t.fn()));

  away.hidden();
  assert.equal([...timers.values()][0].ms, AWAY_AFTER_MS);
  away.visible();
  assert.equal(timers.size, 0);
  assert.deepEqual(events, [], 'a quick look at another tab changes nothing');

  away.hidden();
  away.hidden();
  assert.equal(timers.size, 1, 'one timer');
  fire();
  assert.deepEqual(events, ['away']);
  away.hidden();
  assert.equal(timers.size, 0, 'already away');
  away.visible();
  assert.deepEqual(events, ['away', 'back']);

  away.hidden();
  away.cancel();
  assert.equal(timers.size, 0, 'the chat closed: nothing left waiting');
  assert.equal(away.isAway(), false);
});
