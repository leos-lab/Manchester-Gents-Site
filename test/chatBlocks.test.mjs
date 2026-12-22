// Blocking on the website (lib/chatBlocks.js): what it says, what an open chat
// hides, which blocks this browser knows of, and the one-off connection a page
// without a chat blocks through.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EMPTY_WINDOW, openLatest, rejoin } from '../lib/chatWindow.js';
import { askBlocked, blockError, blockQuestion, createBlockList, hideBlocked, onBlockElsewhere, sendBlock, tellOtherTabs } from '../lib/chatBlocks.js';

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

const listWith = (answers) => {
  const changes = [];
  const list = createBlockList({ load: () => answers.shift()(), onChange: (c) => changes.push(c) });
  return { list, changes };
};

test('the list: what changed since the last look, and nothing when nothing has', async () => {
  const { list, changes } = listWith([async () => ['a'], async () => ['a'], async () => ['b']]);
  await list.sync();
  await list.sync();
  await list.sync();
  assert.deepEqual(changes, [
    { added: ['a'], removed: [], first: true },
    { added: ['b'], removed: ['a'], first: false }
  ]);
  assert.deepEqual([...list.ids], ['b']);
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
  const done = list.sync();
  assert.equal(list.sync(), done, 'one at a time');
  list.set('a', true);
  answer([]);
  await done;
  assert.deepEqual([...list.ids], ['a']);
});

test('the list: no answer changes nothing, and it’s asked again next time', async () => {
  const { list, changes } = listWith([
    async () => {
      throw new Error('offline');
    },
    async () => ['a']
  ]);
  await list.sync();
  assert.deepEqual(changes, []);
  await list.sync();
  assert.deepEqual([...list.ids], ['a']);
});

test('asking the website for your blocks: only a proper answer counts', async () => {
  const answer = (body, status = 200) => async () => new Response(JSON.stringify(body), { status });
  assert.deepEqual(await askBlocked(answer({ blocked: ['a'] })), ['a']);
  await assert.rejects(askBlocked(answer({ error: 'Not signed in.' }, 401)));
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
        else {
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
    await assert.rejects(sendBlock({ userId: 'bertie', blocked: true, askToken, WebSocketImpl: server.WebSocketImpl }), (e) => e.code === code, code);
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
