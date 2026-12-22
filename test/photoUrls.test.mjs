import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cdnPhoto, cdnPhotoUrl, photoIdOf, samePhoto, thumbPhotoUrl } from '../lib/photoUrls.js';
import { ogImageCandidates } from '../lib/og.js';

const on = { cdn: 'https://cdn.pinstripehq.com', api: 'https://api.pinstripehq.com' };
const direct = (v) => `https://api.pinstripehq.com/api/photos/abc123/file${v ? `?v=${v}&f=webp` : ''}`;
const cdn = (v) => `https://cdn.pinstripehq.com/photos/abc123/${v}.webp`;

test('a saved photo address moves to the CDN at the same size', () => {
  for (const size of ['thumb', 'medium', 'display']) assert.equal(cdnPhotoUrl(direct(size), on), cdn(size));
  assert.equal(cdnPhotoUrl(direct(), on), cdn('display'), 'an original is shown at 2048px');
  assert.equal(cdnPhotoUrl(cdn('medium'), on), cdn('medium'));
});

test('anything else is left alone', () => {
  for (const url of [
    'https://example.com/api/photos/abc123/file?v=medium',
    'https://api.pinstripehq.com/api/member-photos/abc123/file?t=secret',
    'https://res.cloudinary.com/x/y.jpg',
    'not a url',
    '',
    null
  ]) {
    assert.equal(cdnPhotoUrl(url, on), url);
  }
  assert.equal(cdnPhotoUrl(direct('medium'), { ...on, cdn: '' }), direct('medium'), 'no CDN set');
});

test('a home page photo: src and every size in srcSet, the rest kept', () => {
  const saved = { id: 'abc123', src: direct('medium'), srcSet: `${direct('medium')} 1080w, ${direct('display')} 2048w`, width: 2048 };
  assert.deepEqual(cdnPhoto(saved, on), { id: 'abc123', src: cdn('medium'), srcSet: `${cdn('medium')} 1080w, ${cdn('display')} 2048w`, width: 2048 });
  assert.equal(cdnPhoto(null, on), null);
  assert.deepEqual(cdnPhoto({ src: direct('thumb') }, on), { src: cdn('thumb') });
});

test('a small cover asks for the small photo, from either address', () => {
  assert.equal(thumbPhotoUrl(cdn('display')), cdn('thumb'));
  assert.equal(thumbPhotoUrl(direct('medium')), direct('thumb'));
  assert.equal(thumbPhotoUrl('https://example.com/photo.jpg'), 'https://example.com/photo.jpg');
  assert.equal(thumbPhotoUrl(null), null);
});

test('the chosen cover is found again whichever address was saved', () => {
  assert.equal(photoIdOf(direct('medium')), 'abc123');
  assert.equal(samePhoto(direct(), cdn('medium')), true);
  assert.equal(samePhoto(cdn('medium'), 'https://cdn.pinstripehq.com/photos/other1/medium.webp'), false);
  assert.equal(samePhoto('https://example.com/a.jpg', 'https://example.com/b.jpg'), false, 'two addresses with no id');
  assert.equal(samePhoto(null, null), false);
});

test('a share card falls back from a CDN WebP to the original', () => {
  assert.deepEqual(ogImageCandidates(new URL(cdn('medium'))), [cdn('medium'), 'https://cdn.pinstripehq.com/photos/abc123/original']);
});
