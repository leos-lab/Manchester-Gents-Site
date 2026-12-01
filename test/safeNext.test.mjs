import { test } from 'node:test';
import assert from 'node:assert/strict';
import { safeNext, redirectTarget } from '../lib/safeNext.js';

test('safeNext keeps paths on this site', () => {
  assert.equal(safeNext('/events/a-night?x=1#y'), '/events/a-night?x=1#y');
  assert.equal(safeNext('/'), '/');
});

test('safeNext refuses other sites and tricks', () => {
  for (const bad of ['//evil.example/x', '/\\evil.example', 'https://evil.example', 'evil', '/x\u0000y', '/a\\b', '', null, 42]) {
    assert.equal(safeNext(bad), '/', String(bad));
  }
});

test('redirectTarget picks the first parameter, safely', () => {
  assert.equal(redirectTarget({ redirect: '/a', from: '/b' }), '/a');
  assert.equal(redirectTarget({ callbackUrl: '//evil.example' }), '/');
  assert.equal(redirectTarget({ next: '/photos' }), '/photos');
  assert.equal(redirectTarget({}), '/');
});
