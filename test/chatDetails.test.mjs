// Drift guard: lib/chatDetails.js is a copy of the app's
// mobile/src/lib/chatDetails.js, whose cases are in mobile/test.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');
test('the website’s chatDetails.js is the app’s', () => {
  assert.equal(read('../lib/chatDetails.js').split('\n').slice(3).join('\n'), read('../mobile/src/lib/chatDetails.js'));
});
