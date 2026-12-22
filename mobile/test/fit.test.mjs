// Unit tests for src/lib/fit.js: sizes worked out from the space there is.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { coverStart, halfColumn, sheetSides } from '../src/lib/fit.js';
import { photoType } from '../src/lib/photoType.js';

test('a sheet drops the side inset only where it floats clear of the rail', () => {
  assert.deepEqual(sheetSides({ width: 951, height: 669, right: 84 }), { left: 0, right: 0 }); // open Duo
  assert.deepEqual(sheetSides({ width: 951, height: 669, left: 84 }), { left: 0, right: 0 });
});

test('a sheet keeps the side inset where it reaches the window’s edges', () => {
  assert.deepEqual(sheetSides({ width: 466, height: 678, right: 84 }), { left: 0, right: 84 }); // closed Duo
  assert.deepEqual(sheetSides({ width: 466, height: 678, left: 84 }), { left: 84, right: 0 });
  assert.deepEqual(sheetSides({ width: 669, height: 951, right: 84 }), { left: 0, right: 84 }); // no room beside it
  assert.deepEqual(sheetSides({ width: 874, height: 402, left: 62, right: 62 }), { left: 62, right: 62 }); // phone held sideways
  assert.deepEqual(sheetSides({ width: 402, height: 874 }), { left: 0, right: 0 });
});

test('a shared photo is sent with its own type', () => {
  assert.equal(photoType('file:///cache/mg-share/2026-autumn-1.jpg'), 'image/jpeg');
  assert.equal(photoType('file:///cache/a.b/photo.PNG'), 'image/png');
  assert.equal(photoType('file:///cache/photo.webp?x=1'), 'image/webp');
  assert.equal(photoType('file:///cache/photo'), 'image/jpeg');
});

test('a cover’s words line up with the centred column under it', () => {
  const column = 764; // 720 plus a 22pt gutter each side
  assert.equal(coverStart({ width: 951, pad: 40, column, columnPad: 22 }), 93 + 22);
  assert.equal(coverStart({ width: 951, left: 84, pad: 40, column, columnPad: 22 }), 84 + 93 + 22);
  // No room to spare: the cover's own padding.
  assert.equal(coverStart({ width: 402, pad: 22, column, columnPad: 22 }), 22);
  assert.equal(coverStart({ width: 780, pad: 40, column, columnPad: 22 }), 40);
});

test('two columns and their gap fit inside the padding', () => {
  const width = 867;
  const column = halfColumn({ width, padding: 16, gap: 24 });
  assert.ok(column * 2 + 24 + 32 <= width);
  assert.ok(column * 2 + 24 + 32 > width - 2);
  assert.equal(halfColumn({ width: 20, padding: 16, gap: 24 }), 0);
});
