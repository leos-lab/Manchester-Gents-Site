// The words in the middle of a one-line field (src/lib/oneLine.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { oneLine } from '../src/lib/oneLine.js';

test('a line height goes, and the box stays tall enough to tap', () => {
  const style = oneLine({ fontSize: 16, lineHeight: 23, paddingVertical: 12 });
  assert.equal('lineHeight' in style, false);
  assert.deepEqual([style.fontSize, style.paddingVertical, style.minHeight, style.textAlignVertical], [16, 12, 44, 'center']);
});

test("a field's own height wins", () => {
  assert.equal(oneLine({ lineHeight: 23, minHeight: 60 }).minHeight, 60);
});

test('a style without one is left alone', () => {
  const style = { fontSize: 16 };
  assert.equal(oneLine(style), style);
  assert.equal(oneLine(undefined), undefined);
});
