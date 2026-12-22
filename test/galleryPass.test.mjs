// Gallery passes (lib/galleryPass.js): what one says, who the website gives one
// to, and that its server and its pages send them to the photo service.
import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { appToken, call, cookie, db, load, reset } from './helpers/site.mjs';
import { photoService } from '../mobile/test/cases/passFetch.mjs';

const TOKEN = 'example-management-token';
process.env.NEXT_PUBLIC_PINSTRIPE_API_URL = 'https://photos.invalid';
process.env.PINSTRIPE_MANAGEMENT_TOKEN = TOKEN;
const { galleryPass, signGalleryPass } = await load('lib/galleryPass.js');

// The same example is in Pinstripe-API test/gallery-pass.test.mjs: made here,
// checked there. If one changes, so must the other.
const EXAMPLE =
  'eyJ2IjoxLCJzaXRlIjoibWFuY2hlc3RlcmdlbnRzIiwiZXZlbnQiOiIyMDI2c3ByaW5nIiwidXBsb2FkIjp0cnVlLCJleHAiOjQxMDI0NDQ4MDAwMDB9.dA54QU6UJZH6JTjCnZct4TPqnRlihsytwF1FpnboiSQ';

const HOUR = 60 * 60 * 1000;
const claims = (pass) => {
  const [payload, sig] = pass.split('.');
  const key = crypto.createHmac('sha256', TOKEN).update('gallery-pass-v1').digest();
  assert.equal(sig, crypto.createHmac('sha256', key).update(payload).digest('base64url'), 'signed by us');
  return JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
};
const opens = (pass) => {
  const { site, event, upload } = claims(pass);
  return [site, event, upload];
};

const night = {
  id: 'night1', slug: 'whisky-night', title: 'Whisky night', subtitle: null, description: null, location: 'The Lodge', startTime: new Date(Date.now() - 30 * HOUR),
  endTime: null, signupDeadline: null, capacity: null, coverImageUrl: null, coverFocus: null, featuredPhotoIds: ['p1'], galleryUrl: null,
  chatEnabled: true, published: true, isTest: false, createdAt: new Date(0), _count: { attendees: 0 }
};
const draft = { ...night, id: 'draft1', slug: 'draft-night', published: false };
const nights = [night, draft];
const empty = { findUnique: async () => null, findFirst: async () => null, findMany: async () => [], count: async () => 0 };
for (const name of ['homeContent', 'photoNoticeConfig', 'comingSoonConfig', 'photo', 'notification', 'eventSignup']) db[name] ??= empty;
const find = async ({ where }) => nights.find((n) => (where.id || where.slug ? n.id === where.id || n.slug === where.slug : true) && (where.published === undefined || n.published === where.published)) || null;
db.event = { ...empty, findUnique: find, findFirst: find, findMany: async () => [night] };

let sent;
let me;
beforeEach(async (t) => {
  reset();
  sent = [];
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    sent.push({ url: String(url), auth: init?.headers?.Authorization || null });
    return Response.json({ success: true, data: { total: 1, photos: [{ id: 'p1', assets: [{ provider: 'local', mediumUrl: '/p1.webp' }] }] } });
  });
  me = await db.user.create({ data: { email: 'a@example.com', firstName: 'Alfie', instagramHandle: 'alfie', emailVerifiedAt: new Date() } });
});
const signIn = (role = 'MEMBER', emailVerified = true) => {
  cookie.session = { user: { id: me.id, role, firstName: 'Alfie', emailVerified } };
};
const gallery = async (path, id, { query = '', token } = {}) => {
  const { GET } = await load(path);
  return call(GET, { method: 'GET', token, params: { eventId: id }, url: `https://www.manchestergents.com/api/x${query}` });
};
const memberRoute = 'app/api/v1/events/[eventId]/gallery/route.js';
const adminRoute = 'app/api/v1/admin/events/[eventId]/gallery-pass/route.js';

test('the example pass the photo service checks is what we sign', () => {
  assert.equal(signGalleryPass({ site: 'manchestergents', event: '2026spring', upload: true, exp: 4102444800000 }, TOKEN), EXAMPLE);
});

test('a pass lasts 12 to 13 hours, is the same all hour, and is read-only unless asked', () => {
  const start = Date.UTC(2027, 0, 1, 20);
  for (const now of [start, start + 1, start + HOUR - 1]) {
    const { v, exp, upload } = claims(galleryPass('spring', { now }));
    assert.deepEqual([v, exp, upload], [1, start + 13 * HOUR, false]);
    assert.equal(galleryPass('spring', { now }), galleryPass('spring', { now: start }));
  }
  assert.equal(claims(galleryPass('spring', { upload: true })).upload, true);
  assert.equal(galleryPass(null), null);
});

test('no management token (a developer’s copy): no pass, and nothing breaks', () => {
  delete process.env.PINSTRIPE_MANAGEMENT_TOKEN;
  try {
    assert.equal(galleryPass('spring'), null);
  } finally {
    process.env.PINSTRIPE_MANAGEMENT_TOKEN = TOKEN;
  }
});

test('a night’s gallery: a pass to see and add photos, for a member who’s confirmed their email', async () => {
  assert.equal((await gallery(memberRoute, night.id)).status, 401, 'signed out');
  signIn('MEMBER', false);
  const unconfirmed = await gallery(memberRoute, night.id);
  assert.deepEqual([unconfirmed.status, unconfirmed.json.code, unconfirmed.json.gallery], [403, 'email_unverified', undefined]);
  signIn();
  const { json } = await gallery(memberRoute, night.id);
  assert.deepEqual(opens(json.gallery.pass), ['manchestergents', 'whisky-night', true]);
  assert.equal(json.gallery.eventId, night.id, 'where the app asks for the next one');
  assert.equal((await gallery(memberRoute, draft.id)).status, 404, 'a draft');
  assert.equal((await gallery(memberRoute, night.id, { query: '?assets=1' })).status, 403, 'promo photos');
  cookie.session = null;
  const app = await gallery(memberRoute, night.id, { token: await appToken(me) });
  assert.equal(app.json.gallery.pass, json.gallery.pass, 'the same in the app');
});

test('promo photos and drafts: admins only', async () => {
  assert.equal((await gallery(adminRoute, night.id)).status, 401);
  signIn();
  assert.equal((await gallery(adminRoute, night.id)).status, 403);
  signIn('ADMIN');
  assert.deepEqual(opens((await gallery(memberRoute, night.id, { query: '?assets=1' })).json.gallery.pass), ['manchestergents', 'whisky-night-assets', true]);
  assert.deepEqual(opens((await gallery(adminRoute, draft.id)).json.gallery.pass), ['manchestergents', 'draft-night', false]);
  assert.deepEqual(opens((await gallery(adminRoute, draft.id, { query: '?assets=1' })).json.gallery.pass), ['manchestergents', 'draft-night-assets', true]);
  assert.equal((await gallery(adminRoute, 'nope')).status, 404);
  signIn('ADMIN', false);
  assert.deepEqual(opens((await gallery(adminRoute, draft.id, { query: '?assets=1' })).json.gallery.pass), ['manchestergents', 'draft-night-assets', false], 'no uploads until their email is confirmed');
});

test('the cover picker’s galleries each come with a pass', async () => {
  const earlier = { ...night, id: 'night0', slug: 'gin-night' };
  const { findMany } = db.event;
  db.event.findMany = async () => [earlier];
  try {
    signIn('ADMIN');
    const { GET } = await load('app/api/v1/admin/cover-options/route.js');
    const { json } = await call(GET, { method: 'GET', url: `https://www.manchestergents.com/api/x?eventId=${night.id}` });
    assert.deepEqual(opens(json.thisNight.galleryPass), ['manchestergents', 'whisky-night', false]);
    assert.deepEqual(opens(json.thisNight.assetsPass), ['manchestergents', 'whisky-night-assets', true]);
    assert.deepEqual(json.venueNights.map((n) => opens(n.galleryPass)), [['manchestergents', 'gin-night', false]]);
  } finally {
    db.event.findMany = findMany;
  }
});

// Every pass a page hands to its components, which is what reaches the browser.
function passesIn(tree) {
  const seen = new WeakSet();
  const text = JSON.stringify(tree, (key, value) => {
    if (key === '_owner' || key === '_store') return undefined;
    if (value && typeof value === 'object') {
      if (seen.has(value)) return undefined;
      seen.add(value);
    }
    return value;
  });
  assert.ok(!text.includes(TOKEN), 'the management token stays on the server');
  return [...new Set(text.match(/eyJ[\w-]+\.[\w-]{43}/g) || [])].map(opens);
}
const page = async (path) => passesIn(await (await load(path)).default({ params: Promise.resolve({ slug: night.slug }), searchParams: Promise.resolve({}) }));

test('pages: the gallery has its pass; the home page has them for an admin’s photo picker only', async () => {
  signIn();
  assert.deepEqual(await page('app/events/[slug]/photos/page.js'), [['manchestergents', 'whisky-night', true]]);
  assert.deepEqual(await page('app/page.js'), []);
  assert.deepEqual(await page('app/events/[slug]/page.js'), []);
  cookie.session = null;
  assert.deepEqual(await page('app/page.js'), []);
  await assert.rejects(page('app/events/[slug]/photos/page.js'), /redirect to \/login/);
  signIn('ADMIN');
  assert.deepEqual(await page('app/page.js'), [['manchestergents', 'whisky-night', false]]);
  assert.deepEqual(await page('app/admin/photos/page.js'), [['manchestergents', 'whisky-night', false]]);
});

test('our server’s own requests carry a read-only pass, in a header', async () => {
  const { getGalleryHighlights } = await load('lib/galleryHighlights.js');
  const { nightPhotoCount } = await load('lib/memberNights.js');
  const { galleryPhotos } = await load('app/events/_lib/nights.js');
  assert.equal((await getGalleryHighlights(night)).length, 1);
  assert.equal(await nightPhotoCount(night), 1);
  assert.equal((await galleryPhotos(night)).total, 1);
  assert.equal(sent.length, 3);
  for (const { url, auth } of sent) {
    assert.deepEqual(opens(auth.replace('Bearer ', '')), ['manchestergents', 'whisky-night', false]);
    assert.doesNotMatch(url, /eyJ/);
  }
});

test('on Cloudflare, listings are kept by address: a new pass still finds them', async () => {
  const kept = new Map();
  globalThis.caches = { default: { match: async (r) => kept.get(r.url)?.clone(), put: async (r, res) => void kept.set(r.url, res) } };
  try {
    const { cachedGalleryJson } = await load('lib/pinstripeFetch.js');
    const url = 'https://photos.invalid/api/sites/mg/events/kept/photos';
    await cachedGalleryJson(url, { pass: 'one' });
    assert.equal((await cachedGalleryJson(url, { pass: 'two' })).data.total, 1);
    assert.deepEqual(sent.map((s) => s.auth), ['Bearer one']);
    assert.deepEqual([...kept.keys()], [url]);
  } finally {
    delete globalThis.caches;
  }
});

test('an admin page left open: a new pass from our server, then the photos and the upload', async (t) => {
  const { fetchGallery, uploadToGallery } = await load('components/admin/gallery.js');
  const good = new Set(['new']);
  const seen = photoService(t, good);
  const photos = globalThis.fetch;
  const asked = [];
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    if (!String(url).startsWith('/api/')) {
      const res = await photos(url, init);
      if (!res.ok) return res;
      return Response.json({ success: true, data: /upload-token/.test(url) ? { token: 'upload' } : { photos: [{ id: 'p1', assets: [{ provider: 'local', mediumUrl: '/p1.webp' }] }] } });
    }
    asked.push(url);
    return Response.json({ gallery: { pass: 'new' } });
  });
  const access = { pass: 'old', eventId: 'night1', assets: true };
  assert.equal((await fetchGallery('https://photos.invalid', 'mg', 'x-assets', access)).length, 1);
  assert.deepEqual(asked, ['/api/v1/admin/events/night1/gallery-pass?assets=1']);
  good.add('upload'); // the one-off upload token goes with the files, not the pass
  await uploadToGallery('https://photos.invalid', 'mg', 'x-assets', [new File(['x'], 'x.jpg', { type: 'image/jpeg' })], 'Alfie', 'night1', 'old');
  assert.deepEqual(seen.map((s) => s.auth), ['Bearer old', 'Bearer new', 'Bearer new', 'Bearer upload']);
  assert.equal(asked.length, 1);

  // Signed out since: words, not a code.
  good.clear();
  t.mock.method(globalThis, 'fetch', async (url, init) => (String(url).startsWith('/api/') ? Response.json({ error: 'Not signed in.' }, { status: 401 }) : photos(url, init)));
  await assert.rejects(fetchGallery('https://photos.invalid', 'mg', 'other', { eventId: 'night1' }), /Sign in again/);
});
