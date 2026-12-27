// The app's gallery requests (src/lib/gallery.js and the cover picker's
// coverPhotos.js): the pass goes with them, and one that has run out is
// replaced from our server. Runs in plain Node: a loader hook swaps the Expo
// modules for stubs and adds the .js extensions Metro doesn't need.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';

const hooks = `
const STUBS = {
  '../config': 'export const API_URL = "https://mg.test";',
  './filePart': 'export const filePart = () => "file"; export const uploadFile = null;',
  './appStats': 'export const appStatsHeader = () => null;',
  'expo-file-system': 'export const Directory = null, File = null, Paths = {};',
  'expo-media-library': 'export default null;'
};
export async function resolve(specifier, context, next) {
  if (STUBS[specifier]) return { url: 'data:text/javascript,' + encodeURIComponent(STUBS[specifier]), shortCircuit: true };
  return next(specifier.startsWith('.') && !/\\.m?js$/.test(specifier) ? specifier + '.js' : specifier, context);
}`;
register(`data:text/javascript,${encodeURIComponent(hooks)}`, import.meta.url);

const { firstPhotoCover, loadPhotos, uploadPhotos } = await import('../src/lib/gallery.js');
const { hidePhoto } = await import('../src/lib/hiddenPhotos.js');
const { loadCoverPhotos } = await import('../src/components/admin/coverPhotos.js');

const PHOTO = { id: 'p1', assets: [{ provider: 'local', url: '/o', thumbUrl: '/t', mediumUrl: '/m', displayUrl: '/d' }] };

// The photo service (which takes the passes in `good`) and our server, which
// answers with `ours[path]`.
function servers(t, good, ours = {}) {
  const log = [];
  t.mock.method(globalThis, 'fetch', async (address, init = {}) => {
    const url = new URL(address);
    const auth = init.headers?.Authorization?.replace('Bearer ', '') || null;
    log.push(`${url.pathname}${url.host === 'mg.test' ? url.search : ''} ${url.host === 'mg.test' ? '' : auth}`.trim());
    if (url.host === 'mg.test') return Response.json(ours[url.pathname] || { error: 'Not here.' }, { status: ours[url.pathname] ? 200 : 404 });
    if (good && !good.has(auth)) return Response.json({ success: false, error: 'Members only', code: 'gallery_pass_required' }, { status: 401 });
    const data = url.pathname.endsWith('upload-token') ? { token: 'upload' } : url.pathname.endsWith('bulk-upload') ? { succeeded: [PHOTO], failed: [] } : { photos: [PHOTO], total: 1 };
    return Response.json({ success: true, data });
  });
  return log;
}
const gallery = (more) => ({ apiBase: 'https://photos.test', siteSlug: 'mg', eventSlug: 'night', eventId: 'n1', eventTitle: 'Night', eventDate: '2027-01-01', assets: false, ...more });
const LIST = '/api/sites/mg/events/night/photos';

test('a gallery left open: a new pass once, then photos and uploads work', async (t) => {
  const log = servers(t, new Set(['new', 'upload']), { '/api/v1/events/n1/gallery': { gallery: { pass: 'new' } } });
  const g = gallery({ pass: 'old' });
  assert.equal((await loadPhotos(g)).photos.length, 1);
  assert.equal((await uploadPhotos(g, [{ uri: 'file://x.jpg' }], undefined, 'Alfie')).succeeded.length, 1);
  assert.deepEqual(log, [`${LIST} old`, '/api/v1/events/n1/gallery', `${LIST} new`, '/api/public/upload-token new', `${LIST}/bulk-upload upload`]);
});

test('an older website sends no pass: asked without one, as before', async (t) => {
  const log = servers(t, null);
  assert.equal((await loadPhotos(gallery())).photos.length, 1);
  assert.deepEqual(log, [`${LIST} null`]);
});

test('no new pass to be had: our server’s words', async (t) => {
  servers(t, new Set());
  await assert.rejects(loadPhotos(gallery({ pass: 'old' })), { message: 'Not here.' });
});

test('the cover picker: each gallery with its own pass, and the promo gallery’s renewed as an admin', async (t) => {
  const options = {
    apiBase: 'https://photos.test',
    siteSlug: 'mg',
    thisNight: { id: 'n1', title: 'Night', gallerySlug: 'night', galleryPass: 'a', assetsSlug: 'night-assets', assetsPass: 'b' },
    venueNights: [{ id: 'n0', title: 'Before', gallerySlug: 'before', galleryPass: 'c', coverImageUrl: null }]
  };
  const good = new Set(['a', 'b', 'c', 'upload']);
  const ours = { '/api/v1/admin/cover-options': options, '/api/v1/admin/events/n1/gallery-pass': { gallery: { pass: 'b2' } } };
  const log = servers(t, good, ours);
  const { photos, promoGallery } = await loadCoverPhotos({ eventId: 'n1', title: 'Night', location: 'The Lodge', startTime: '2027-01-01T19:00:00Z' });
  assert.deepEqual([photos.night.length, photos.venue.length, photos.promo.length], [1, 1, 1]);
  assert.deepEqual(log.slice(1).sort(), ['/api/sites/mg/events/before/photos c', '/api/sites/mg/events/night-assets/photos b', `${LIST} a`]);
  log.length = 0;
  good.delete('b');
  good.add('b2');
  await uploadPhotos(promoGallery, [{ uri: 'file://x.jpg' }]);
  assert.deepEqual(log, ['/api/public/upload-token b', '/api/v1/admin/events/n1/gallery-pass?assets=1', '/api/public/upload-token b2', '/api/sites/mg/events/night-assets/photos/bulk-upload upload']);
});

test('a night’s first photo is asked for again after a few minutes, or once a photo is hidden', async (t) => {
  t.mock.timers.enable({ apis: ['Date'] });
  const log = servers(t, null);
  let asked = 0;
  const night = async () => ((asked += 1), { gallery: gallery() });
  await firstPhotoCover('n1', night);
  await firstPhotoCover('n1', night);
  assert.equal(asked, 1);
  t.mock.timers.tick(5 * 60_000);
  await firstPhotoCover('n1', night);
  assert.equal(asked, 2);
  hidePhoto('p1');
  await firstPhotoCover('n1', night);
  assert.equal(asked, 3);
  assert.equal(log.length, 3);
});
