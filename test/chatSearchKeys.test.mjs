import { test } from 'node:test';
import assert from 'node:assert/strict';
import { arrowTo, isMac, isSearchKey, nextResult } from '../lib/chatSearchKeys.js';

const key = (k, mods = {}) => ({ key: k, altKey: false, shiftKey: false, ctrlKey: false, metaKey: false, ...mods });

test('⌘F on a Mac, Ctrl-F elsewhere', () => {
  assert.equal(isSearchKey(key('f', { metaKey: true }), true), true);
  assert.equal(isSearchKey(key('F', { ctrlKey: true }), false), true, 'caps lock');
  assert.equal(isSearchKey(key('f', { ctrlKey: true }), true), false, 'moves the cursor on a Mac');
  assert.equal(isSearchKey(key('f', { metaKey: true }), false), false);
  assert.equal(isSearchKey(key('f'), true), false);
  assert.equal(isSearchKey(key('f', { metaKey: true, shiftKey: true }), true), false);
  assert.equal(isSearchKey(key('g', { ctrlKey: true }), false), false);
});

test('which kind of keyboard', () => {
  assert.equal(isMac({ platform: 'MacIntel' }), true);
  assert.equal(isMac({ platform: 'iPad' }), true);
  assert.equal(isMac({ userAgentData: { platform: 'macOS' }, platform: '' }), true);
  assert.equal(isMac({ platform: 'Win32' }), false);
  assert.equal(isMac(undefined), false);
});

test('arrows go from the field through the results and back, and stop at the last', () => {
  assert.equal(arrowTo('ArrowDown', -1, 3), 0);
  assert.equal(arrowTo('ArrowDown', 1, 3), 2);
  assert.equal(arrowTo('ArrowDown', 2, 3), 2);
  assert.equal(arrowTo('ArrowDown', -1, 0), null, 'nothing to go to');
  assert.equal(arrowTo('ArrowUp', 1, 3), 0);
  assert.equal(arrowTo('ArrowUp', 0, 3), -1);
  assert.equal(arrowTo('ArrowUp', -1, 3), null, 'the field keeps it');
  assert.equal(arrowTo('Enter', 0, 3), null);
});

test('Enter in the field: the newest, then back through them', () => {
  const results = [{ id: 'c' }, { id: 'b' }];
  assert.equal(nextResult(results, null).id, 'c');
  assert.equal(nextResult(results, 'c').id, 'b');
  assert.equal(nextResult(results, 'b'), null);
  assert.equal(nextResult(results, 'gone').id, 'c');
  assert.equal(nextResult([], null), null);
});
