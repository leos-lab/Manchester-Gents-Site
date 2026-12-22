// Drift guard: lib/chatClient.js shares the app's protocol for reactions, replies,
// edits, previews and read receipts (mobile/src/lib/chatClient.js). The app's own
// cases (mobile/test/chatClientProtocol.test.mjs) run against both clients, with a
// scripted socket (no chat server or database). Change both files together.
import { test as nodeTest } from 'node:test';
import assert from 'node:assert/strict';
import * as website from '../lib/chatClient.js';
import * as app from '../mobile/src/lib/chatClient.js';

const IMPLEMENTATIONS = [
  ['website', website],
  ['app', app]
];

nodeTest('the website and the app export the same names', () => {
  assert.deepEqual(Object.keys(website).sort(), Object.keys(app).sort());
});

for (const [where, lib] of IMPLEMENTATIONS) {
  const test = (title, fn) => nodeTest(`${where}: ${title}`, fn);
  const { ChatClient, isPendingId, PENDING_PREFIX } = lib;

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

  const USER = { id: 'alex', name: 'Alex', isAdmin: false, readReceipts: true, readReceiptsNoteSeen: false };

  async function readyClient(user = USER, setTimer = () => 0) {
    const client = new ChatClient({ url: 'fake://chat', getToken: async () => 'token', WebSocketImpl: FakeSocket, setTimer, clearTimer: () => {} });
    client.connect();
    const socket = FakeSocket.last;
    await socket.onopen();
    client.handle(JSON.stringify({ type: 'ready', ref: 'auth', user }));
    return { client, socket, lastSent: () => socket.sent.at(-1), reply: (payload) => client.handle(JSON.stringify(payload)) };
  }

  test('react sends one emoji or null and resolves on ok', async () => {
    const { client, lastSent, reply } = await readyClient();
    const on = client.react('m1', '❤️');
    assert.deepEqual(lastSent(), { type: 'react', messageId: 'm1', emoji: '❤️', ref: lastSent().ref });
    reply({ type: 'ok', ref: lastSent().ref });
    assert.equal(await on, undefined);

    const off = client.react('m1', null);
    assert.equal(lastSent().emoji, null);
    reply({ type: 'ok', ref: lastSent().ref });
    await off;
  });

  test('new requests reject with the server error code', async () => {
    const { client, lastSent, reply } = await readyClient();
    const cases = [
      [() => client.react('m1', 'hello'), 'bad_emoji'],
      [() => client.edit('m1', 'x'), 'not_editable'],
      [() => client.reactions('m1'), 'rate_limited'],
      [() => client.messageInfo('m1'), 'forbidden'],
      [() => client.removePreview('m1'), 'not_found']
    ];
    for (const [call, code] of cases) {
      const promise = call();
      reply({ type: 'error', code, message: 'No.', ref: lastSent().ref });
      await assert.rejects(promise, (error) => error.code === code && error.message === 'No.');
    }
  });

  test('reactions, messageInfo and removePreview requests and replies', async () => {
    const { client, lastSent, reply } = await readyClient();
    const people = [{ user: { id: 'sam', name: 'Sam', photoUrl: null }, emoji: '😂', at: '2026-12-21T10:00:00.000Z' }];

    const list = client.reactions('m1');
    assert.deepEqual(lastSent(), { type: 'reactions', messageId: 'm1', ref: lastSent().ref });
    reply({ type: 'reactions', messageId: 'm1', people, ref: lastSent().ref });
    assert.deepEqual(await list, people);

    const info = client.messageInfo('m1');
    assert.deepEqual(lastSent(), { type: 'message_info', messageId: 'm1', ref: lastSent().ref });
    const readBy = [{ user: { id: 'sam', name: 'Sam', photoUrl: null }, at: '2026-12-21T10:01:00.000Z' }];
    reply({ type: 'message_info', messageId: 'm1', readBy, notYet: null, reactions: people, ref: lastSent().ref });
    assert.deepEqual(await info, { messageId: 'm1', readBy, notYet: null, reactions: people });

    const removed = client.removePreview('m1');
    assert.deepEqual(lastSent(), { type: 'remove_preview', messageId: 'm1', ref: lastSent().ref });
    reply({ type: 'ok', ref: lastSent().ref });
    assert.equal(await removed, undefined);
  });

  test('edit resolves with the message and tells every open screen', async () => {
    const { client, lastSent, reply } = await readyClient();
    const events = [];
    client.on('edited', (e) => events.push(e));
    const edited = client.edit('m1', 'new words');
    assert.deepEqual(lastSent(), { type: 'edit', messageId: 'm1', body: 'new words', mentions: [], ref: lastSent().ref });
    const message = { id: 'm1', roomId: 'r1', kind: 'TEXT', body: 'new words', editedAt: '2026-12-21T11:00:00.000Z' };
    reply({ type: 'edited', message, ref: lastSent().ref });
    assert.deepEqual(await edited, message);
    // The server doesn't echo the event to the editing connection.
    assert.deepEqual(events, [{ type: 'edited', message }]);
  });

  test('live reaction, edited, preview and read_state events are emitted', async () => {
    const { client, reply } = await readyClient();
    const seen = [];
    for (const type of ['reaction', 'edited', 'preview', 'read_state']) client.on(type, (e) => seen.push(e.type));
    reply({ type: 'reaction', roomId: 'r1', messageId: 'm1', reactions: { counts: [], total: 0, mine: null } });
    reply({ type: 'edited', message: { id: 'm1', roomId: 'r1' } });
    reply({ type: 'preview', roomId: 'r1', messageId: 'm1', preview: null });
    reply({ type: 'read_state', roomId: 'r1', userId: 'sam', at: null });
    assert.deepEqual(seen, ['reaction', 'edited', 'preview', 'read_state']);
  });

  test('send: a reply carries replyToId and an optimistic quote of the original', async () => {
    const { client, lastSent } = await readyClient();
    const original = { id: 'o1', roomId: 'r1', kind: 'TEXT', body: 'Pint later?', sender: { id: 'sam', name: 'Sam', isAdmin: false } };
    const optimistic = client.send('r1', { body: 'Go on then', replyToMessage: original });
    assert.equal(lastSent().type, 'send');
    assert.equal(lastSent().replyToId, 'o1');
    assert.equal('replyToMessage' in lastSent(), false);
    assert.equal(optimistic.replyToId, 'o1');
    assert.deepEqual(optimistic.replyTo, {
      id: 'o1',
      kind: 'TEXT',
      sender: { id: 'sam', name: 'Sam' },
      text: 'Pint later?',
      imageUrl: null,
      deleted: false,
      blocked: false
    });
    assert.deepEqual(optimistic.reactions, { counts: [], total: 0, mine: null });
    assert.equal(optimistic.preview, null);
    assert.equal(optimistic.editedAt, null);

    const plain = client.send('r1', { body: 'Hello' });
    assert.equal(plain.replyTo, null);
    assert.equal(plain.replyToId, null);
    // A replyToId on its own still works (no local copy to quote).
    const bare = client.send('r1', { body: 'Hi', replyToId: 'o2' });
    assert.equal(lastSent().replyToId, 'o2');
    assert.equal(bare.replyTo, null);
  });

  test('me: settings update, switching receipts on re-joins open chats', async () => {
    const { client, socket, lastSent, reply } = await readyClient({ ...USER, readReceipts: false });
    const joining = client.join({ roomId: 'r1' });
    reply({ type: 'joined', roomId: 'r1', messages: [], readStates: [], ref: lastSent().ref });
    await joining;

    const mes = [];
    const rejoined = [];
    client.on('me', (e) => mes.push(e.user));
    client.on('rejoined', (r) => rejoined.push(r));

    const before = socket.sent.length;
    reply({ type: 'me', user: { readReceipts: false, readReceiptsNoteSeen: true } });
    assert.equal(client.user.readReceiptsNoteSeen, true);
    assert.equal(client.user.name, 'Alex');
    assert.equal(socket.sent.length, before, 'nothing to re-fetch');

    reply({ type: 'me', user: { readReceipts: true, readReceiptsNoteSeen: true } });
    assert.equal(client.user.readReceipts, true);
    assert.deepEqual(lastSent(), { type: 'join', roomId: 'r1', ref: lastSent().ref });
    const readStates = [{ userId: 'sam', name: 'Sam', photoUrl: null, at: '2026-12-21T10:00:00.000Z' }];
    reply({ type: 'joined', roomId: 'r1', messages: [], readStates, ref: lastSent().ref });
    await new Promise((r) => setImmediate(r));
    assert.deepEqual(rejoined.at(-1).readStates, readStates);
    assert.deepEqual(mes, [
      { readReceipts: false, readReceiptsNoteSeen: true },
      { readReceipts: true, readReceiptsNoteSeen: true }
    ]);

    // Off again: no re-join (the room screen clears its read states on `me`).
    const sentBefore = socket.sent.length;
    reply({ type: 'me', user: { readReceipts: false, readReceiptsNoteSeen: true } });
    assert.equal(socket.sent.length, sentBefore);
    assert.equal(client.user.readReceipts, false);
  });

  test('send: never a reply to a message that isn’t sent yet', async () => {
    const { client, lastSent } = await readyClient();
    const pending = client.send('r1', { body: 'First' });
    assert.equal(pending.id.startsWith(PENDING_PREFIX), true);
    assert.equal(isPendingId(pending.id), true);
    assert.equal(isPendingId('m1'), false);
    const reply = client.send('r1', { body: 'Second', replyToMessage: pending });
    assert.equal(lastSent().replyToId, undefined);
    assert.equal(reply.replyToId, null);
    assert.equal(reply.replyTo, null);
    client.send('r1', { body: 'Third', replyToId: pending.id });
    assert.equal(lastSent().replyToId, undefined);
  });

  test('mentions go with a message and its edit, and show at once; none, and the field isn’t sent', async () => {
    const { client, lastSent, reply } = await readyClient();
    const mentions = [{ userId: 'sam', offset: 3, length: 4 }];
    const pending = client.send('r1', { body: 'Hi @Sam', mentions });
    assert.deepEqual(lastSent().mentions, mentions);
    assert.deepEqual(pending.mentions, mentions);
    const plain = client.send('r1', { body: 'Hi', mentions: [] });
    assert.equal('mentions' in lastSent(), false);
    assert.deepEqual(plain.mentions, []);

    const edited = client.edit('m1', 'Hi @Sam', mentions);
    assert.deepEqual(lastSent(), { type: 'edit', messageId: 'm1', body: 'Hi @Sam', mentions, ref: lastSent().ref });
    reply({ type: 'edited', message: { id: 'm1', mentions }, ref: lastSent().ref });
    assert.deepEqual((await edited).mentions, mentions);
  });

  test('mentionCandidates asks for people; from an older server, or offline, it’s refused at once', async () => {
    const { client, lastSent, reply } = await readyClient();
    const people = [{ id: 'sam', name: 'Sam', handle: 'sam', photoUrl: null }];
    const asked = client.mentionCandidates('r1', 'sa');
    assert.deepEqual(lastSent(), { type: 'mention_candidates', roomId: 'r1', q: 'sa', ref: lastSent().ref });
    reply({ type: 'mention_candidates', roomId: 'r1', q: 'sa', people, ref: lastSent().ref });
    assert.deepEqual(await asked, people);

    const old = client.mentionCandidates('r1', 's');
    reply({ type: 'error', code: 'unknown_type', message: 'Unknown type', ref: lastSent().ref });
    await assert.rejects(old, { code: 'unknown_type' });

    client.setStatus('offline');
    await assert.rejects(client.mentionCandidates('r1', 's'), { code: 'disconnected' });
    assert.equal(client.queue.length, 0, 'never queued');
  });

  test('search asks for a page; an older server, or offline, refuses at once', async () => {
    const { client, socket, lastSent, reply } = await readyClient();
    assert.equal(client.canSearch, false, 'a server that doesn’t say it can');
    const before = socket.sent.length;
    await assert.rejects(client.search('r1', 'pint'), { code: 'unknown_type' });
    assert.equal(socket.sent.length, before);

    client.handle(JSON.stringify({ type: 'ready', ref: 'auth', user: USER, features: ['search'] }));
    assert.equal(client.canSearch, true);
    const results = [{ id: 'm2', body: 'Pint?' }];
    const asked = client.search('r1', 'pint', 'm9');
    assert.deepEqual(lastSent(), { type: 'search', roomId: 'r1', q: 'pint', before: 'm9', ref: lastSent().ref });
    reply({ type: 'search', roomId: 'r1', q: 'pint', results, more: true, ref: lastSent().ref });
    assert.deepEqual(await asked, { results, more: true });

    client.setStatus('offline');
    await assert.rejects(client.search('r1', 'pint'), { code: 'disconnected' });
    assert.equal(client.queue.length, 0, 'never queued');
  });

  test('joined again: an answer from before the chat was hidden again isn’t used; no answer, and it’s asked again', async () => {
    let expire = null;
    const { client, socket, lastSent, reply } = await readyClient(USER, (fn) => (expire = fn));
    const joining = client.join({ roomId: 'r1' });
    reply({ type: 'joined', roomId: 'r1', ref: lastSent().ref });
    await joining;
    const heard = [];
    client.on('rejoined', ({ n }) => heard.push(n));
    const tick = () => new Promise((resolve) => setImmediate(resolve));
    client.hide('r1');
    client.show('r1');
    const first = lastSent().ref;
    client.hide('r1');
    client.show('r1');
    reply({ type: 'joined', roomId: 'r1', n: 1, ref: first });
    await tick();
    assert.deepEqual(heard, []);
    expire();
    await tick();
    assert.equal(lastSent().type, 'join');
    assert.equal(socket.sent.filter((m) => m.type === 'join').length, 4);
    reply({ type: 'joined', roomId: 'r1', n: 2, ref: lastSent().ref });
    await tick();
    assert.deepEqual(heard, [2]);
  });

  test('a mute is heard the same way whether it was made here or on another device', async () => {
    const { client, lastSent, reply } = await readyClient();
    const heard = [];
    client.on('muted', ({ roomId, muted }) => heard.push([roomId, muted]));
    const done = client.mute('r1', true);
    assert.deepEqual(lastSent(), { type: 'mute', roomId: 'r1', muted: true, ref: lastSent().ref });
    reply({ type: 'muted', roomId: 'r1', muted: true, ref: lastSent().ref });
    await done;
    reply({ type: 'muted', roomId: 'r1', muted: false });
    assert.deepEqual(heard, [
      ['r1', true],
      ['r1', false]
    ]);
  });

  // The chat server closes a member's connections when they change their
  // email address, and refuses them until it's confirmed.
  async function closedByServer(getToken) {
    const delays = [];
    let retry = null;
    let token = async () => 'token';
    const setTimer = (fn, ms) => {
      delays.push(ms);
      retry = fn;
    };
    const client = new ChatClient({ url: 'fake://chat', getToken: () => token(), WebSocketImpl: FakeSocket, setTimer, clearTimer: () => {}, random: () => 0.5 });
    client.connect();
    await FakeSocket.last.onopen();
    client.handle(JSON.stringify({ type: 'ready', ref: 'auth', user: USER }));
    token = getToken;
    FakeSocket.last.onclose();
    const next = async () => {
      const run = retry;
      retry = null;
      run();
      await FakeSocket.last.onopen();
    };
    return { client, delays, next, waiting: () => Boolean(retry) };
  }

  test('closed by the server, and the website gives no token: it stops after one try', async () => {
    const { client, delays, next, waiting } = await closedByServer(async () => null);
    assert.equal(client.status, 'offline');
    await next();
    assert.equal(client.status, 'unauthorized');
    assert.deepEqual([delays, waiting()], [[500], false]);
  });

  test('closed by the server, and a token from before is refused: it stops and says why', async () => {
    const { client, next, waiting } = await closedByServer(async () => 'old token');
    const refused = [];
    client.on('unauthorized', (msg) => refused.push(msg.code));
    await next();
    client.handle(JSON.stringify({ type: 'error', ref: 'auth', code: 'email_unverified', message: 'Confirm your email address first.' }));
    assert.deepEqual([client.status, refused, waiting()], ['unauthorized', ['email_unverified'], false]);
  });

  // W7: a token that can't be fetched says nothing about being signed in.
  async function droppedWhileSending(getToken, random = () => 0.5) {
    const sockets = [];
    class Socket {
      constructor() {
        this.sent = [];
        sockets.push(this);
      }
      send(text) {
        this.sent.push(JSON.parse(text));
      }
      close() {
        this.onclose?.();
      }
    }
    const delays = [];
    let retry = null;
    let token = async () => 'token';
    const setTimer = (fn, ms) => {
      if (ms === 15000) return 0; // a request's own
      delays.push(ms);
      retry = fn;
      return 1;
    };
    const client = new ChatClient({ url: 'fake://chat', getToken: () => token(), WebSocketImpl: Socket, setTimer, clearTimer: () => {}, random });
    const ready = () => client.handle(JSON.stringify({ type: 'ready', ref: 'auth', user: USER }));
    client.connect();
    await sockets[0].onopen();
    ready();
    client.send('r1', { body: 'on its way' });
    token = getToken;
    sockets[0].close();
    return { client, sockets, delays, ready, retry: () => retry(), open: () => sockets.at(-1).onopen() };
  }

  test('no token to be had (no network, a 502): it goes on trying, further apart, and what was being sent goes once', async () => {
    let down = true;
    const { client, sockets, delays, ready, retry, open } = await droppedWhileSending(async () => {
      if (down) throw new Error('502');
      return 'token';
    });
    for (let i = 0; i < 7; i += 1) {
      retry();
      await open();
      assert.equal(client.status, 'offline');
    }
    assert.deepEqual(delays, [500, 1000, 2000, 5000, 10000, 20000, 20000, 20000]);
    down = false;
    retry();
    await open();
    ready();
    assert.equal(client.status, 'ready');
    assert.deepEqual(sockets.map((s) => s.sent.filter((m) => m.type === 'send').length), [1, 0, 0, 0, 0, 0, 0, 0, 1]);
    assert.equal(sockets[0].sent.at(-1).clientId, sockets.at(-1).sent.at(-1).clientId, 'the same message to the server, which keeps one');
  });

  test('no token, and a socket slow to close: it doesn’t wait for that, and its goodbye later changes nothing', async () => {
    const { client, sockets, delays, retry, open } = await droppedWhileSending(async () => {
      throw new Error('502');
    });
    retry();
    sockets[1].close = () => {};
    await open();
    assert.deepEqual([client.status, delays], ['offline', [500, 1000]]);
    retry();
    sockets[1].onclose();
    assert.deepEqual([client.status, delays.length], ['connecting', 2]);
    client.close();
  });

  test('back online or in the tab: it tries at once, and from the shortest wait again', async () => {
    let down = true;
    const { client, sockets, delays, ready, retry, open } = await droppedWhileSending(async () => {
      if (down) throw new TypeError('Failed to fetch');
      return 'token';
    });
    for (let i = 0; i < 4; i += 1) {
      retry();
      await open();
    }
    client.reconnectNow();
    await open();
    assert.equal(delays.at(-1), 500);
    down = false;
    client.reconnectNow();
    await open();
    ready();
    assert.equal(client.status, 'ready');
    assert.equal(sockets.length, 7);
  });

  test('a token that comes after its connection has dropped isn’t used on the next one', async () => {
    const answers = [];
    const { client, sockets, retry } = await droppedWhileSending(() => new Promise((resolve) => answers.push(resolve)));
    retry();
    const first = sockets[1].onopen();
    sockets[1].close();
    retry();
    const second = sockets[2].onopen();
    answers[0]('token');
    await first;
    assert.deepEqual(sockets[2].sent, []);
    answers[1]('token');
    await second;
    assert.deepEqual(sockets[2].sent.map((m) => m.type), ['auth']);
    client.close();
  });

  // The chat server's own lookup failed (its database): nothing about the member.
  const serverError = JSON.stringify({ type: 'error', ref: 'auth', code: 'server_error', message: 'Something went wrong.' });

  test('server_error to its token: a new connection each time, further apart, and never "signed out"', async () => {
    const { client, sockets, delays, ready, retry, open } = await droppedWhileSending(async () => 'token');
    const refused = [];
    client.on('unauthorized', (msg) => refused.push(msg));
    let closed = 0;
    for (let i = 0; i < 3; i += 1) {
      retry();
      const { close } = sockets.at(-1);
      sockets.at(-1).close = function () {
        closed += 1;
        close.call(this);
      };
      await open();
      client.handle(serverError);
      assert.equal(client.status, 'offline');
    }
    assert.deepEqual([closed, refused, delays], [3, [], [500, 1000, 2000, 5000]]);
    retry();
    await open();
    ready();
    assert.equal(client.status, 'ready');
    assert.equal(sockets.at(-1).sent.filter((m) => m.type === 'send').length, 1, 'what was waiting goes');
  });

  test('server_error, and a socket slow to close: it doesn’t wait for it, or listen to it any more', async () => {
    const { client, sockets, delays, retry, open } = await droppedWhileSending(async () => 'token');
    retry();
    sockets[1].close = () => {};
    await open();
    sockets[1].onmessage({ data: serverError });
    assert.deepEqual([client.status, delays], ['offline', [500, 1000]]);
    retry();
    sockets[1].onmessage?.({ data: JSON.stringify({ type: 'ready', ref: 'auth', user: USER }) });
    sockets[1].onclose();
    assert.deepEqual([client.status, delays.length], ['connecting', 2]);
    client.close();
  });

  test('a refused token still ends it', async () => {
    const { client, delays, retry, open } = await droppedWhileSending(async () => 'token');
    retry();
    await open();
    client.handle(JSON.stringify({ type: 'error', ref: 'auth', code: 'bad_token', message: 'Sign in again.' }));
    assert.deepEqual([client.status, delays], ['unauthorized', [500]]);
  });

  test('the waits are spread, from half to one and a half times each, so a deploy doesn’t bring everyone back at once', async () => {
    const waits = [500, 1000, 2000, 5000, 10000, 20000, 20000];
    const delaysAt = async (random) => {
      const { client, delays, retry, open } = await droppedWhileSending(async () => {
        throw new Error('502');
      }, random);
      while (delays.length < waits.length) {
        retry();
        await open();
      }
      client.close();
      return delays;
    };
    assert.deepEqual(await delaysAt(() => 0), waits.map((ms) => ms / 2));
    assert.deepEqual(await delaysAt(() => 0.9), waits.map((ms) => ms * 1.4));
    // As it's used: Math.random.
    const real = await delaysAt(Math.random);
    real.forEach((ms, i) => assert.ok(ms >= waits[i] / 2 && ms <= waits[i] * 1.5, `${ms}`));
  });
}
