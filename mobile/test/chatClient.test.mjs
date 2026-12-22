// End-to-end: the app's ChatClient talking to the real chat-server ChatHub
// (backed by Postgres) through an in-memory socket. Needs the local test
// database from chat-server's tests; skipped if it isn't running.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { ChatClient } from '../src/lib/chatClient.js';
import { addNewer, EMPTY_WINDOW, leave as leaveWindow, openAround, openLatest, receive, rejoin as rejoinWindow } from '../src/lib/chatWindow.js';
import { ChatHub } from '../../chat-server/src/hub.js';
import { createStore } from '../../chat-server/src/store.js';
import { signChatToken } from '../../chat-server/src/token.js';
import { createShimPool } from '../../chat-server/test/pgShim.js';

const PG = { host: process.env.PGHOST || '/home/claude/.pgtest', port: 5433, db: 'mg' };
const SECRET = 'test-secret';
let dbUp = true;
const sql = (q) => execFileSync('psql', ['-X', '-q', '-A', '-t', '-h', PG.host, '-p', String(PG.port), '-U', 'postgres', PG.db, '-c', q]).toString().trim();
try { sql('SELECT 1'); } catch { dbUp = false; }

function seed() {
  sql(`TRUNCATE "User", "Event", "GlobalSetting", "ChatRoom" CASCADE;
    INSERT INTO "GlobalSetting" ("key","value","updatedAt") VALUES ('sessionVersion','1',now());
    INSERT INTO "User" ("id","email","passwordHash","instagramHandle","firstName","shareFirstName","role","updatedAt") VALUES
      ('alex','a@x','x','alex','Alex',false,'MEMBER',now()), ('sam','b@x','x','sam','Sam',false,'MEMBER',now());
    INSERT INTO "Event" ("id","slug","title","startTime","updatedAt") VALUES ('ev1','jan','January Social','2027-01-20 19:00',now());
    INSERT INTO "EventSignup" ("id","userId","eventId") VALUES ('s1','alex','ev1'),('s2','sam','ev1');`);
}

// In-memory WebSocket connected to a ChatHub; `drop()` simulates losing signal.
function socketFactory(hub) {
  const sockets = [];
  class MemorySocket {
    constructor() {
      sockets.push(this);
      this.conn = { send: (m) => queueMicrotask(() => this.onmessage?.({ data: JSON.stringify(m) })), close() {} };
      hub.attach(this.conn);
      queueMicrotask(() => this.onopen?.());
    }
    send(text) { hub.handle(this.conn, text); }
    close() { hub.detach(this.conn); queueMicrotask(() => this.onclose?.()); }
    drop() { this.close(); }
  }
  return { MemorySocket, sockets };
}

const tick = (ms = 30) => new Promise((r) => setTimeout(r, ms));
async function until(fn, ms = 3000) {
  const end = Date.now() + ms;
  while (Date.now() < end) { if (await fn()) return; await tick(20); }
  throw new Error('condition not met in time');
}

test('app chat client: join, live messages, offline retry without duplicates', { skip: !dbUp && 'test database not running' }, async () => {
  seed();
  const hub = new ChatHub({ store: createStore(createShimPool(PG)), secret: SECRET, sendPush: async () => {}, log: { error() {} } });
  const { MemorySocket, sockets } = socketFactory(hub);
  const make = (userId) => new ChatClient({
    url: 'memory://chat',
    getToken: async () => signChatToken({ sub: userId, sv: '1' }, SECRET, 60),
    WebSocketImpl: MemorySocket
  });

  const alex = make('alex');
  const sam = make('sam');
  alex.connect(); sam.connect();
  await until(() => alex.status === 'ready' && sam.status === 'ready');
  assert.equal(alex.user.name, 'Alex');

  const joined = await alex.join({ eventId: 'ev1' });
  assert.equal(joined.title, 'January Social');
  await sam.join({ roomId: joined.roomId });

  const received = [];
  sam.on('message', (m) => received.push(m.message.body));
  const sent = [];
  alex.on('sent', (r) => sent.push(r.message.body));

  const optimistic = alex.send(joined.roomId, { body: 'Evening all' });
  assert.equal(optimistic.status, 'pending');
  await until(() => received.includes('Evening all'));
  assert.deepEqual(sent, ['Evening all']);

  // Alex loses signal, sends while offline, then reconnects automatically.
  sockets[0].drop();
  await until(() => alex.status === 'offline');
  alex.send(joined.roomId, { body: 'Sent from the tram' });
  await until(() => alex.status === 'ready', 5000);
  await until(() => received.includes('Sent from the tram'), 5000);

  // Rooms re-joined after reconnect: Alex still gets live messages.
  const alexGot = [];
  alex.on('message', (m) => alexGot.push(m.message.body));
  sam.send(joined.roomId, { body: 'Welcome back' });
  await until(() => alexGot.includes('Welcome back'));

  assert.equal(sql(`SELECT count(*) FROM "ChatMessage" WHERE "body" = 'Sent from the tram'`), '1', 'no duplicate after retry');

  // Server refusal surfaces as send_failed (message too long).
  const failures = [];
  alex.on('send_failed', (f) => failures.push(f.code));
  alex.send(joined.roomId, { body: 'x'.repeat(2001) });
  await until(() => failures.includes('too_long'));

  // Unread count and rooms list via request().
  const rooms = await sam.request('rooms');
  assert.equal(rooms.rooms[0].title, 'January Social');

  // Cancelling the RSVP removes Alex from the room live.
  const removed = [];
  alex.on('removed', (r) => removed.push(r.roomId));
  sql(`DELETE FROM "EventSignup" WHERE "id" = 's1'`);
  await hub.onMembershipChange({ eventId: 'ev1', userId: 'alex', op: 'DELETE' });
  await until(() => removed.includes(joined.roomId));
  assert.equal(alex.joined.has(joined.roomId), false);

  alex.close(); sam.close();
});

test('app chat client: bad token stops reconnecting', { skip: !dbUp && 'test database not running' }, async () => {
  seed();
  const hub = new ChatHub({ store: createStore(createShimPool(PG)), secret: SECRET, sendPush: async () => {}, log: { error() {} } });
  const { MemorySocket } = socketFactory(hub);
  const client = new ChatClient({ url: 'memory://chat', getToken: async () => 'not-a-token', WebSocketImpl: MemorySocket });
  let unauthorized = false;
  client.on('unauthorized', () => { unauthorized = true; });
  client.connect();
  await until(() => unauthorized);
  assert.equal(client.status, 'unauthorized');
});

test('app chat client: DMs open by member and stay private', { skip: !dbUp && 'test database not running' }, async () => {
  seed();
  const hub = new ChatHub({ store: createStore(createShimPool(PG)), secret: SECRET, sendPush: async () => {}, log: { error() {} } });
  const { MemorySocket } = socketFactory(hub);
  const make = (userId) => new ChatClient({
    url: 'memory://chat',
    getToken: async () => signChatToken({ sub: userId, sv: '1' }, SECRET, 60),
    WebSocketImpl: MemorySocket
  });
  const alex = make('alex');
  const sam = make('sam');
  alex.connect(); sam.connect();
  await until(() => alex.status === 'ready' && sam.status === 'ready');

  const dm = await alex.join({ userId: 'sam' });
  assert.equal(dm.kind, 'DIRECT');
  assert.equal(dm.otherUserId, 'sam');
  const samDm = await sam.join({ userId: 'alex' });
  assert.equal(samDm.roomId, dm.roomId, 'same room from both sides');

  const got = [];
  sam.on('message', (m) => got.push(m.message.body));
  alex.send(dm.roomId, { body: 'Pint before the social?' });
  await until(() => got.includes('Pint before the social?'));

  const samRooms = await sam.request('rooms');
  const listed = samRooms.rooms.find((r) => r.kind === 'DIRECT');
  assert.equal(listed.title, 'Alex');
  alex.close(); sam.close();
});

// No database needed: a fake socket that answers join/send itself.
function fakeServer({ refuse = false } = {}) {
  const sent = [];
  class FakeSocket {
    constructor() {
      setTimeout(() => this.onopen?.(), 0);
    }
    send(data) {
      const msg = JSON.parse(data);
      sent.push(msg);
      const reply = (r) => setTimeout(() => this.onmessage?.({ data: JSON.stringify(r) }), 0);
      if (msg.type === 'auth') reply({ type: 'ready', ref: 'auth', user: { id: 'u1', name: 'Alfie' } });
      else if (msg.type === 'join') reply({ type: 'joined', ref: msg.ref, roomId: msg.roomId, messages: [] });
      else if (msg.type === 'send' || msg.type === 'announce') {
        if (refuse) reply({ type: 'error', ref: msg.ref, code: 'rate_limited', message: 'Slow down.' });
        else reply({ type: 'sent', ref: msg.ref, clientId: msg.clientId, message: { id: 'x', roomId: msg.roomId, clientId: msg.clientId } });
      }
    }
    close() {
      this.onclose?.();
    }
  }
  return { sent, FakeSocket };
}

test('chat client: a room open twice keeps live updates until both close', async () => {
  const { sent, FakeSocket } = fakeServer();
  const client = new ChatClient({ url: 'fake://', getToken: async () => 't', WebSocketImpl: FakeSocket });
  client.connect();
  await until(() => client.status === 'ready');
  await client.join({ roomId: 'r1' });
  await client.join({ roomId: 'r1' });
  client.leave('r1');
  assert.equal(client.joined.has('r1'), true);
  assert.equal(sent.filter((m) => m.type === 'leave').length, 0);
  client.leave('r1');
  assert.equal(client.joined.has('r1'), false);
  assert.equal(sent.filter((m) => m.type === 'leave').length, 1);
  client.close();
});

test('chat client: retry resends a refused photo with its photo', async () => {
  const { sent, FakeSocket } = fakeServer({ refuse: true });
  const client = new ChatClient({ url: 'fake://', getToken: async () => 't', WebSocketImpl: FakeSocket });
  client.connect();
  await until(() => client.status === 'ready');
  const failures = [];
  client.on('send_failed', (f) => failures.push(f));
  const optimistic = client.send('r1', { body: 'Look', imageUrl: 'pinstripe:9' });
  await until(() => failures.length === 1);
  client.retry(optimistic.clientId);
  await until(() => failures.length === 2);
  const sends = sent.filter((m) => m.type === 'send');
  assert.equal(sends.length, 2);
  assert.equal(sends[1].imageUrl, 'pinstripe:9');
  assert.equal(sends[1].clientId, optimistic.clientId);
  client.close();
});

test('chat client: suspend drops the socket and keeps unsent messages', async () => {
  const { FakeSocket } = fakeServer();
  const client = new ChatClient({ url: 'fake://', getToken: async () => 't', WebSocketImpl: FakeSocket });
  client.connect();
  await until(() => client.status === 'ready');
  client.suspend();
  assert.equal(client.status, 'offline');
  assert.equal(client.socket, null);
  client.send('r1', { body: 'Sent while away' });
  assert.equal(client.outbox.size, 1);
  client.reconnectNow();
  await until(() => client.status === 'ready');
  await until(() => client.outbox.size === 0);
  client.close();
});

test('chat client: a chat out of sight leaves the room on the server and re-joins when back in sight', async () => {
  const { sent, FakeSocket } = fakeServer();
  const client = new ChatClient({ url: 'fake://', getToken: async () => 't', WebSocketImpl: FakeSocket });
  client.connect();
  await until(() => client.status === 'ready');
  const rejoined = [];
  client.on('rejoined', (reply) => rejoined.push(reply.roomId));
  await client.join({ roomId: 'r1' });
  const joins = () => sent.filter((m) => m.type === 'join').length;
  const leaves = () => sent.filter((m) => m.type === 'leave').length;

  client.hide('r1');
  assert.equal(leaves(), 1, 'nobody is looking: the server stops counting him as in the chat');
  assert.equal(client.joined.has('r1'), true, 'still open: it comes back when shown');
  client.show('r1');
  assert.equal(joins(), 2);
  await until(() => rejoined.length === 1);
  assert.deepEqual(rejoined, ['r1'], 'the screen merges what it missed');

  // Hidden while the connection drops: not re-joined on reconnect.
  client.hide('r1');
  client.suspend();
  client.reconnectNow();
  await until(() => client.status === 'ready');
  await new Promise((r) => setTimeout(r, 10));
  assert.equal(joins(), 2, 'a hidden chat is not re-joined');
  client.show('r1');
  assert.equal(joins(), 3);

  // Closing a hidden screen doesn't send a second leave.
  client.hide('r1');
  assert.equal(leaves(), 3);
  client.leave('r1', { hidden: true });
  assert.equal(leaves(), 3);
  assert.equal(client.joined.has('r1'), false);
  client.close();
});

test('chat client: a chat open twice stays live while either screen is in sight', async () => {
  const { sent, FakeSocket } = fakeServer();
  const client = new ChatClient({ url: 'fake://', getToken: async () => 't', WebSocketImpl: FakeSocket });
  client.connect();
  await until(() => client.status === 'ready');
  await client.join({ roomId: 'r1' }); // in its tab
  await client.join({ roomId: 'r1' }); // pushed from a notification
  const leaves = () => sent.filter((m) => m.type === 'leave').length;
  client.hide('r1'); // the tab's copy goes out of sight
  assert.equal(leaves(), 0, 'the pushed copy is still on screen');
  client.leave('r1'); // the pushed copy closes
  assert.equal(leaves(), 1, 'only the hidden copy is left');
  client.show('r1');
  assert.equal(sent.filter((m) => m.type === 'join').length, 3);
  client.close();
});

const connected = async (FakeSocket) => {
  const client = new ChatClient({ url: 'fake://', getToken: async () => 't', WebSocketImpl: FakeSocket });
  client.connect();
  await until(() => client.status === 'ready');
  return client;
};
// What the server makes of it: whether this connection is in the room.
const inRoom = (sent, roomId) => sent.filter((m) => m.roomId === roomId && ['join', 'leave'].includes(m.type)).at(-1)?.type === 'join';

test('chat client: a chat opening beside the list stays live as its pushed copy closes (unfolding)', async () => {
  const { sent, FakeSocket } = fakeServer();
  const client = await connected(FakeSocket);
  await client.join({ roomId: 'r1' }); // pushed
  const pane = client.join({ roomId: 'r1' }); // in the pane, not answered yet
  client.leave('r1'); // the pushed one closes
  await pane;
  assert.equal(client.isLive('r1'), true);
  assert.equal(inRoom(sent, 'r1'), true, 'no leave after the join');
  client.leave('r1');
  assert.equal(inRoom(sent, 'r1'), false);

  // The pane closes too before its join is answered (it leaves on the reply).
  await client.join({ roomId: 'r1' });
  const late = client.join({ roomId: 'r1' });
  client.leave('r1');
  await late;
  client.leave('r1');
  assert.equal(inRoom(sent, 'r1'), false);
  client.close();
});

test('chat client: a leave held back for a join to another room still goes', async () => {
  const { sent, FakeSocket } = fakeServer();
  const client = await connected(FakeSocket);
  await client.join({ roomId: 'r1' });
  const other = client.join({ eventId: 'e1' }); // could be r1, until it's answered
  client.leave('r1');
  assert.equal(inRoom(sent, 'r1'), true);
  await other;
  assert.equal(inRoom(sent, 'r1'), false);
  client.close();
});

test('chat client: chat info asks for the details without keeping the chat open', async () => {
  const { sent, FakeSocket } = fakeServer();
  const client = await connected(FakeSocket);
  await client.join({ roomId: 'r1' });
  client.hide('r1');
  for (let i = 0; i < 3; i += 1) await client.peek({ roomId: 'r1' });
  assert.equal(client.isLive('r1'), false);
  assert.equal(inRoom(sent, 'r1'), false, 'the chat under it is out of sight, so its pushes come');
  client.show('r1');
  assert.equal(inRoom(sent, 'r1'), true);
  // Over a chat that's in sight, it stays in.
  await client.peek({ roomId: 'r1' });
  assert.equal(inRoom(sent, 'r1'), true);
  client.close();
});

test('chat client: back in sight after a jump, with another screen holding the chat, it catches up', async () => {
  const { FakeSocket } = fakeServer();
  const client = await connected(FakeSocket);
  const at = (n) => ({ id: `m${n}`, roomId: 'r1', createdAt: `2026-12-22T01:00:0${n}.000Z` });
  // The chat's window, as the chat screen keeps it.
  let win = openLatest(EMPTY_WINDOW, await client.join({ roomId: 'r1' }));
  win = openAround(win, { messages: [at(1), at(2)], hasOlder: false, hasNewer: true });
  client.on('rejoined', (reply) => (win = rejoinWindow(win, reply)));

  client.hide('r1');
  win = leaveWindow(win);
  await client.join({ roomId: 'r1' }); // Message info opens over it, and stays
  assert.equal(win.away, true);
  client.show('r1', { missed: win.away });
  await until(() => !win.away);
  // So it can go on to the newest messages, and get live ones.
  win = addNewer(win, { messages: [at(3)], hasNewer: false }, win.newest, win.breaks);
  win = receive(win, at(4));
  assert.deepEqual(win.messages.map((m) => m.id), ['m1', 'm2', 'm3', 'm4']);

  // Nothing missed: no second join.
  let again = 0;
  client.on('rejoined', () => (again += 1));
  client.hide('r1');
  client.show('r1');
  await tick();
  assert.equal(again, 0);
  client.close();
});

// App builds from before the email check treat its 403 as a network problem.
test('chat client: while the website refuses a token, tries get further apart, and it reconnects once it doesn’t', async () => {
  const { FakeSocket } = fakeServer();
  let refused = false;
  const delays = [];
  const client = new ChatClient({
    url: 'fake://',
    getToken: async () => {
      if (refused) throw new Error('Confirm your email address first.');
      return 't';
    },
    WebSocketImpl: FakeSocket,
    setTimer: (fn, ms) => {
      delays.push(ms);
      return setTimeout(fn, 0);
    },
    random: () => 0.5
  });
  client.connect();
  await until(() => client.status === 'ready');
  refused = true;
  client.socket.close();
  await until(() => delays.length >= 8);
  assert.deepEqual(delays.slice(0, 8), [500, 1000, 2000, 5000, 10000, 20000, 20000, 20000]);
  refused = false;
  await until(() => client.status === 'ready');
  client.close();
});
