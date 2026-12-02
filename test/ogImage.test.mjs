import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isPngOrJpeg } from '../lib/og.js';

const bytes = (...b) => new Uint8Array([...b, 0, 0, 0, 0, 0, 0, 0, 0]).buffer;

test('share-card covers must be PNG or JPEG (Satori can’t draw WebP)', () => {
  assert.equal(isPngOrJpeg(bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)), true);
  assert.equal(isPngOrJpeg(bytes(0xff, 0xd8, 0xff, 0xe0)), true);
  assert.equal(isPngOrJpeg(bytes(0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50)), false);
  assert.equal(isPngOrJpeg(new ArrayBuffer(0)), false);
  assert.equal(isPngOrJpeg(null), false);
});
