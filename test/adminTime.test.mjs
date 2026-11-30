import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fromLondonInputs, toLondonInputs, londonDateLabel, ago } from '../lib/adminTime.js';

test('London form values round-trip in winter and summer', () => {
  assert.equal(fromLondonInputs('2027-01-16', '19:00'), '2027-01-16T19:00:00.000Z');
  assert.equal(fromLondonInputs('2027-06-17', '19:30'), '2027-06-17T18:30:00.000Z');
  assert.deepEqual(toLondonInputs('2027-06-17T18:30:00.000Z'), { date: '2027-06-17', time: '19:30' });
  assert.equal(fromLondonInputs('', '19:00'), null);
});

test('dates in words', () => {
  const now = new Date('2027-01-10T12:00:00Z');
  assert.equal(londonDateLabel('2027-01-16T19:00:00Z', now), 'Saturday 16 January');
  assert.equal(londonDateLabel('2026-12-12T19:00:00Z', now), 'Saturday 12 December 2026');
  assert.equal(ago('2027-01-10T10:00:00Z', now), 'two hours ago');
  assert.equal(ago('2027-01-09T10:00:00Z', now), 'yesterday');
});
