// ensureGallery (lib/pinstripeMedia.js): a night's gallery is made by the
// website's server, with its token; a photo service that's down or slow never
// stops the page.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { load } from './helpers/site.mjs';

process.env.PINSTRIPE_API_URL = 'https://photos.invalid';
process.env.PINSTRIPE_MANAGEMENT_TOKEN = 'test-token';
const { ensureGallery } = await load('lib/pinstripeMedia.js');

test('asks for the gallery with the token, the name and the day', async (t) => {
  const calls = [];
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    calls.push({ url: new URL(url), auth: init.headers.Authorization });
    return Response.json({ success: true, data: { photos: [], total: 0 } });
  });
  assert.equal(await ensureGallery('2027spring', { title: 'Spring & Co', date: new Date('2027-03-20T19:00:00Z') }), true);
  const [{ url, auth }] = calls;
  assert.equal(url.pathname, '/api/sites/manchestergents/events/2027spring/photos');
  assert.equal(auth, 'Bearer test-token');
  assert.deepEqual(
    ['createIfMissing', 'eventTitle', 'eventDate'].map((key) => url.searchParams.get(key)),
    ['true', 'Spring & Co', '2027-03-20']
  );
  await ensureGallery('2027spring', { title: 'Spring & Co', date: new Date('2027-03-20T19:00:00Z') });
  assert.equal(calls.length, 1, 'ready: not asked again for a while');
  await ensureGallery('2027spring', { title: 'Spring', date: new Date('2027-03-20T19:00:00Z') });
  assert.equal(calls.length, 2, 'renamed: asked straight away');
});

test('no answer, or a refusal: false, never an error', async (t) => {
  t.mock.method(console, 'warn', () => {});
  t.mock.method(globalThis, 'fetch', async () => {
    throw new Error('down');
  });
  assert.equal(await ensureGallery('2027spring', { title: 'Spring', date: 'not a date' }), false);
  t.mock.method(globalThis, 'fetch', async () => Response.json({ success: false, error: 'Unauthorized' }, { status: 401 }));
  assert.equal(await ensureGallery('2027spring'), false, 'and a failure is tried again');
});
