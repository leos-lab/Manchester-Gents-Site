import { test } from 'node:test';
import assert from 'node:assert/strict';
import { canMarkRead } from '../src/lib/chatPresence.js';

test('reads are marked only while the chat is on screen, the app is in front and the chat is connected', () => {
  assert.equal(canMarkRead({ focused: true, appState: 'active', status: 'ready' }), true);
  assert.equal(canMarkRead({ focused: false, appState: 'active', status: 'ready' }), false, 'another screen on top (chat info, a profile, another tab)');
  assert.equal(canMarkRead({ focused: true, appState: 'inactive', status: 'ready' }), false, 'Control Center or the app switcher');
  assert.equal(canMarkRead({ focused: true, appState: 'background', status: 'ready' }), false);
  assert.equal(canMarkRead({ focused: true, appState: 'active', status: 'offline' }), false, 'never queued to go out later');
  assert.equal(canMarkRead({ focused: true, appState: 'active', status: 'ready', noteDue: true }), false, 'the read receipts note comes first');
  assert.equal(canMarkRead({ focused: true, appState: 'active', status: 'ready', noteDue: false }), true);
});
