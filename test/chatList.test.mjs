// Drift guard: lib/chatList.js is a copy of the app's
// mobile/src/lib/chatList.js, under a 3-line header. Change both together.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as chatList from '../lib/chatList.js';
import { chatListCases } from '../mobile/test/cases/chatList.mjs';

test('lib/chatList.js is the app’s file, byte for byte, under its header', () => {
  const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');
  assert.equal(read('../lib/chatList.js').split('\n').slice(3).join('\n'), read('../mobile/src/lib/chatList.js'));
});

chatListCases(chatList, (title, fn) => test(`website: ${title}`, fn));
