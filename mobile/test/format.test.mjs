// The notification inbox's time or date (src/lib/format.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { guidelinesAccepted, guidelinesAgreed, inboxTime } from '../src/lib/format.js';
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

test('when they agreed to the community guidelines: the latest, and the first if that was another day', () => {
  const first = '2025-11-01T10:00:00Z';
  const latest = '2027-01-02T10:00:00Z';
  assert.equal(guidelinesAgreed({ termsSignedAt: first, guidelinesAgreedAt: latest }), 'You agreed to them on 2 January 2027, and first on 1 November 2025.');
  assert.equal(guidelinesAgreed({ termsSignedAt: latest, guidelinesAgreedAt: latest }), 'You agreed to them on 2 January 2027.');
  assert.equal(guidelinesAgreed({ termsSignedAt: first }), 'You agreed to them on 1 November 2025.', 'a website from before');
  assert.equal(guidelinesAgreed({}), 'You’ve agreed to them.');
  assert.equal(guidelinesAccepted({ termsAgreed: true, termsSignedAt: first, guidelinesAgreedAt: latest }), 'Accepted 2 January 2027');
  assert.equal(guidelinesAccepted({ termsAgreed: false, termsSignedAt: first }), 'Accepted earlier ones on 1 November 2025, not the latest');
  assert.equal(guidelinesAccepted({ termsAgreed: false }), 'Not accepted yet');
  assert.equal(guidelinesAccepted({ termsAgreed: true }), 'Accepted', 'a website from before');
});
