// Photos on their way into a chat: shown at once, uploaded in order, retried,
// cancelled, and still there when the chat is opened again.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ChatClient } from '../src/lib/chatClient.js';
import { insertMessage } from '../src/lib/chatMerge.js';
import { createPhotoQueue, shownProgress } from '../src/lib/photoQueue.js';

const newClient = () => new ChatClient({ url: 'fake://', getToken: async () => 't', WebSocketImpl: class {} });
const settle = () => new Promise((r) => setImmediate(r));
const photo = (name) => ({ uri: `file:///${name}.jpg` });

function setup({ connected = true } = {}) {
  const uploads = [];
  const timers = [];
  const queue = createPhotoQueue({
    setTimer: (fn, ms) => timers.push({ fn, ms }),
    upload: (asset, { onProgress, signal }) =>
      new Promise((resolve, reject) => {
        uploads.push({ uri: asset.uri, onProgress, signal, done: (id) => resolve({ imageUrl: `pinstripe:${id}` }), fail: (status) => reject(Object.assign(new Error('No'), { status })) });
        signal.addEventListener('abort', () => reject(new Error('aborted')));
      })
  });
  // The real client, without a connection: what it would send is its outbox.
  const client = newClient();
  const events = [];
  queue.listen((e) => events.push(e));
  if (connected) queue.connected(client);
  const outbox = () => [...client.outbox.values()];
  return { queue, client, uploads, events, outbox, timers };
}

test('several photos: all shown at once, uploaded and sent in order, the words under the last', async () => {
  const { queue, uploads, events, outbox } = setup();
  const quoted = { id: 'q1', body: 'Which tie?', sender: { id: 'sam', name: 'Sam' } };
  const shown = queue.add('r1', [photo('a'), photo('b')], { body: 'These two', mentions: [], replyToMessage: quoted });
  assert.deepEqual(shown.map((m) => [m.kind, m.status, m.localUri, m.body, m.replyToId]), [
    ['IMAGE', 'pending', 'file:///a.jpg', undefined, 'q1'],
    ['IMAGE', 'pending', 'file:///b.jpg', 'These two', null]
  ]);
  assert.ok(shown[0].createdAt < shown[1].createdAt);
  assert.deepEqual(events.map((e) => [e.type, e.last]), [['added', false], ['added', true]]);
  assert.equal(uploads.length, 1, 'one at a time');
  assert.deepEqual(outbox(), [], 'nothing is sent before it’s up');

  uploads[0].onProgress(0.4);
  assert.equal(queue.progress(shown[0].clientId), 0.4);
  assert.equal(queue.progress(shown[1].clientId), 0);
  uploads[0].done('1');
  await settle();
  assert.equal(queue.progress(shown[0].clientId), null);
  uploads[1].done('2');
  await settle();
  assert.deepEqual(outbox().map((p) => [p.clientId, p.imageUrl, p.body, p.replyToId]), [
    [shown[0].clientId, 'pinstripe:1', undefined, 'q1'],
    [shown[1].clientId, 'pinstripe:2', 'These two', undefined]
  ]);

  // Still the chat's until the server has them, then they're ordinary messages.
  assert.equal(queue.unsent('r1').length, 2);
  shown.forEach((m) => queue.sent(m.clientId));
  assert.equal(queue.busy(), false);
  assert.equal(queue.picture(shown[0].clientId), 'file:///a.jpg', 'the bubble keeps its picture');
});

test('a chat opened again (or its other copy on a fold) finds its photos', () => {
  const { queue } = setup();
  queue.add('r1', [photo('a')]);
  assert.deepEqual(queue.unsent('r1').map((m) => m.localUri), ['file:///a.jpg']);
  assert.deepEqual(queue.unsent('r2'), []);
});

test('a refused upload says why, the rest go on, and a tap tries it again', async () => {
  const { queue, uploads, events, outbox } = setup();
  const [first] = queue.add('r1', [photo('a'), photo('b')]);
  uploads[0].fail(400);
  await settle();
  assert.equal(queue.unsent('r1')[0].status, 'failed');
  assert.equal(events.filter((e) => e.type === 'problem').length, 1);
  assert.equal(uploads.length, 2);
  uploads[1].done('2');
  await settle();
  assert.equal(outbox().length, 1);

  assert.equal(queue.retry(first.clientId), true);
  assert.equal(queue.unsent('r1')[0].status, 'pending');
  uploads[2].done('1');
  await settle();
  assert.equal(outbox().length, 2);
  assert.equal(queue.retry('someone-else'), false, 'other messages retry as before');
});

test('no connection: it waits, and goes by itself once there is one', async () => {
  const { queue, client, uploads, events } = setup();
  queue.add('r1', [photo('a')]);
  uploads[0].fail(0);
  await settle();
  assert.equal(queue.unsent('r1')[0].status, 'failed');
  assert.equal(events.some((e) => e.type === 'problem'), false);
  queue.connected(client);
  assert.equal(uploads.length, 2);
  assert.equal(queue.unsent('r1')[0].status, 'pending');
});

test('cancelled while it uploads, it’s gone and never sent; once handed over it can’t be', async () => {
  const { queue, uploads, events, outbox } = setup();
  const [a, b] = queue.add('r1', [photo('a'), photo('b')]);
  assert.equal(queue.cancel(a.clientId), true);
  assert.equal(uploads[0].signal.aborted, true);
  await settle();
  assert.equal(events.at(-1).type, 'removed');
  uploads[1].done('2');
  await settle();
  assert.deepEqual(outbox().map((p) => p.clientId), [b.clientId]);
  assert.equal(queue.cancel(b.clientId), false);
});

test('refused by the chat server: tried again with its photo, without another upload', async () => {
  const { queue, client, uploads } = setup();
  const [a] = queue.add('r1', [photo('a')]);
  uploads[0].done('1');
  await settle();
  const payload = client.outbox.get(a.clientId);
  client.outbox.clear();
  client.failed.set(a.clientId, payload);
  queue.refused(a.clientId);
  assert.equal(queue.unsent('r1')[0].status, 'failed');
  queue.retry(a.clientId);
  assert.equal(client.outbox.get(a.clientId).imageUrl, 'pinstripe:1');
  assert.equal(uploads.length, 1);
});

test('signing out stops everything', async () => {
  const { queue, uploads, outbox } = setup();
  queue.add('r1', [photo('a'), photo('b')]);
  queue.clear();
  assert.equal(uploads[0].signal.aborted, true);
  await settle();
  assert.deepEqual([queue.busy(), uploads.length, outbox().length], [false, 1, 0]);
});

test('photos keep their order while they go: the ones behind move on to the server’s time', async () => {
  const { queue, uploads } = setup();
  const [a, b, c] = queue.add('r1', [photo('a'), photo('b'), photo('c')]);
  const [other] = queue.add('r2', [photo('d')]);
  let list = [a, b, c];
  queue.listen((e) => e.type === 'changed' && e.roomId === 'r1' && (list = insertMessage(list, e.message)));
  const names = () => list.map((m) => m.localUri?.at(8) ?? m.id);
  uploads[0].done('1');
  await settle();
  // The server's clock, well after the times the other two show.
  const at = new Date(Date.now() + 5000).toISOString();
  const arrived = { id: 'a!', clientId: a.clientId, createdAt: at };
  list = insertMessage(list, arrived);
  queue.sent(a.clientId, arrived);
  assert.deepEqual(names(), ['a!', 'b', 'c']);
  uploads[1].done('2');
  await settle();
  const second = { id: 'b!', clientId: b.clientId, createdAt: new Date(Date.parse(at) + 3000).toISOString() };
  list = insertMessage(list, second);
  queue.sent(b.clientId, second);
  assert.deepEqual(names(), ['a!', 'b!', 'c']);
  assert.equal(queue.unsent('r2')[0].createdAt, other.createdAt, 'another chat’s stay as they are');
  assert.ok(queue.unsent('r1')[0].createdAt > second.createdAt, 'for a chat opened again, too');
});

test('one that failed can be tried again or deleted, and doesn’t hold back an update', async () => {
  const { queue, uploads, events } = setup();
  const [a] = queue.add('r1', [photo('a')]);
  assert.deepEqual([queue.failed(a.clientId), queue.busy()], [false, true]);
  uploads[0].fail(400);
  await settle();
  assert.deepEqual([queue.failed(a.clientId), queue.busy()], [true, false]);
  assert.equal(queue.cancel(a.clientId), true);
  assert.equal(events.at(-1).type, 'removed');
  assert.deepEqual([queue.unsent('r1'), queue.failed(a.clientId)], [[], false]);

  // Refused by the chat server instead.
  const [b] = queue.add('r1', [photo('b')]);
  uploads[1].done('2');
  await settle();
  assert.deepEqual([queue.failed(b.clientId), queue.busy()], [false, true]);
  queue.refused(b.clientId);
  assert.deepEqual([queue.failed(b.clientId), queue.busy()], [true, false]);
  assert.equal(queue.cancel(b.clientId), true);
});

test('the website out of reach while the chat is connected: tried again by itself, then left', async () => {
  const { queue, client, uploads, timers } = setup();
  const [a] = queue.add('r1', [photo('a')]);
  for (let i = 0; i < 5; i += 1) {
    uploads[i].fail(0);
    await settle();
    assert.equal(timers.length, i + 1);
    assert.equal(queue.busy(), i < 4, 'still on its way');
    timers[i].fn();
    assert.equal(uploads.length, i + 2);
  }
  assert.ok(timers.every((t, i) => i === 0 || t.ms > timers[i - 1].ms), 'less and less often');
  uploads[5].fail(0);
  await settle();
  assert.equal(timers.length, 5);
  assert.deepEqual([queue.failed(a.clientId), queue.busy()], [true, false]);
  queue.connected(client);
  assert.equal(uploads.length, 7, 'a new connection starts again');

  // Tried by hand first, or deleted: the timer finds nothing to do.
  uploads[6].fail(0);
  await settle();
  queue.retry(a.clientId);
  timers[5].fn();
  assert.equal(uploads.length, 8);
  uploads[7].fail(0);
  await settle();
  queue.cancel(a.clientId);
  timers[6].fn();
  assert.equal(uploads.length, 8);
});

test('the photo with the words cancelled: they go to the last one left, and a quote to the first', async () => {
  const { queue, uploads, outbox } = setup();
  const mentions = [{ userId: 'sam', offset: 0, length: 4 }];
  const quoted = { id: 'q1', body: 'Which tie?', sender: { id: 'sam', name: 'Sam' } };
  const [a, b, c, d] = queue.add('r1', [photo('a'), photo('b'), photo('c'), photo('d')], { body: '@Sam these', mentions, replyToMessage: quoted });
  queue.cancel(d.clientId);
  queue.cancel(a.clientId);
  assert.deepEqual(queue.unsent('r1').map((m) => [m.body, m.mentions.length, m.replyTo?.id]), [
    [undefined, 0, 'q1'],
    ['@Sam these', 1, undefined]
  ]);
  await settle();
  uploads[1].done('2');
  await settle();
  uploads[2].done('3');
  await settle();
  assert.deepEqual(outbox().map((p) => [p.clientId, p.body, p.mentions, p.replyToId]), [
    [b.clientId, undefined, undefined, 'q1'],
    [c.clientId, '@Sam these', mentions, undefined]
  ]);

  // Never to one that's been handed over, nor to another batch's.
  const [e, f] = queue.add('r1', [photo('e'), photo('f')], { body: 'Words' });
  const [g] = queue.add('r1', [photo('g')]);
  uploads[3].done('5');
  await settle();
  queue.cancel(f.clientId);
  assert.equal(outbox().find((p) => p.clientId === e.clientId).body, undefined);
  assert.equal(queue.unsent('r1').find((m) => m.clientId === g.clientId).body, undefined);
});

test('the chat server moves: photos picked meanwhile, uploading or handed over go by the new connection', async () => {
  const { queue, client, uploads, outbox } = setup();
  const [a, b, c] = queue.add('r1', [photo('a'), photo('b'), photo('c')]);
  uploads[0].done('1');
  await settle();
  assert.equal(outbox().length, 1);
  queue.disconnected();
  const [d] = queue.add('r1', [photo('d')]);
  assert.equal(d.status, 'pending');
  uploads[1].done('2');
  await settle();
  assert.equal(outbox().length, 1, 'nothing more to the one that closed');
  assert.equal(uploads.length, 2, 'the rest wait');

  const moved = newClient();
  queue.connected(moved);
  assert.deepEqual([...moved.outbox.keys()], [a.clientId, b.clientId]);
  uploads[2].done('3');
  await settle();
  assert.deepEqual([...moved.outbox.keys()], [a.clientId, b.clientId, c.clientId]);
  // The same connection back again keeps its own outbox.
  moved.outbox.clear();
  queue.connected(moved);
  assert.equal(moved.outbox.size, 0);

  // Refused by the old one, tried again with the new: it still says where it goes.
  queue.refused(a.clientId);
  queue.retry(a.clientId);
  assert.deepEqual([moved.outbox.get(a.clientId).roomId, moved.outbox.get(a.clientId).imageUrl], ['r1', 'pinstripe:1']);
  assert.notEqual(client, moved);
});

test('signed out while choosing photos: nothing to add, and no crash', () => {
  const { queue } = setup();
  queue.clear();
  assert.deepEqual(queue.add('r1', [photo('a')]), []);
  assert.equal(queue.busy(), false);
});

test('the words go to a photo still on its way, not to one that failed', async () => {
  const { queue, uploads } = setup();
  const [a, b, c] = queue.add('r1', [photo('a'), photo('b'), photo('c'), photo('d')], { body: 'These' }).slice(0, 3);
  uploads[0].fail(400);
  await settle();
  uploads[1].done('2');
  await settle();
  uploads[2].fail(400);
  await settle();
  // a and c failed, b is handed over, d (with the words) is uploading.
  const d = queue.unsent('r1').at(-1);
  const [e, f] = queue.add('r2', [photo('e'), photo('f'), photo('g')], { body: 'Those' });
  uploads[3].fail(400);
  await settle();
  uploads[4].done('5');
  await settle();
  queue.cancel(queue.unsent('r2').at(-1).clientId);
  assert.deepEqual(queue.unsent('r2').map((m) => [m.clientId, m.body]), [[e.clientId, undefined], [f.clientId, 'Those']]);
  // Every other one failed: the last of those has them, and says it failed.
  queue.cancel(d.clientId);
  assert.deepEqual(queue.unsent('r1').map((m) => [m.clientId, m.body]), [[a.clientId, undefined], [b.clientId, undefined], [c.clientId, 'These']]);
});

test('failed photos outlast an update, for the member who sent them', async () => {
  const { queue, client, uploads } = setup();
  client.user = { id: 'alex', name: 'Alex' };
  const [a, b] = queue.add('r1', [photo('a'), photo('b')], { body: 'Words' });
  uploads[0].fail(400);
  await settle();
  uploads[1].done('2');
  await settle();
  assert.deepEqual(queue.keep().map((k) => k.payload.clientId), [a.clientId], 'only what the member has been left with');
  queue.refused(b.clientId);
  const kept = JSON.parse(JSON.stringify(queue.keep()));

  const after = setup({ connected: false });
  after.queue.restore(kept);
  after.client.user = { id: 'alex', name: 'Alex' };
  after.queue.connected(after.client);
  assert.deepEqual(after.queue.unsent('r1').map((m) => [m.clientId, m.status, m.localUri, m.body]), [
    [a.clientId, 'failed', 'file:///a.jpg', undefined],
    [b.clientId, 'failed', 'file:///b.jpg', 'Words']
  ]);
  assert.equal(after.queue.busy(), false);
  after.queue.retry(b.clientId);
  assert.deepEqual([after.client.outbox.get(b.clientId).imageUrl, after.client.outbox.get(b.clientId).body], ['pinstripe:2', 'Words']);
  after.queue.retry(a.clientId);
  assert.equal(after.uploads[0].uri, 'file:///a.jpg');

  const someoneElse = setup({ connected: false });
  someoneElse.queue.restore(kept);
  someoneElse.client.user = { id: 'sam', name: 'Sam' };
  someoneElse.queue.connected(someoneElse.client);
  assert.deepEqual(someoneElse.queue.unsent('r1'), []);
});

// Fails every upload, then starts again as an urgent update does.
async function afterUpdate({ queue, client, uploads }) {
  while (uploads.some((u) => !u.over)) {
    const u = uploads.find((one) => !one.over);
    u.over = true;
    u.fail(400);
    await settle();
  }
  const after = setup({ connected: false });
  after.queue.restore(JSON.parse(JSON.stringify(queue.keep())));
  after.client.user = client.user;
  after.queue.connected(after.client);
  return after;
}
const says = (queue, room) => queue.unsent(room).map((m) => [m.clientId, m.body, m.replyToId ?? null]);

test('after an update, one chat’s words never go to another', async () => {
  const before = setup();
  before.client.user = { id: 'alex', name: 'Alex' };
  const [a] = before.queue.add('r1', [photo('a')], { body: 'For A', replyToMessage: { id: 'qa', body: 'Q', sender: { id: 'sam', name: 'Sam' } } });
  const [b] = before.queue.add('r2', [photo('b')], { body: 'For B' });
  const [c] = before.queue.add('r3', [photo('c')]);
  const { queue, uploads, client } = await afterUpdate(before);
  queue.cancel(a.clientId);
  assert.deepEqual([...says(queue, 'r2'), ...says(queue, 'r3')], [[b.clientId, 'For B', null], [c.clientId, undefined, null]]);
  queue.retry(b.clientId);
  uploads[0].done('1');
  await settle();
  const sent = client.outbox.get(b.clientId);
  assert.deepEqual([sent.roomId, sent.body, sent.replyToId], ['r2', 'For B', undefined]);
});

test('after an update, words stay with the photos they were picked with', async () => {
  const before = setup();
  before.client.user = { id: 'alex', name: 'Alex' };
  const [a, b] = before.queue.add('r1', [photo('a'), photo('b')], { body: 'First' });
  const [c, d] = before.queue.add('r1', [photo('c'), photo('d')]);
  const { queue } = await afterUpdate(before);
  // A photo sent since isn't one of them either.
  const [e] = queue.add('r1', [photo('e')]);
  queue.cancel(b.clientId);
  assert.deepEqual(says(queue, 'r1'), [[a.clientId, 'First', null], [c.clientId, undefined, null], [d.clientId, undefined, null], [e.clientId, undefined, null]]);
  queue.cancel(a.clientId);
  assert.deepEqual(says(queue, 'r1').map(([, body]) => body), [undefined, undefined, undefined]);
});

test('words never replace a photo’s own, nor a quote another', () => {
  const quote = (id) => ({ replyToId: id, replyTo: { id } });
  const kept = (clientId, roomId, body, id) => ({ batch: 1, asset: photo(clientId), payload: { clientId, roomId, body, replyToId: id }, message: { clientId, roomId, body, ...quote(id) }, state: 'refused', offline: false });
  const { queue } = setup({ connected: false });
  queue.restore([kept('a', 'r1', 'A', 'qa'), kept('b', 'r1'), kept('c', 'r1', 'C', 'qc'), kept('d', 'r2')]);
  queue.cancel('a');
  assert.deepEqual([...says(queue, 'r1'), ...says(queue, 'r2')], [['b', 'A', 'qa'], ['c', 'C', 'qc'], ['d', undefined, null]]);
  queue.cancel('b');
  assert.deepEqual(says(queue, 'r1'), [['c', 'C', 'qc']]);
});

test('one tried again by hand takes with it the ones before it that wait for a connection', async () => {
  const { queue, client, uploads } = setup();
  const [a, b, c] = queue.add('r1', [photo('a'), photo('b'), photo('c')]);
  const [d] = queue.add('r2', [photo('d')]);
  for (let i = 0; i < 4; i += 1) {
    uploads[i].fail(0);
    await settle();
  }
  queue.retry(b.clientId);
  assert.deepEqual(queue.unsent('r1').map((m) => m.status), ['pending', 'pending', 'failed']);
  assert.equal(queue.unsent('r2')[0].status, 'failed', 'not another chat’s');
  assert.equal(uploads.at(-1).uri, 'file:///a.jpg');
  // Back online with that one still on its way up.
  queue.connected(client);
  for (const id of ['1', '2', '3', '4']) {
    uploads.at(-1).done(id);
    await settle();
  }
  assert.deepEqual([...client.outbox.keys()], [a, b, c, d].map((m) => m.clientId));
});

test('the bar isn’t full until the website has answered', () => {
  assert.deepEqual([shownProgress(0), shownProgress(1)], [0, 0.9]);
});

// The default, a background session, killed the app on every photo (iOS).
test('photos upload in a foreground session', () => {
  const source = readFileSync(new URL('../src/lib/filePart.js', import.meta.url), 'utf8');
  assert.match(source, /^\s*sessionType: 'foreground',$/m);
});
