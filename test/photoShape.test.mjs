// Unit tests for lib/photoShape.js (npm run test:unit): gallery photos whose
// listed size is on its side.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { correctedRatio, photoRatio, placePhotos } from '../lib/photoShape.js';

const sideways = { id: 'a', width: 4032, height: 3024 }; // shows as 3024×4032

test('photoRatio: the listed size until the picture has loaded, then its own', () => {
  assert.equal(photoRatio(sideways), 4032 / 3024);
  assert.equal(photoRatio(sideways, new Map([['a', 0.75]])), 0.75);
  assert.equal(photoRatio({ id: 'b', width: null, height: null }), 0.8);
  assert.equal(photoRatio({ id: 'b', width: 0, height: 100 }), 0.8);
});

test('correctedRatio: only when the listed shape is wrong', () => {
  assert.equal(correctedRatio(sideways, 300, 400), 0.75);
  // A 400px thumbnail of a right-way-round photo, a pixel out from rounding.
  assert.equal(correctedRatio({ id: 'b', width: 3024, height: 4032 }, 301, 400), null);
  assert.equal(correctedRatio({ id: 'c', width: null, height: null }, 400, 300), 400 / 300);
  assert.equal(correctedRatio(sideways, 0, 0), null);
});

test('placePhotos: shortest column first, no overlaps', () => {
  const photos = Array.from({ length: 7 }, (_, i) => ({ id: `p${i}`, width: i % 2 ? 4 : 3, height: i % 2 ? 3 : 4 }));
  const places = placePhotos(photos, 3);
  assert.deepEqual([places.get('p0').column, places.get('p1').column, places.get('p2').column], [1, 2, 3]);
  assert.equal(places.get('p3').column, 2); // the landscape one left column 2 shortest
  for (const column of [1, 2, 3]) {
    let next = 1;
    for (const p of photos.map((q) => places.get(q.id)).filter((q) => q.column === column)) {
      assert.equal(p.row, next);
      next += p.span;
    }
  }
});

test('placePhotos: a corrected shape gets its own height, and only later photos move', () => {
  const photos = Array.from({ length: 6 }, (_, i) => ({ id: `p${i}`, width: 3, height: 4 }));
  photos.splice(3, 0, sideways);
  const before = placePhotos(photos, 3);
  const after = placePhotos(photos, 3, new Map([['a', 0.75]]));
  assert.equal(before.get('a').span, 75);
  assert.equal(after.get('a').span, 133);
  for (const id of ['p0', 'p1', 'p2']) assert.deepEqual(after.get(id), before.get(id));
});
