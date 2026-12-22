// Photos on their way into a chat: shown at once, uploaded in order, retried,
// cancelled, and still there when the chat is opened again.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ChatClient } from '../src/lib/chatClient.js';
import { createPhotoQueue } from '../src/lib/photoQueue.js';

const settle = () => new Promise((r) => setImmediate(r));
const photo = (name) => ({ uri: `file:///${name}.jpg` });

function setup({ connected = true } = {}) {
  const uploads = [];
  const queue = createPhotoQueue({
    upload: (asset, { onProgress, signal }) =>
      new Promise((resolve, reject) => {
        uploads.push({ uri: asset.uri, onProgress, signal, done: (id) => resolve({ imageUrl: `pinstripe:${id}` }), fail: (status) => reject(Object.assign(new Error('No'), { status })) });
        signal.addEventListener('abort', () => reject(new Error('aborted')));
      })
  });
  // The real client, without a connection: what it would send is its outbox.
  const client = new ChatClient({ url: 'fake://', getToken: async () => 't', WebSocketImpl: class {} });
  const events = [];
  queue.listen((e) => events.push(e));
  if (connected) queue.connected(client);
  const outbox = () => [...client.outbox.values()];
  return { queue, client, uploads, events, outbox };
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
