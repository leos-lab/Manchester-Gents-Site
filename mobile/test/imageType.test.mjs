// src/lib/imageType.js: saved photos keep their real type (PNG, GIF…).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fileExtension, imageExtension, isTextReply } from '../src/lib/imageType.js';

const bytes = (...parts) => Uint8Array.from(parts.flatMap((p) => (typeof p === 'string' ? [...p].map((c) => c.charCodeAt(0)) : p)));

test('pictures are told apart by their first bytes', () => {
  assert.equal(imageExtension(bytes([0xff, 0xd8, 0xff, 0xe0], 'JFIF')), 'jpg');
  assert.equal(imageExtension(bytes([0x89], 'PNG', [0x0d, 0x0a, 0x1a, 0x0a])), 'png');
  assert.equal(imageExtension(bytes('GIF89a')), 'gif');
  assert.equal(imageExtension(bytes('RIFF', [0, 0, 0, 0], 'WEBPVP8 ')), 'webp');
  assert.equal(imageExtension(bytes([0, 0, 0, 0x18], 'ftypheic')), 'heic');
  assert.equal(imageExtension(bytes([0, 0, 0, 0x1c], 'ftypavif')), 'avif');
});

test('an error page or an empty file is not a picture', () => {
  assert.equal(imageExtension(bytes('<!DOCTYPE html>')), null);
  assert.equal(imageExtension(bytes('{"error":"x"}')), null);
  assert.equal(imageExtension(new Uint8Array(0)), null);
  assert.equal(imageExtension(null), null);
});

test('file name extensions', () => {
  assert.equal(fileExtension('IMG_0042.PNG'), 'png');
  assert.equal(fileExtension('photo.jpeg'), 'jpg');
  assert.equal(fileExtension('no-extension'), null);
  assert.equal(fileExtension(null), null);
});

test('a page or JSON reply is spotted', () => {
  assert.equal(isTextReply(bytes('  <html>')), true);
  assert.equal(isTextReply(bytes('{"error":"x"}')), true);
  assert.equal(isTextReply(bytes([0xff, 0xd8, 0xff])), false);
  assert.equal(isTextReply(new Uint8Array(0)), false);
});
