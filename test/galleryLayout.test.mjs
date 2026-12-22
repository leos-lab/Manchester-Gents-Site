// Unit tests for components/ui/galleryLayout.js (npm run test:unit): photo
// grids without holes.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fillsRows, galleryLayout } from '../components/ui/galleryLayout.js';

test('fillsRows: dense placement with and without gaps', () => {
  assert.equal(fillsRows([1, 1, 1, 1, 1, 1], 6), true);
  assert.equal(fillsRows([2, 1, 1, 1, 1, 2, 1, 1, 1], 6), false); // the old 9-photo grid
  assert.equal(fillsRows([2, 1, 1, 1, 1, 1, 1, 1, 1], 6), true);
});

test('galleryLayout: every count fills whole rows on a wide screen and a phone', () => {
  for (const columns of [6, 4]) {
    for (let n = 1; n <= 18; n += 1) {
      const layout = galleryLayout(n, columns);
      const { count, big } = layout;
      assert.ok(count <= n && count > 0);
      const sizes = Array.from({ length: count }, (_, i) => (big.has(i) ? 2 : 1));
      assert.equal(fillsRows(sizes, layout.columns || columns), true, `${n} in ${columns}`);
      assert.equal(fillsRows(sizes, layout.phoneColumns || 3), true, `${n} on a phone`);
    }
  }
  // Nine photos: one big and eight small (two full rows of six).
  assert.equal(galleryLayout(9, 6).count, 9);
  assert.deepEqual([...galleryLayout(9, 6).big], [0]);
});
