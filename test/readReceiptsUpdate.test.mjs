import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readReceiptsUpdate } from '../lib/readReceiptsUpdate.js';

const now = new Date('2026-12-21T21:00:00Z');

test('switching read receipts on records when, so reads from while they were off stay hidden', () => {
  assert.deepEqual(readReceiptsUpdate({ readReceipts: false }, { readReceipts: true }, now), { readReceipts: true, readReceiptsOnAt: now });
});

test('switching them off, or sending the same value, records no time', () => {
  assert.deepEqual(readReceiptsUpdate({ readReceipts: true }, { readReceipts: false }, now), { readReceipts: false });
  assert.deepEqual(readReceiptsUpdate({ readReceipts: true }, { readReceipts: true }, now), {}, 'already on: earlier reads keep counting');
  assert.deepEqual(readReceiptsUpdate({ readReceipts: false }, { readReceipts: false }, now), {});
  assert.deepEqual(readReceiptsUpdate({ readReceipts: true }, {}, now), {});
});

test('the one-time note is marked seen once', () => {
  assert.deepEqual(readReceiptsUpdate({ readReceiptsNoteSeenAt: null }, { readReceiptsNoteSeen: true }, now), { readReceiptsNoteSeenAt: now });
  assert.deepEqual(readReceiptsUpdate({ readReceiptsNoteSeenAt: new Date('2026-12-20') }, { readReceiptsNoteSeen: true }, now), {});
});

test('the note and the switch together, as the note’s Done button sends them', () => {
  assert.deepEqual(readReceiptsUpdate({ readReceipts: true, readReceiptsNoteSeenAt: null }, { readReceipts: false, readReceiptsNoteSeen: true }, now), {
    readReceipts: false,
    readReceiptsNoteSeenAt: now
  });
});
