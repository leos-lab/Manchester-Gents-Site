// The reference photo at sign-up and on Edit profile: which files it takes, and
// a picture to crop when the browser can't draw the file (iPhone HEIC in Chrome).
import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { cookie, load, reset } from './helpers/site.mjs';

process.env.PINSTRIPE_API_URL = 'https://photos.example';
process.env.PINSTRIPE_MANAGEMENT_TOKEN = 'made-up';
const upload = (await load('app/api/profile/photo/route.js')).POST;
const preview = (await load('app/api/profile/photo/preview/route.js')).POST;
const { pictureToCrop } = await load('lib/cropImage.js');

let asked;
let answer;
beforeEach((t) => {
  reset();
  asked = [];
  answer = () => new Response('a jpeg', { headers: { 'content-type': 'image/jpeg' } });
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    asked.push({ url: String(url), auth: init.headers?.Authorization, name: init.body.get('file').name });
    return answer(url);
  });
});
const send = (handler, file) => {
  const body = new FormData();
  if (file) body.append('file', file);
  return handler(new Request('https://www.manchestergents.com/api/profile/photo', { method: 'POST', body }));
};
const heic = (size = 1) => new File([new Uint8Array(size)], 'IMG_0042.HEIC');
const TEN_MB = 10 * 1024 * 1024;

test('a preview comes from the photo service, and isn’t kept by anybody', async () => {
  const res = await send(preview, heic());
  assert.deepEqual([res.status, res.headers.get('content-type'), res.headers.get('cache-control'), await res.text()], [200, 'image/jpeg', 'private, no-store', 'a jpeg']);
  assert.deepEqual(asked, [{ url: 'https://photos.example/api/photo-preview', auth: 'Bearer made-up', name: 'IMG_0042.HEIC' }]);
});

test('a preview the service refuses: its words; if it’s away, ours', async () => {
  answer = () => Response.json({ success: false, error: 'That file could not be read as an image.' }, { status: 400 });
  let res = await send(preview, heic());
  assert.deepEqual([res.status, await res.json()], [400, { error: 'That file could not be read as an image.' }]);
  answer = () => Response.json({ success: false, error: 'secret detail' }, { status: 500 });
  res = await send(preview, heic());
  assert.deepEqual([res.status, await res.json()], [502, { error: 'We couldn’t open that photo. Try again, or use a JPG.' }]);
});

test('iPhone photos up to 10MB are taken; bigger ones and other files aren’t', async () => {
  answer = () => Response.json({ success: true, data: { id: 'new' } }, { status: 201 });
  assert.equal((await send(upload, heic(TEN_MB))).status, 201);
  asked = [];
  for (const handler of [upload, preview]) {
    for (const file of [heic(TEN_MB + 1), new File(['<svg/>'], 'x.svg', { type: 'image/svg+xml' }), new File(['x'], 'x.gif', { type: 'image/gif' }), null]) {
      assert.equal((await send(handler, file)).status, 400, file?.name);
    }
  }
  assert.deepEqual(asked, []);
});

test('a member who hasn’t confirmed their email can’t ask for previews', async () => {
  cookie.session = { user: { id: 'me', role: 'MEMBER', emailVerified: false } };
  assert.equal((await send(preview, heic())).status, 403);
  assert.deepEqual(asked, []);
});

// A browser that can draw only the pictures named.
const browser = (t, draws) => {
  const made = [];
  t.mock.method(URL, 'createObjectURL', (blob) => (made.push(blob), `blob:${made.length}`));
  const revoked = [];
  t.mock.method(URL, 'revokeObjectURL', (url) => revoked.push(url));
  globalThis.Image = class extends EventTarget {
    setAttribute() {}
    set src(url) { queueMicrotask(() => this.dispatchEvent(new Event(draws(made[url.slice(5) - 1]) ? 'load' : 'error'))); }
  };
  t.after(() => delete globalThis.Image);
  return { made, revoked };
};

test('a photo the browser can draw is cropped as it is, with no request', async (t) => {
  const file = heic();
  const { made } = browser(t, () => true);
  assert.equal(await pictureToCrop(file), 'blob:1');
  assert.deepEqual([made, asked], [[file], []]);
});

test('one it can’t is swapped for the preview', async (t) => {
  const file = heic();
  const { revoked } = browser(t, (blob) => blob !== file);
  assert.equal(await pictureToCrop(file), 'blob:2');
  assert.deepEqual([asked.map((a) => a.url), revoked], [['/api/profile/photo/preview'], ['blob:1']]);
});

test('no preview: the reason, not a blank cropper', async (t) => {
  browser(t, () => false);
  answer = () => Response.json({ error: 'Too many attempts. Please wait a minute and try again.' }, { status: 429 });
  await assert.rejects(pictureToCrop(heic()), /Too many attempts/);
});
