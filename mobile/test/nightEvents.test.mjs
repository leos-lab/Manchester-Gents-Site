import { test } from 'node:test';
import assert from 'node:assert/strict';
import { hidePhoto } from '../src/lib/hiddenPhotos.js';
import { notifyNightsChanged, onNightsChanged } from '../src/lib/nightEvents.js';

test('screens showing nights reload when your place at one changes, and all of them when a photo is hidden (it may be a cover)', () => {
  const told = [];
  const stop = onNightsChanged((eventId) => told.push(eventId ?? 'all'));
  notifyNightsChanged('n1');
  hidePhoto('77');
  stop();
  hidePhoto('78');
  assert.deepEqual(told, ['n1', 'all']);
});
