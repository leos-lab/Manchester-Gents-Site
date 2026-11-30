// Photo curation and the share card (src/lib/curation.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MAX_FEATURED, featuredPhotos, featuredRank, shareCardPayload, toggleFeatured } from '../src/lib/curation.js';

test('featuring adds to the end; featuring again removes', () => {
  assert.deepEqual(toggleFeatured([], 'p1'), ['p1']);
  assert.deepEqual(toggleFeatured(['p1'], 'p2'), ['p1', 'p2']);
  assert.deepEqual(toggleFeatured(['p1', 'p2', 'p3'], 'p2'), ['p1', 'p3']);
});

test('no more than the website allows', () => {
  const full = Array.from({ length: MAX_FEATURED }, (_, i) => `p${i}`);
  assert.equal(toggleFeatured(full, 'extra'), full);
  assert.deepEqual(toggleFeatured(full, 'p0').length, MAX_FEATURED - 1);
});

test('featured photos in featured order, and their rank', () => {
  const photos = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];
  assert.deepEqual(featuredPhotos(photos, ['c', 'missing', 'a']).map((p) => p.id), ['c', 'a']);
  assert.equal(featuredRank(['c', 'a'], 'a'), 2);
  assert.equal(featuredRank(['c', 'a'], 'b'), 0);
});

test('share card: trimmed text, blanks go back to the defaults (null)', () => {
  assert.deepEqual(shareCardPayload({ photosOgTitle: '  The Lodge  ', photosOgSubtitle: '', photosOgDetail: '   ' }), {
    photosOgTitle: 'The Lodge',
    photosOgSubtitle: null,
    photosOgDetail: null
  });
});
