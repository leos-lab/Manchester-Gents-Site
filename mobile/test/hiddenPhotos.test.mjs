import { test } from 'node:test';
import assert from 'node:assert/strict';
import { hiddenPhotos, hidePhoto, onHiddenPhotos } from '../src/lib/hiddenPhotos.js';

test('a photo hidden since it was loaded: every screen showing it is told once', () => {
  let told = 0;
  const stop = onHiddenPhotos(() => (told += 1));
  const before = hiddenPhotos();
  hidePhoto(12);
  assert.ok(hiddenPhotos().has('12'));
  assert.notEqual(hiddenPhotos(), before, 'a new set, or React wouldn’t draw again');
  assert.equal(before.has('12'), false);
  const after = hiddenPhotos();
  hidePhoto('12');
  assert.equal(hiddenPhotos(), after);
  assert.equal(told, 1);
  stop();
  hidePhoto('13');
  assert.equal(told, 1);
});
