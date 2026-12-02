import { test } from 'node:test';
import assert from 'node:assert/strict';
import { signInReason, nightSlugFrom } from '../lib/signInReason.js';

test('says why, from where sign-in sends you next', () => {
  assert.equal(signInReason('/events/2026autumn/photos', '2026 Autumn Event'), 'Sign in to see the photos from 2026 Autumn Event.');
  assert.equal(signInReason('/events/2026autumn/photos'), 'Sign in to see the photos.');
  assert.equal(signInReason('/members?show=new'), 'Sign in to see the members.');
  assert.equal(signInReason('/chat/abc'), 'Sign in to see your chats.');
  assert.equal(signInReason('/dashboard'), 'Sign in to carry on.');
  assert.equal(signInReason('/'), null);
  assert.equal(signInReason(''), null);
});

test('finds the night in the path', () => {
  assert.equal(nightSlugFrom('/events/2026autumn/photos'), '2026autumn');
  assert.equal(nightSlugFrom('/members'), null);
});
