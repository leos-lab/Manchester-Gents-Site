// Choosing photos and sending them to the photo service (lib/photoUpload.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { load } from './helpers/site.mjs';

const { PHOTO_ACCEPT, STILL_ACCEPT, isPhoto, isStillPhoto, sendPhotos, uploadedWords } = await load('lib/photoUpload.js');
const file = (name, type = '') => new File(['x'], name, { type });

test('iPhone and other common photos can be chosen', () => {
  for (const type of ['jpeg', 'png', 'webp', 'gif', 'avif', 'heic', 'heif']) {
    assert.ok(isPhoto(file('a', `image/${type}`)), type);
    assert.ok(PHOTO_ACCEPT.split(',').includes(`image/${type}`), type);
  }
  for (const type of ['image/svg+xml', 'image/tiff', 'application/pdf', 'video/quicktime']) assert.ok(!isPhoto(file('a.heic', type)), type);
});

test('Windows gives iPhone photos no type, so their name counts', () => {
  assert.ok(isPhoto(file('IMG_0042.HEIC')));
  assert.ok(isPhoto(file('IMG_0042.heif', 'application/octet-stream')));
  assert.ok(!isPhoto(file('notes.txt')));
  assert.ok(PHOTO_ACCEPT.split(',').includes('.heic'));
});

test('where a moving picture would turn into a still one, GIFs are left out', () => {
  assert.ok(isStillPhoto(file('IMG_0042.HEIC')) && isStillPhoto(file('a', 'image/avif')));
  assert.ok(!isStillPhoto(file('a.gif', 'image/gif')));
  assert.deepEqual(PHOTO_ACCEPT.split(',').filter((t) => !STILL_ACCEPT.split(',').includes(t)), ['image/gif']);
});

const service = (t, answer) => {
  const sent = [];
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    const names = init.body.getAll('images[]').map((f) => f.name);
    sent.push({ url, auth: init.headers.Authorization, names, by: init.body.get('uploaderName'), source: init.body.get('source') });
    return answer(names, sent.length);
  });
  return sent;
};
const ok = (names, refused = []) =>
  Response.json({ success: true, data: { succeeded: names.filter((n) => !refused.includes(n)), failed: refused.map((n) => ({ index: names.indexOf(n), error: `${n} no` })) } }, { status: 201 });
const many = (n) => Array.from({ length: n }, (_, i) => file(`${i}.heic`));
const to = { url: 'https://photos.invalid/bulk-upload', token: 'tok', uploaderName: 'Alfie' };

test('photos go twelve at a time, in order, saying how far they’ve got', async (t) => {
  const sent = service(t, (names) => ok(names));
  const steps = [];
  const result = await sendPhotos({ ...to, files: many(26), onProgress: (p) => steps.push(p) });
  assert.deepEqual(sent.map((s) => s.names.length), [12, 12, 2]);
  assert.deepEqual(sent.flatMap((s) => s.names), many(26).map((f) => f.name));
  assert.deepEqual([sent[2].auth, sent[2].by, sent[2].source, sent[2].url], ['Bearer tok', 'Alfie', 'website', to.url]);
  assert.deepEqual(result, { saved: 26, failed: [] });
  assert.deepEqual(steps, [12 / 26, 24 / 26, 1]);
});

test('refused photos are counted, not called added', async (t) => {
  service(t, (names) => ok(names, names.filter((n) => n === '9.heic')));
  const result = await sendPhotos({ ...to, files: many(10) });
  assert.deepEqual(result, { saved: 9, failed: [{ name: '9.heic', error: '9.heic no' }] });
  assert.equal(uploadedWords(result), '9 photos added. 1 couldn’t be added: 9.heic.');
  assert.equal(uploadedWords({ saved: 1, failed: [] }), '1 photo added.');
});

test('none added is an error in the service’s words', async (t) => {
  service(t, (names) => ok(names, names));
  await assert.rejects(sendPhotos({ ...to, files: many(1) }), /0\.heic no/);
});

test('a failure part-way says how many made it', async (t) => {
  service(t, (names, call) => (call === 1 ? ok(names) : Response.json({ success: false, error: 'Busy' }, { status: 503 })));
  await assert.rejects(sendPhotos({ ...to, files: many(15) }), /^Error: Only 12 of 15 photos were added, then the upload stopped/);
});

test('a failure at the start gives the service’s words', async (t) => {
  service(t, () => Response.json({ success: false, error: 'Busy' }, { status: 503 }));
  await assert.rejects(sendPhotos({ ...to, files: many(10) }), /^Error: Busy$/);
});

test('asked to slow down, it waits and sends the same photos again', async (t) => {
  const waits = [];
  const sent = service(t, (names, call) => (call === 1 ? new Response('', { status: 429 }) : ok(names)));
  t.mock.method(globalThis, 'setTimeout', (fn, ms) => (waits.push(ms), queueMicrotask(fn)));
  assert.equal((await sendPhotos({ ...to, files: many(2) })).saved, 2);
  assert.deepEqual([sent.length, waits], [2, [10_000]]);
});
