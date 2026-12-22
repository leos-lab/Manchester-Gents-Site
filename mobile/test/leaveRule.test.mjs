// Unit tests for src/lib/leaveRule.js: closing a form while it's saving.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { leaveRule, STUCK_AFTER } from '../src/lib/leaveRule.js';

test('nothing under way: asks about the unsaved changes', () => {
  assert.equal(leaveRule({ busy: false, since: 0, now: 5 }), 'ask');
});

test('a save under way is waited for, then can be left', () => {
  assert.equal(leaveRule({ busy: true, since: 1000, now: 1000 }), 'ignore');
  assert.equal(leaveRule({ busy: true, since: 1000, now: 999 + STUCK_AFTER }), 'ignore');
  assert.equal(leaveRule({ busy: true, since: 1000, now: 1000 + STUCK_AFTER }), 'slow');
});

test('a failed save asks again straight away', () => {
  assert.equal(leaveRule({ busy: false, since: 1000, now: 1001 }), 'ask');
});
