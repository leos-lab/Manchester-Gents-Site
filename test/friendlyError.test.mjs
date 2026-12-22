import { test } from 'node:test';
import assert from 'node:assert/strict';
import { friendlyError, OFFLINE, DIDNT_SAVE } from '../lib/friendlyError.js';

test('our own messages pass through', () => {
  assert.equal(friendlyError(new Error('Add a first name.')), 'Add a first name.');
  assert.equal(friendlyError('That night is full.'), 'That night is full.');
});

test('validator text never reaches the screen', () => {
  assert.equal(friendlyError(new Error('Expected string, received null')), DIDNT_SAVE);
  assert.equal(friendlyError('Required'), DIDNT_SAVE);
  assert.equal(friendlyError('String must contain at least 1 character(s)'), DIDNT_SAVE);
  assert.equal(friendlyError('Invalid email'), DIDNT_SAVE);
  assert.equal(friendlyError('Unexpected token < in JSON at position 0'), DIDNT_SAVE);
  assert.equal(friendlyError(new Error('Cannot read properties of undefined (reading \'id\')')), DIDNT_SAVE);
  assert.equal(friendlyError(''), DIDNT_SAVE);
  assert.equal(friendlyError(null, 'Couldn’t load the photos.'), 'Couldn’t load the photos.');
});

test('network failures say to check the connection', () => {
  assert.equal(friendlyError(new TypeError('Failed to fetch')), OFFLINE);
  assert.equal(friendlyError(new TypeError('Load failed')), OFFLINE);
  assert.equal(friendlyError(new TypeError('NetworkError when attempting to fetch resource.')), OFFLINE);
});
