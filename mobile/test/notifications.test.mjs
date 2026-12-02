// The inbox's titles in today's words (src/lib/notificationWords.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { notificationTitle } from '../src/lib/notificationWords.js';

test('old server titles read in the app’s words', () => {
  assert.equal(notificationTitle('RSVP: E2E test event'), 'Going to E2E test event');
  assert.equal(notificationTitle('Beta request'), 'App access request');
  assert.equal(notificationTitle('Beta request from @alfie'), 'App access request from @alfie');
  assert.equal(notificationTitle('The January Social is on'), 'The January Social is on');
  assert.equal(notificationTitle(null), '');
});
