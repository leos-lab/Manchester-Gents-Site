// Drift guard: lib/chatBigEmoji.js is a copy of the app's mobile/src/lib/bigEmoji.js
// under a 3-line header. Both run the app's cases (mobile/test/cases/bigEmoji.mjs).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as website from '../lib/chatBigEmoji.js';
import { bigEmojiCases } from '../mobile/test/cases/bigEmoji.mjs';

test('the website file is the app file, byte for byte, under its 3-line header', () => {
  const site = readFileSync(new URL('../lib/chatBigEmoji.js', import.meta.url), 'utf8');
  const original = readFileSync(new URL('../mobile/src/lib/bigEmoji.js', import.meta.url), 'utf8');
  assert.equal(site.split('\n').slice(3).join('\n'), original);
});

bigEmojiCases(test, website);
