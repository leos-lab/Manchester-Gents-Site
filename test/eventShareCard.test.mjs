// The picture and words a link to a night shows in WhatsApp, iMessage and the
// like: the night's own card (its name, one line, date | place).
import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { renderToStaticMarkup } from 'react-dom/server';
import { call, cookie, db, load, reset } from './helpers/site.mjs';
import { shareCardColours, shareCardText } from '../lib/shareCard.js';

const winter = {
  id: 'n1', slug: '2027-winter-event', title: 'Back to Business', subtitle: 'Sharp suits and strong drinks', description: null,
  location: 'The Lodge, Manchester', startTime: new Date('2027-02-20T19:00:00Z'), coverImageUrl: null, coverFocus: null,
  featuredPhotoIds: [], galleryUrl: null, backgroundColor: null, photosOgTitle: null, photosOgSubtitle: null, photosOgDetail: null, published: true, isTest: false
};
let night;
let fetched;

beforeEach(() => {
  reset();
  night = { ...winter };
  fetched = [];
  db.event = {
    findUnique: async ({ where }) => (where.slug === night.slug && (where.published === undefined || where.published === night.published) ? night : null),
    findMany: async () => []
  };
  globalThis.fetch = async (url) => {
    fetched.push(String(url));
    return Response.json({ success: true, data: { total: 1, photos: [{ id: 'members-only', assets: [{ provider: 'local', mediumUrl: '/members-only.webp' }] }] } });
  };
});

const props = () => ({ params: Promise.resolve({ slug: night.slug }) });
async function card() {
  const response = await (await load('app/events/[slug]/opengraph-image.js')).default(props());
  return { html: renderToStaticMarkup(response.element), cache: response.headers.get('cache-control') };
}

test('shareCardText: name, one line, date | place', () => {
  assert.deepEqual(shareCardText(winter), {
    title: 'Back to Business',
    subtitle: 'Sharp suits and strong drinks',
    detail: 'Saturday 20 February 2027 | The Lodge, Manchester'
  });
});

test('shareCardText: standard words where the night has none, the admin’s words where they wrote some', () => {
  assert.deepEqual(shareCardText({ title: 'Hot Gent Summer', subtitle: '', location: null, startTime: winter.startTime }), {
    title: 'Hot Gent Summer',
    subtitle: 'A quarterly suited social in Manchester',
    detail: 'Saturday 20 February 2027 | Manchester'
  });
  assert.deepEqual(shareCardText({ ...winter, photosOgTitle: 'A', photosOgSubtitle: 'B', photosOgDetail: 'C' }), { title: 'A', subtitle: 'B', detail: 'C' });
});

test('shareCardText: the date is London’s, not the server’s', () => {
  // 00:30 on 25 July in London is still the 24th in UTC.
  assert.match(shareCardText({ ...winter, startTime: '2027-07-24T23:30:00Z' }).detail, /^Sunday 25 July 2027 \|/);
});

test('a link to a night uses that night’s card', async () => {
  const { generateMetadata } = await load('app/events/[slug]/page.js');
  const meta = await generateMetadata(props());
  for (const { images } of [meta.openGraph, meta.twitter]) {
    assert.deepEqual(images, [{ url: '/events/2027-winter-event/opengraph-image', width: 1200, height: 630, alt: 'Back to Business | Manchester Gents' }]);
  }
  assert.equal(meta.openGraph.description, 'Sharp suits and strong drinks');
});

test('the card has the night’s words and is kept for an hour', async () => {
  const { html, cache } = await card();
  for (const words of ['Back to Business', 'Sharp suits and strong drinks', 'Saturday 20 February 2027 | The Lodge, Manchester']) assert.ok(html.includes(words), words);
  assert.match(cache, /public/);
});

for (const [kind, flags] of [['draft', { published: false }], ['test night', { isTest: true }], ['draft test night', { published: false, isTest: true }]]) {
  test(`a ${kind}: admins see its card, everyone else the club’s, and neither is kept`, async () => {
    Object.assign(night, flags);
    for (const user of [null, { id: 'm', role: 'MEMBER' }, { id: 'a', role: 'ADMIN' }]) {
      cookie.session = user && { user: { ...user, emailVerified: true } };
      const { html, cache } = await card();
      assert.equal(html.includes('Back to Business'), user?.role === 'ADMIN', user?.role || 'signed out');
      assert.equal(cache, 'private, no-store');
    }
  });
}

test('the card never uses a photo from the members’ gallery', async () => {
  night.startTime = new Date('2025-02-20T19:00:00Z');
  night.featuredPhotoIds = ['members-only'];
  await card();
  assert.deepEqual(fetched, []);
});

test('a cover from the photo service is kept for minutes, and one that’s been hidden isn’t drawn', async () => {
  night.coverImageUrl = 'https://cdn.invalid/photos/p1/display.webp';
  globalThis.fetch = async (url) => { fetched.push(String(url)); return new Response(new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0]), { headers: { 'Content-Type': 'image/jpeg' } }); };
  assert.equal((await card()).cache, 'public, max-age=300, s-maxage=300');
  assert.equal(fetched.length, 1);
  await db.heldPhoto.create({ data: { imageUrl: 'gallery:p1', kind: 'GALLERY' } });
  await card();
  assert.equal(fetched.length, 1);
});

test('no cover: a plain background, never another night’s photo', async () => {
  let looked = 0;
  db.event.findMany = async () => { looked += 1; return [{ ...winter, id: 'old', title: 'Last one', startTime: new Date('2026-10-24T19:00:00Z'), coverImageUrl: 'https://photos.invalid/old.jpg' }]; };
  const { html } = await card();
  assert.deepEqual([fetched, looked], [[], 0]);
  assert.match(html, /linear-gradient/);
});

test('no cover and a colour chosen: that colour, solid', async () => {
  night.backgroundColor = '#5a1020';
  const { html } = await card();
  assert.match(html, /background:#5a1020/);
  assert.doesNotMatch(html, /linear-gradient/);
});

test('with a cover, the photo is the background whatever the colour', async () => {
  Object.assign(night, { coverImageUrl: 'https://photos.invalid/own.jpg', backgroundColor: '#5a1020' });
  globalThis.fetch = async (url) => { fetched.push(String(url)); return new Response(new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0]), { headers: { 'Content-Type': 'image/jpeg' } }); };
  const { html } = await card();
  assert.deepEqual(fetched, ['https://photos.invalid/own.jpg']);
  assert.doesNotMatch(html, /#5a1020/);
});

test('shareCardColours: words and logo stay readable on any colour', () => {
  assert.deepEqual(shareCardColours('#5a1020'), { background: '#5a1020', text: '#f7f4ed', logo: '#ffd460' });
  assert.deepEqual(shareCardColours('#ffffff'), { background: '#ffffff', text: '#0b1523', logo: '#0b1523' });
  assert.deepEqual(shareCardColours('#ffd460'), { background: '#ffd460', text: '#0b1523', logo: '#0b1523' });
  // Nothing chosen, or not a colour: the club's navy.
  for (const none of [null, '', 'red; x', '#fff']) assert.equal(shareCardColours(none), null);
});

test('saving the card: a colour is a colour, or none; the app’s save leaves it alone', async () => {
  const { PATCH } = await load('app/api/events/[eventId]/og/route.js');
  const saved = [];
  db.event.update = async ({ data }) => { saved.push(data); return data; };
  const save = (body) => call(PATCH, { method: 'PATCH', body, params: { eventId: 'n1' } });
  assert.equal((await save({ backgroundColor: '#5a1020' })).status, 401);
  cookie.admin = { user: { id: 'a', role: 'ADMIN' } };
  assert.equal((await save({ backgroundColor: 'url(https://x)' })).status, 400);
  assert.equal((await save({ backgroundColor: '#5A1020' })).status, 200);
  assert.equal((await save({ backgroundColor: null })).status, 200);
  assert.equal((await save({ photosOgTitle: 'Hi' })).status, 200);
  assert.deepEqual(saved, [{ backgroundColor: '#5A1020' }, { backgroundColor: null }, { photosOgTitle: 'Hi' }]);
});
