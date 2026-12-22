// Blocking on the website (lib/chatBlocks.js): what it says, what an open chat
// hides, which blocks this browser knows of, and the one-off connection a page
// without a chat blocks through.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EMPTY_WINDOW, openLatest, rejoin } from '../lib/chatWindow.js';
import { ChatClient } from '../lib/chatClient.js';
import {
  askBlocked,
  blockError,
  blockQuestion,
  createBlockList,
  createJoinCheck,
  directFoot,
  hideBlocked,
  onBlockElsewhere,
  requestBlock,
  sendBlock,
  tellOtherTabs
} from '../lib/chatBlocks.js';

const msg = (n, from, extra = {}) => ({ id: `m${n}`, body: `${n}`, kind: 'TEXT', createdAt: `2026-12-22T20:00:${String(n).padStart(2, '0')}.000Z`, sender: { id: from, name: from }, ...extra });
const quoteOf = (from) => ({ id: 'q', kind: 'TEXT', sender: { id: from, name: from }, text: 'their words', imageUrl: 'x', deleted: false, blocked: false });
const ids = (w) => w.messages.map((m) => m.id);

test('the question says what blocking does, in the app’s words', () => {
  assert.deepEqual(blockQuestion('Bertie'), {
    title: 'Block Bertie?',
    body: 'You won’t see their messages in group chats, and neither of you can message the other.',
    action: 'Block',
    danger: true
  });
  assert.match(blockQuestion('Bertie', { inChat: true }).body, /message the other\. You can unblock them from their profile\.$/);
});

test('why it didn’t work, without a server’s own words', () => {
  const said = (error, blocked = true) => blockError(error, { name: 'Bertie', blocked });
  assert.equal(said({ code: 'disconnected', message: 'Connection lost.' }), 'Couldn’t block Bertie. Check your connection and try again in a moment.');
  assert.equal(said({ code: 'timeout', message: 'Timed out.' }, false), 'Couldn’t unblock Bertie. Check your connection and try again in a moment.');
  assert.equal(said(new TypeError('Failed to fetch')), 'Couldn’t block Bertie. Check your connection and try again in a moment.');
  assert.equal(said({ code: 'signed_out' }), 'Couldn’t block Bertie. Your session has ended: sign in again.');
  assert.equal(said({ code: 'timeout', unsure: true }), 'We couldn’t check whether Bertie was blocked. Check your connection and try again in a moment.');
  assert.equal(said({ code: 'timeout', unsure: true }, false), 'We couldn’t check whether Bertie was unblocked. Check your connection and try again in a moment.');
  assert.equal(said({ code: 'server_error', message: 'Something went wrong.' }), 'Couldn’t block Bertie. Something went wrong. Try again in a moment.');
});

test('everything of theirs goes: shown or waiting, and their words in others’ replies', () => {
  const w = {
    ...EMPTY_WINDOW,
    messages: [msg(1, 'bertie'), msg(2, 'alfie'), msg(3, 'alfie', { replyTo: quoteOf('bertie') }), msg(4, 'gone', { sender: null })],
    waiting: [msg(5, 'bertie'), msg(6, 'alfie')]
  };
  const next = hideBlocked(w, new Set(['bertie']));
  assert.deepEqual(ids(next), ['m2', 'm3', 'm4']);
  assert.deepEqual(next.waiting.map((m) => m.id), ['m6']);
  assert.deepEqual(next.messages[1].replyTo, { ...quoteOf('bertie'), text: null, imageUrl: null, blocked: true });
  assert.equal(w.messages.length, 4, 'its input stays as it was');
});

test('nothing to hide: the same window back', () => {
  const w = { ...EMPTY_WINDOW, messages: [msg(1, 'alfie'), msg(2, 'alfie', { replyTo: { ...quoteOf('bertie'), text: null, imageUrl: null, blocked: true } })] };
  assert.equal(hideBlocked(w, new Set()), w);
  assert.equal(hideBlocked(w, new Set(['bertie'])), w);
});

test('joining again keeps the earlier pages, so theirs have to be hidden there too', () => {
  const earlier = Array.from({ length: 50 }, (_, i) => msg(i, i % 2 ? 'bertie' : 'alfie'));
  const w = openLatest(EMPTY_WINDOW, { messages: earlier, hasOlder: false });
  // The server's newest page, without Bertie, starts part way through.
  const again = rejoin(w, { messages: earlier.slice(25).filter((m) => m.sender.id !== 'bertie'), hasOlder: true });
  assert.ok(again.messages.some((m) => m.sender.id === 'bertie'), 'the gap this closes');
  assert.ok(hideBlocked(again, new Set(['bertie'])).messages.every((m) => m.sender.id === 'alfie'));
});

// Answers in turn; `wait` is what it does after one that failed.
const listWith = (answers, options = {}) => {
  const changes = [];
  const statuses = [];
  const waits = [];
  const list = createBlockList({
    load: () => answers.shift()(),
    onChange: (c) => changes.push(c),
    onStatus: (s) => statuses.push(s),
    setTimer: (fn, ms) => waits.push({ fn, ms }),
    clearTimer: () => {},
    random: () => 0.5,
    ...options
  });
  return { list, changes, statuses, waits };
};
const settled = () => new Promise((resolve) => setTimeout(resolve, 0));
const fails = async () => {
  throw new Error('offline');
};

test('the list: what changed since the last look, and nothing when nothing has', async () => {
  const { list, changes, statuses } = listWith([async () => ['a'], async () => ['a'], async () => ['b']]);
  assert.equal(list.status, 'asking');
  for (let i = 0; i < 3; i += 1) {
    list.sync();
    await settled();
  }
  assert.deepEqual(changes, [
    { added: ['a'], removed: [], first: true },
    { added: ['b'], removed: ['a'], first: false }
  ]);
  assert.deepEqual([...list.ids], ['b']);
  assert.deepEqual(statuses, ['known']);
});

test('the list: a block made here counts at once, and only once', () => {
  const { list, changes } = listWith([]);
  list.set('a', true);
  list.set('a', true);
  list.set('b', false);
  list.set('a', false);
  assert.deepEqual(changes, [{ added: ['a'], removed: [], first: false }, { added: [], removed: ['a'], first: false }]);
});

test('the list: an answer from before a block made meanwhile isn’t believed', async () => {
  let answer;
  const { list } = listWith([() => new Promise((resolve) => (answer = resolve)), async () => ['a']]);
  list.sync();
  list.sync(); // one at a time: there's no third answer to give
  list.set('a', true);
  answer([]);
  await settled();
  assert.deepEqual([...list.ids], ['a']);
});

test('the list: no answer changes nothing, says so, and is asked for again until there is one', async () => {
  const { list, changes, statuses, waits } = listWith([fails, fails, async () => []]);
  list.sync();
  await settled();
  assert.equal(list.status, 'failed');
  waits[0].fn();
  await settled();
  assert.ok(waits[1].ms > waits[0].ms, 'further apart each time');
  waits[1].fn();
  await settled();
  assert.equal(list.status, 'known', 'nobody blocked is an answer too');
  assert.deepEqual(statuses, ['failed', 'known']);
  assert.deepEqual(changes, []);
  assert.equal(waits.length, 2);
});

test('the list: once it’s known, a look that fails doesn’t make it unknown', async () => {
  const { list, waits } = listWith([async () => ['a'], fails]);
  list.sync();
  await settled();
  list.sync();
  await settled();
  assert.equal(list.status, 'known');
  assert.equal(waits.length, 1, 'still asked for again');
});

test('the list: signed out isn’t asked about again, and nor is it once the page has gone', async () => {
  const out = listWith([
    async () => {
      throw Object.assign(new Error('no'), { code: 'signed_out' });
    }
  ]);
  out.list.sync();
  await settled();
  assert.equal(out.list.status, 'failed');
  assert.equal(out.waits.length, 0);
  let answer;
  const gone = listWith([() => new Promise((resolve) => (answer = resolve)), async () => ['b']]);
  gone.list.sync();
  gone.list.stop();
  answer(['a']);
  await settled();
  assert.deepEqual(gone.changes, []);
  gone.list.sync(); // shown again
  await settled();
  assert.deepEqual([...gone.list.ids], ['b']);
});

test('a profile kept from before (Back): asked about, and only a difference counts', async () => {
  const same = listWith([async () => ['bertie']], { ids: ['bertie'] });
  same.list.sync();
  await settled();
  assert.deepEqual(same.changes, [], 'nothing to ask the page for again');
  const stale = listWith([async () => ['bertie'], async () => ['bertie']]);
  stale.list.sync();
  await settled();
  // The page, asked for again, now says so too; and Back to it once more.
  stale.list.set('bertie', true);
  stale.list.sync();
  await settled();
  assert.equal(stale.changes.length, 1, 'once, not over and over');
});

test('the foot of a DM you can’t post in: theirs is only said once yours is known not to be', () => {
  const foot = (state) => directFoot({ blocked: false, unblocking: false, status: 'known', ...state });
  assert.equal(foot({ blocked: true }), 'yours');
  assert.equal(foot({ blocked: true, status: 'failed' }), 'yours');
  assert.equal(foot({ unblocking: true }), 'yours', 'until the chat says whether you can post now');
  assert.equal(foot({}), 'theirs');
  assert.equal(foot({ status: 'asking' }), 'asking');
  assert.equal(foot({ status: 'failed' }), 'unsure');
});

// The real client, with joins answered by hand: a slow one can answer late.
test('joining again after an unblock: only a join asked for since then has their messages', async () => {
  let socket;
  const asked = [];
  const client = new ChatClient({
    url: 'wss://chat.example/ws',
    getToken: async () => 't',
    WebSocketImpl: class {
      constructor() {
        socket = this;
        setTimeout(() => this.onopen(), 0);
      }
      send(data) {
        const m = JSON.parse(data);
        if (m.type === 'auth') this.onmessage({ data: JSON.stringify({ type: 'ready', ref: 'auth', user: { id: 'me' } }) });
        else asked.push(m);
      }
      close() {}
    }
  });
  const joins = createJoinCheck();
  const read = [];
  client.on('rejoined', (reply) => read.push(joins.read(reply)));
  client.connect();
  await settled();
  await settled();
  const answer = async (m) => {
    socket.onmessage({ data: JSON.stringify({ type: 'joined', roomId: 'r', messages: [], ref: m.ref }) });
    await settled();
  };
  joins.changed(client.nextRef, false); // blocked
  client.rejoin('r');
  joins.changed(client.nextRef, true); // unblocked before that was answered
  client.rejoin('r');
  joins.changed(client.nextRef, false); // someone else blocked, before that was
  client.rejoin('r');
  for (const m of asked) await answer(m);
  assert.deepEqual(read, [
    { stale: true, afresh: false },
    { stale: true, afresh: false },
    { stale: false, afresh: true }
  ]);
  client.rejoin('r');
  await answer(asked.at(-1));
  assert.deepEqual(read.at(-1), { stale: false, afresh: false }, 'afresh once');
  client.close();
});

test('asking the website for your blocks: only a proper answer counts', async () => {
  const answer = (body, status = 200) => async () => new Response(JSON.stringify(body), { status });
  assert.deepEqual(await askBlocked(answer({ blocked: ['a'] })), ['a']);
  await assert.rejects(askBlocked(answer({ error: 'Not signed in.' }, 401)), (e) => e.code === 'signed_out');
  await assert.rejects(askBlocked(answer({ error: 'Down.' }, 503)), (e) => !e.code);
  await assert.rejects(askBlocked(answer({})));
});

test('other tabs hear of it, but not for another member signed in there', async () => {
  const heard = [];
  const stop = onBlockElsewhere('me', (change) => heard.push(change));
  tellOtherTabs({ by: 'someone-else', userId: 'bertie', blocked: true });
  tellOtherTabs({ by: 'me', userId: 'bertie', blocked: true });
  for (let i = 0; i < 50 && !heard.length; i += 1) await new Promise((r) => setTimeout(r, 10));
  stop();
  assert.deepEqual(heard, [{ userId: 'bertie', blocked: true }]);
});

// A chat server that takes the token and answers with `reply(message)`;
// null hangs up instead.
const SIGNED_IN = async () => ({ token: 't', chatUrl: 'wss://chat.example/ws' });
function fakeServer(reply) {
  const server = { sent: [], open: 0 };
  server.WebSocketImpl = class {
    constructor(url) {
      server.url = url;
      server.open += 1;
      setTimeout(() => this.onopen?.(), 0);
    }
    send(data) {
      const message = JSON.parse(data);
      server.sent.push(message);
      setTimeout(() => {
        const answer = reply(message);
        if (answer) this.onmessage?.({ data: JSON.stringify({ ...answer, ref: message.ref }) });
        else if (answer === null) {
          server.open -= 1;
          this.onclose?.();
        }
      }, 0);
    }
    close() {
      server.open -= 1;
    }
  };
  return server;
}

test('from a page with no chat: the chat server’s own block, then the connection ends', async () => {
  for (const [blocked, type] of [[true, 'block'], [false, 'unblock']]) {
    const server = fakeServer((m) => (m.type === 'auth' ? { type: 'ready', user: { id: 'me' } } : { type: 'ok' }));
    await sendBlock({ userId: 'bertie', blocked, askToken: SIGNED_IN, WebSocketImpl: server.WebSocketImpl });
    assert.equal(server.url, 'wss://chat.example/ws');
    assert.deepEqual(server.sent.map(({ ref, ...m }) => m), [{ type: 'auth', token: 't' }, { type, userId: 'bertie' }]);
    assert.equal(server.open, 0);
  }
});

test('from a page with no chat: refused, hung up on, signed out or no chat server', async () => {
  const fails = async (code, { askToken = SIGNED_IN, reply = () => null } = {}) => {
    const server = fakeServer(reply);
    const ask = async () => [];
    await assert.rejects(sendBlock({ userId: 'bertie', blocked: true, askToken, ask, WebSocketImpl: server.WebSocketImpl }), (e) => e.code === code && !e.unsure, code);
    assert.equal(server.open, 0, `${code}: the connection ends`);
    assert.ok(server.sent.length <= 2, `${code}: it isn’t tried again`);
  };
  const ready = (then) => (m) => (m.type === 'auth' ? { type: 'ready', user: { id: 'me' } } : then);
  await fails('server_error', { reply: ready({ type: 'error', code: 'server_error', message: 'Something went wrong.' }) });
  await fails('disconnected', { reply: ready(null) });
  await fails('disconnected');
  await fails('signed_out', { reply: () => ({ type: 'error', code: 'bad_token', message: 'Sign in again.' }) });
  await fails('signed_out', { askToken: async () => ({ signedOut: true }) });
  await fails('unavailable', { askToken: async () => ({ token: 't', chatUrl: null }) });
});

test('from a page with no chat: a server that never says anything is given up on', async () => {
  const server = fakeServer(() => undefined);
  const ask = async () => assert.fail('nothing was sent to ask about');
  await assert.rejects(sendBlock({ userId: 'bertie', blocked: true, askToken: SIGNED_IN, ask, WebSocketImpl: server.WebSocketImpl, patience: 30 }), (e) => e.code === 'timeout' && !e.unsure);
  assert.deepEqual(server.sent.map((m) => m.type), ['auth']);
  assert.equal(server.open, 0);
});

test('the answer’s lost on the way: the website is asked whether it was done', async () => {
  const hangsUp = (m) => (m.type === 'auth' ? { type: 'ready', user: { id: 'me' } } : null);
  const from = (ask, reply = hangsUp) => {
    const server = fakeServer(reply);
    return (blocked) => sendBlock({ userId: 'bertie', blocked, askToken: SIGNED_IN, ask, WebSocketImpl: server.WebSocketImpl });
  };
  await from(async () => ['bertie'])(true); // it was
  await from(async () => [])(false);
  await assert.rejects(from(async () => [])(true), (e) => e.code === 'disconnected' && !e.unsure);
  await assert.rejects(from(async () => ['bertie'])(false), (e) => !e.unsure);
  await assert.rejects(from(fails)(true), (e) => e.code === 'disconnected' && e.unsure);
  // Never sent, so there's nothing to ask about.
  await assert.rejects(from(async () => assert.fail('asked'), () => null)(true), (e) => e.code === 'disconnected' && !e.unsure);
});

test('in an open chat: the same, and never sent later when there’s no connection', async () => {
  const sent = [];
  const client = (request, status = 'ready') => ({ status, request: (type, payload) => (sent.push({ type, ...payload }), request()) });
  const lost = async () => {
    throw Object.assign(new Error('Timed out.'), { code: 'timeout' });
  };
  await requestBlock(client(async () => ({ type: 'ok' })), { userId: 'bertie', blocked: true });
  await requestBlock(client(lost), { userId: 'bertie', blocked: false, ask: async () => [] });
  await assert.rejects(requestBlock(client(lost), { userId: 'bertie', blocked: true, ask: async () => [] }), (e) => e.code === 'timeout' && !e.unsure);
  await assert.rejects(requestBlock(client(lost), { userId: 'bertie', blocked: true, ask: fails }), (e) => e.unsure);
  assert.deepEqual(sent.map((m) => m.type), ['block', 'unblock', 'block', 'block']);
  await assert.rejects(requestBlock(client(lost, 'offline'), { userId: 'bertie', blocked: true }), (e) => e.code === 'disconnected' && !e.unsure);
  await assert.rejects(requestBlock(null, { userId: 'bertie', blocked: true }), (e) => e.code === 'disconnected');
  assert.equal(sent.length, 4);
});
