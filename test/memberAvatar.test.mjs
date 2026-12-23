// A reference photo used as a profile photo (npm run test:unit): crops saved as
// see-through circles would get black corners, so the original is used instead.
import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { cookie, db, load, reset } from './helpers/site.mjs';

process.env.PINSTRIPE_API_URL = 'https://photos.example';
process.env.PINSTRIPE_MANAGEMENT_TOKEN = 'made-up';
const { POST } = await load('app/api/v1/me/avatar/from-reference/route.js');

let types; // what Pinstripe has: photo id → content type
let uploaded;
const idIn = (url) => String(url).match(/member-photos\/([^/]+)\/file/)?.[1];
globalThis.fetch = async (url, init = {}) => {
  const id = idIn(url);
  if (id) return types[id] ? new Response(`bytes of ${id}`, { headers: { 'content-type': types[id] } }) : new Response('', { status: 404 });
  if (init.method === 'POST') {
    const file = init.body.get('file');
    uploaded.push({ kind: init.body.get('kind'), type: file.type, bytes: await file.text() });
    return Response.json({ data: { id: 'new', url: 'https://cdn.example/new.jpg' } });
  }
  throw new Error(`Unexpected request to ${url}`);
};

const me = (photos) => db.user.create({ data: { id: 'me', email: 'me@example.com', firstName: 'Mo', emailVerifiedAt: new Date(), ...photos } });
const use = () => POST(new Request('https://www.manchestergents.com/api/v1/me/avatar/from-reference', { method: 'POST' }));

beforeEach(() => {
  reset();
  uploaded = [];
  cookie.session = { user: { id: 'me', role: 'MEMBER', emailVerified: true } };
});

test('a see-through circle: the original goes instead', async () => {
  types = { crop: 'image/png', whole: 'image/jpeg' };
  await me({ profilePhotoUrl: 'pinstripe:crop', profilePhotoOriginalUrl: 'pinstripe:whole' });
  const res = await use();
  assert.equal(res.status, 200);
  assert.deepEqual(uploaded, [{ kind: 'avatar', type: 'image/jpeg', bytes: 'bytes of whole' }]);
  assert.equal((await db.user.findUnique({ where: { id: 'me' } })).avatarPhotoId, 'new');
});

test('it doesn’t wait for the unused crop to stop downloading', { timeout: 2000 }, async (t) => {
  // Next keeps a second copy of each download, so stopping one can take a minute.
  types = { crop: 'image/png', whole: 'image/jpeg' };
  await me({ profilePhotoUrl: 'pinstripe:crop', profilePhotoOriginalUrl: 'pinstripe:whole' });
  const plain = globalThis.fetch;
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    const res = await plain(url, init);
    if (idIn(url) === 'crop') res.body.cancel = () => new Promise(() => {});
    return res;
  });
  assert.equal((await use()).status, 200);
});

test('a square crop goes as it is', async () => {
  types = { crop: 'image/jpeg', whole: 'image/jpeg' };
  await me({ profilePhotoUrl: 'pinstripe:crop', profilePhotoOriginalUrl: 'pinstripe:whole' });
  assert.equal((await use()).status, 200);
  assert.equal(uploaded[0].bytes, 'bytes of crop');
});

test('a circle with no other original, or one that can’t be read, still goes', async () => {
  types = { crop: 'image/png' };
  await me({ profilePhotoUrl: 'pinstripe:crop', profilePhotoOriginalUrl: 'pinstripe:gone' });
  assert.equal((await use()).status, 200);
  await db.user.update({ where: { id: 'me' }, data: { profilePhotoOriginalUrl: 'pinstripe:crop' } });
  assert.equal((await use()).status, 200);
  await db.user.update({ where: { id: 'me' }, data: { profilePhotoOriginalUrl: null } });
  assert.equal((await use()).status, 200);
  assert.deepEqual(uploaded.map((u) => u.bytes), Array(3).fill('bytes of crop'));
});

test('the photo can’t be read: it says so, and nothing changes', async () => {
  types = {};
  await me({ profilePhotoUrl: 'pinstripe:crop', profilePhotoOriginalUrl: 'pinstripe:whole' });
  const res = await use();
  assert.equal(res.status, 502);
  assert.equal(uploaded.length, 0);
});
