// Unit tests for src/lib/fit.js: sizes worked out from the space there is.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { coverStart, halfColumn, sheetSides, symbolSize } from '../src/lib/fit.js';

test('a sheet ignores the Duo’s side rail, but not the camera on a phone held sideways', () => {
  assert.deepEqual(sheetSides({ height: 669, right: 84 }), { left: 0, right: 0 }); // open
  assert.deepEqual(sheetSides({ height: 678, left: 84 }), { left: 0, right: 0 }); // closed
  assert.deepEqual(sheetSides({ height: 402, left: 62, right: 62 }), { left: 62, right: 62 });
});

test('an icon is drawn at its own size at every text size', () => {
  for (const fontScale of [0.85, 1, 1.3, 2]) assert.ok(Math.abs(symbolSize(24, fontScale) * fontScale - 24) < 1e-9);
  assert.equal(symbolSize(24, undefined), 24);
  assert.equal(symbolSize(24, 0), 24);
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
