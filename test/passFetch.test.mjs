// Drift guard: lib/passFetch.js is a copy of the app's
// mobile/src/lib/passFetch.js. The app's own cases (mobile/test/cases) run
// against it too. Change both files together.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as passFetch from '../lib/passFetch.js';
import { passFetchCases } from '../mobile/test/cases/passFetch.mjs';

test('the website file is the app file, byte for byte, under its 3-line header', () => {
  const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');
  assert.equal(read('../lib/passFetch.js').split('\n').slice(3).join('\n'), read('../mobile/src/lib/passFetch.js'));
});

passFetchCases(passFetch, (title, fn) => test(`website: ${title}`, fn));
