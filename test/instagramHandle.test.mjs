// Unit tests for lib/instagramHandle.js (npm run test:unit): the stand-in
// handle for members without Instagram.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildFallbackHandle, generateFallbackHandle, isFallbackHandle } from '../lib/instagramHandle.js';

test('stand-ins start noinsta_ and use the first usable name', () => {
  assert.match(buildFallbackHandle('Jamie', 'Smith'), /^noinsta_jamie[0-9a-f]{6}$/);
  assert.match(buildFallbackHandle('', 'O’Brien'), /^noinsta_obrien[0-9a-f]{6}$/);
  assert.match(buildFallbackHandle(null, null), /^noinsta_member[0-9a-f]{6}$/);
  assert.equal(isFallbackHandle('noinsta_jamie123abc'), true);
  assert.equal(isFallbackHandle('jamie.smith'), false);
  assert.equal(isFallbackHandle(null), false);
});

test('a taken stand-in is tried again', async () => {
  let calls = 0;
  const handle = await generateFallbackHandle('Jamie', 'Smith', async () => ++calls < 3);
  assert.equal(calls, 3);
  assert.ok(isFallbackHandle(handle));
  await assert.rejects(() => generateFallbackHandle('Jamie', 'Smith', async () => true));
});
