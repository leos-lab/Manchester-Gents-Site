// Closing a sheet after a wait (src/lib/closeSheet.js): "back" acts on whatever
// is showing, so only the sheet that's still there and in front may ask for it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { closeSheet } from '../src/lib/closeSheet.js';

test('goes back only while the sheet is still mounted and in front', () => {
  for (const [mounted, focused, expected] of [
    [true, true, 1],
    [true, false, 0],
    [false, true, 0],
    [false, false, 0]
  ]) {
    let backs = 0;
    closeSheet({ mounted, isFocused: () => focused, back: () => (backs += 1) });
    assert.equal(backs, expected, `mounted ${mounted}, focused ${focused}`);
  }
});
