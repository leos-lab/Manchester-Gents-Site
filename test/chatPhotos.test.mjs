import test from 'node:test';
import assert from 'node:assert/strict';
import * as web from '../lib/chatPhotos.js';
import * as app from '../mobile/src/lib/chatPhotos.js';

test('photos: night and community chats only, the same in the app', () => {
  for (const { canSendPhotos } of [web, app]) {
    assert.deepEqual(['EVENT', 'COMMUNITY', 'DIRECT', 'GROUP', undefined].map(canSendPhotos), [true, true, false, false, false]);
  }
  assert.equal(app.PHOTOS_OFF_TITLE, web.PHOTOS_OFF_TITLE);
  assert.equal(app.PHOTOS_OFF_TEXT, web.PHOTOS_OFF_TEXT);
});
