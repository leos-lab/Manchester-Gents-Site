// The notification inbox's time or date (src/lib/format.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { inboxTime } from '../src/lib/format.js';
import { dayLabel } from '../src/lib/dayGroups.js';

test('a row shows its date when the heading above it isn’t one day (Duo 3)', () => {
  const now = new Date('2027-01-20T12:00:00Z');
  const at = (iso) => [dayLabel(iso, { now, timeZone: 'Europe/London' }), inboxTime(iso, now)];
  assert.deepEqual(at('2027-01-20T08:05:00Z'), ['Today', '8.05am']);
  assert.deepEqual(at('2027-01-14T19:00:00Z'), ['Thursday', '7pm']);
  assert.deepEqual(at('2027-01-13T19:00:00Z'), ['Over a week ago', '13 Jan']);
  assert.deepEqual(at('2026-12-25T19:00:00Z'), ['Over a week ago', '25 Dec 2026']);
  assert.deepEqual(at('2026-11-02T19:00:00Z'), ['November 2026', '2 Nov 2026']);
  assert.equal(inboxTime('nonsense', now), '');
});
