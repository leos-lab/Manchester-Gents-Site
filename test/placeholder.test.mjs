// Unit tests for components/night/placeholder.js (npm run test:unit).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { placeholderVariant, placeholderVariants, PLACEHOLDER_VARIANTS } from '../components/night/placeholder.js';

test('the same seed always gets the same placeholder', () => {
  assert.equal(placeholderVariant('abc'), placeholderVariant('abc'));
  assert.ok(PLACEHOLDER_VARIANTS.includes(placeholderVariant('cmabc123')));
});

test('a row of tiles never repeats a placeholder within the spread', () => {
  // Seeds that all hash to the same placeholder.
  const target = placeholderVariant('seed-0');
  const same = [];
  for (let i = 0; same.length < 11; i += 1) if (placeholderVariant(`seed-${i}`) === target) same.push(`seed-${i}`);
  const out = placeholderVariants(same, 3);
  assert.equal(out.length, 11);
  for (let i = 0; i < out.length; i += 1) {
    assert.ok(!out.slice(Math.max(0, i - 3), i).includes(out[i]), `tile ${i} repeats a neighbour`);
  }
  assert.deepEqual(placeholderVariants(same, 3), out);
});
