// Drift guard: lib/chatWindow.js and lib/chatSearch.js are copies of the app's
// mobile/src/lib/chatWindow.js and chatSearch.js. The app's own cases
// (mobile/test/cases) run against these too. Change both files together.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as chatWindow from '../lib/chatWindow.js';
import * as chatSearch from '../lib/chatSearch.js';
import * as server from '../chat-server/src/search.js';
import { PAGE_SIZE } from '../lib/chatWindow.js';
import { chatWindowCases } from '../mobile/test/cases/chatWindow.mjs';
import { chatSearchCases } from '../mobile/test/cases/chatSearch.mjs';

test('the website files are the app files, byte for byte, under their 3-line headers', () => {
  const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');
  for (const file of ['chatWindow.js', 'chatSearch.js']) {
    assert.equal(read(`../lib/${file}`).split('\n').slice(3).join('\n'), read(`../mobile/src/lib/${file}`), file);
  }
});

test('the limits are the chat server’s', () => {
  assert.equal(chatSearch.MIN_QUERY, server.MIN_QUERY);
  assert.equal(chatSearch.MAX_QUERY, server.MAX_QUERY);
  assert.match(readFileSync(new URL('../chat-server/src/store.js', import.meta.url), 'utf8'), new RegExp(`PAGE_SIZE = ${PAGE_SIZE};`));
});

chatWindowCases(chatWindow, (title, fn) => test(`website: ${title}`, fn));
chatSearchCases(chatSearch, (title, fn) => test(`website: ${title}`, fn));
