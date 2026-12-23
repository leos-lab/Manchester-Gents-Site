// The members wall's photo-less tiles show two letters, so they read as
// different people (src/lib/format.js wallInitials, H2).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { wallInitials } from '../src/lib/format.js';

test('two letters for a tile without a photo', () => {
  assert.equal(wallInitials({ name: 'Alex Rand' }), 'AR');
  assert.equal(wallInitials({ name: 'Alex', wallName: '@dapperdave78' }), 'Da');
  assert.equal(wallInitials({ name: 'Alex', wallName: 'Alex, joined Nov 2026' }), 'Al');
  assert.equal(wallInitials({ name: '…', wallName: 'A member' }), 'AM');
  assert.equal(wallInitials({}), 'MG');
});
