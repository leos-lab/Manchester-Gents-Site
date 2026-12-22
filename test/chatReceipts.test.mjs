// Drift guard: lib/chatReceipts.js is a copy of the app's mobile/src/lib/receipts.js.
// The app's own cases (mobile/test/receipts.test.mjs) run against both copies,
// and the website file must be the app file plus its 3-line header, so the two
// can't drift apart unnoticed. Change both files together, and copy new app
// cases here.
import { test as nodeTest } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as website from '../lib/chatReceipts.js';
import * as app from '../mobile/src/lib/receipts.js';

const IMPLEMENTATIONS = [
  ['website', website],
  ['app', app]
];

nodeTest('the website and the app export the same names', () => {
  assert.deepEqual(Object.keys(website).sort(), Object.keys(app).sort());
});

nodeTest('the website file is the app file, byte for byte, under its 3-line header', () => {
  const site = readFileSync(new URL('../lib/chatReceipts.js', import.meta.url), 'utf8');
  const original = readFileSync(new URL('../mobile/src/lib/receipts.js', import.meta.url), 'utf8');
  assert.equal(site.split('\n').slice(3).join('\n'), original);
});

for (const [where, lib] of IMPLEMENTATIONS) {
  const test = (title, fn) => nodeTest(`${where}: ${title}`, fn);
  const { latestOwnMessage, noteUpdate, readAtLabel, readWhen, receiptLine, receiptsApply } = lib;

  // Monday 21 December 2026, 10pm (London is on GMT in December).
  const NOW = new Date('2026-12-21T22:00:00Z');
  const FROM = '2026-12-01T00:00:00.000Z';
  const ME = 'alex';

  const mine = (createdAt, extra = {}) => ({ id: `m-${createdAt}`, kind: 'TEXT', createdAt, sender: { id: ME, name: 'Alex' }, body: 'Hello', ...extra });
  const read = (userId, at) => ({ userId, name: userId, photoUrl: null, at });
  const line = (overrides) =>
    receiptLine({
      message: mine('2026-12-21T21:30:00Z'),
      roomKind: 'DIRECT',
      readStates: [],
      audience: 1,
      myId: ME,
      readReceiptsFrom: FROM,
      receiptsOn: true,
      now: NOW,
      ...overrides
    });

  test('DM: read today shows the time it was read, in the house style', () => {
    assert.deepEqual(line({ readStates: [read('sam', '2026-12-21T21:41:00Z')] }), { text: 'Read 9.41pm', readers: 1 });
  });

  test('DM: not read yet says Sent', () => {
    assert.deepEqual(line({ readStates: [read('sam', '2026-12-21T21:00:00Z')] }), { text: 'Sent', readers: 0 });
    assert.deepEqual(line({ readStates: [] }), { text: 'Sent', readers: 0 });
  });

  test('DM: read yesterday', () => {
    const message = mine('2026-12-20T20:00:00Z');
    assert.equal(line({ message, readStates: [read('sam', '2026-12-20T23:10:00Z')] }).text, 'Read yesterday');
  });

  test('DM: within the last six days gives the weekday; a week ago gives the date', () => {
    // Tuesday 15 December is six days before Monday 21st.
    const tuesday = mine('2026-12-15T10:00:00Z');
    assert.equal(line({ message: tuesday, readStates: [read('sam', '2026-12-15T11:00:00Z')] }).text, 'Read Tuesday');
    // Monday 14th is seven days back: the same weekday as today, so the date.
    const monday = mine('2026-12-14T10:00:00Z');
    assert.equal(line({ message: monday, readStates: [read('sam', '2026-12-14T11:00:00Z')] }).text, 'Read 14 Dec');
  });

  test('DM: an older read gives "Read 3 Jan", with the year when it isn’t this year', () => {
    const now = new Date('2027-01-20T12:00:00Z');
    const january = mine('2027-01-03T09:00:00Z');
    assert.equal(line({ now, message: january, readStates: [read('sam', '2027-01-03T10:00:00Z')] }).text, 'Read 3 Jan');
    const december = mine('2026-12-03T09:00:00Z');
    assert.equal(line({ now, message: december, readStates: [read('sam', '2026-12-03T10:00:00Z')] }).text, 'Read 3 Dec 2026');
  });

  test('DM: days are London days (a read at 00:30 BST is today, not yesterday)', () => {
    const now = new Date('2026-07-21T10:00:00Z');
    const message = mine('2026-07-20T23:00:00Z');
    assert.equal(line({ now, message, readReceiptsFrom: '2026-07-01T00:00:00.000Z', readStates: [read('sam', '2026-07-20T23:30:00Z')] }).text, 'Read 12.30am');
  });

  test('DM: on the hour at twelve reads as a phrase', () => {
    const message = mine('2026-12-21T11:00:00Z');
    assert.equal(line({ message, readStates: [read('sam', '2026-12-21T12:00:00Z')] }).text, 'Read at midday');
  });

  test('group: "Read by 2", and "Read by everyone" once all the audience has read', () => {
    const states = [read('sam', '2026-12-21T21:50:00Z'), read('olly', '2026-12-21T21:45:00Z'), read('ben', '2026-12-21T20:00:00Z')];
    assert.deepEqual(line({ roomKind: 'GROUP', audience: 3, readStates: states }), { text: 'Read by 2', readers: 2 });
    assert.deepEqual(line({ roomKind: 'GROUP', audience: 2, readStates: states }), { text: 'Read by everyone', readers: 2 });
    assert.deepEqual(line({ roomKind: 'EVENT', audience: 2, readStates: states.slice(0, 2) }), { text: 'Read by everyone', readers: 2 });
    assert.deepEqual(line({ roomKind: 'GROUP', audience: 3, readStates: [] }), { text: 'Sent', readers: 0 });
  });

  test('community: "Seen by 42"', () => {
    const states = Array.from({ length: 42 }, (_, i) => read(`m${i}`, '2026-12-21T21:40:00Z'));
    assert.deepEqual(line({ roomKind: 'COMMUNITY', audience: null, readStates: states }), { text: 'Seen by 42', readers: 42 });
    assert.deepEqual(line({ roomKind: 'COMMUNITY', audience: null, readStates: [] }), { text: 'Sent', readers: 0 });
  });

  test('my own read is never counted', () => {
    const states = [read(ME, '2026-12-21T21:59:00Z'), read('sam', '2026-12-21T21:50:00Z')];
    assert.deepEqual(line({ roomKind: 'GROUP', audience: 2, readStates: states }), { text: 'Read by 1', readers: 1 });
    assert.deepEqual(line({ readStates: [read(ME, '2026-12-21T21:59:00Z')] }), { text: 'Sent', readers: 0 });
  });

  test('a message from before the launch time shows no receipt', () => {
    const message = mine('2026-11-30T23:59:00Z');
    assert.equal(line({ message, readStates: [read('sam', '2026-12-21T21:00:00Z')] }), null);
  });

  test('no launch time from the server (receipts not live) shows no receipt', () => {
    assert.equal(line({ readReceiptsFrom: null, readStates: [read('sam', '2026-12-21T21:41:00Z')] }), null);
    assert.equal(line({ readReceiptsFrom: undefined }), null);
  });

  test('a DM with someone blocked either way (audience 0) shows no receipt', () => {
    assert.equal(line({ audience: 0, readStates: [] }), null);
    assert.equal(line({ roomKind: 'GROUP', audience: 0 }), null);
  });

  test('only my own sent messages: not others’, unsent, deleted or system lines', () => {
    const states = [read('sam', '2026-12-21T21:41:00Z')];
    const base = mine('2026-12-21T21:30:00Z');
    assert.equal(line({ message: { ...base, sender: { id: 'sam' } }, readStates: states }), null);
    assert.equal(line({ message: { ...base, status: 'pending' }, readStates: states }), null);
    assert.equal(line({ message: { ...base, status: 'failed' }, readStates: states }), null);
    assert.equal(line({ message: { ...base, deleted: true }, readStates: states }), null);
    assert.equal(line({ message: { ...base, kind: 'SYSTEM' }, readStates: states }), null);
    assert.equal(line({ message: null }), null);
  });

  test('with my read receipts off it only says it went, never who read it', () => {
    assert.deepEqual(line({ receiptsOn: false, readStates: [read('sam', '2026-12-21T21:41:00Z')] }), { text: 'Sent', readers: 0 });
    assert.equal(line({ receiptsOn: false, readReceiptsFrom: null }), null);
  });

  test('receiptsApply: the same rules without the read states', () => {
    const message = mine('2026-12-21T21:30:00Z');
    assert.equal(receiptsApply({ message, myId: ME, readReceiptsFrom: FROM, audience: 1, receiptsOn: true }), true);
    assert.equal(receiptsApply({ message, myId: ME, readReceiptsFrom: null, audience: 1, receiptsOn: true }), false);
    assert.equal(receiptsApply({ message, myId: ME, readReceiptsFrom: FROM, audience: 0, receiptsOn: true }), false);
    assert.equal(receiptsApply({ message, myId: ME, readReceiptsFrom: FROM, audience: null, receiptsOn: false }), false);
  });

  test('latestOwnMessage: the newest of mine that was sent, skipping unsent, deleted and system lines', () => {
    const messages = [
      mine('2026-12-21T20:00:00Z', { id: 'a' }),
      { id: 'b', kind: 'TEXT', createdAt: '2026-12-21T20:10:00Z', sender: { id: 'sam' } },
      mine('2026-12-21T20:20:00Z', { id: 'c' }),
      mine('2026-12-21T20:30:00Z', { id: 'd', deleted: true }),
      { id: 'e', kind: 'SYSTEM', createdAt: '2026-12-21T20:40:00Z', sender: { id: ME } },
      mine('2026-12-21T20:50:00Z', { id: 'pending:1', status: 'pending' }),
      mine('2026-12-21T20:55:00Z', { id: 'pending:2', status: 'failed' })
    ];
    assert.equal(latestOwnMessage(messages, ME).id, 'c');
    assert.equal(latestOwnMessage(messages.slice(1, 2), ME), null);
    assert.equal(latestOwnMessage([], ME), null);
    assert.equal(latestOwnMessage(messages, null), null);
  });

  test('readWhen and readAtLabel (Message info rows)', () => {
    assert.equal(readWhen('2026-12-21T09:05:00Z', NOW), '9.05am');
    assert.equal(readWhen('2026-12-21T00:00:00Z', NOW), 'at midnight');
    assert.equal(readWhen('nonsense', NOW), null);
    assert.equal(readAtLabel('2026-12-21T21:41:00Z', NOW), 'Today, 9.41pm');
    assert.equal(readAtLabel('2026-12-20T21:41:00Z', NOW), 'Yesterday, 9.41pm');
    assert.equal(readAtLabel('2026-12-15T08:00:00Z', NOW), 'Tuesday, 8am');
    assert.equal(readAtLabel('2026-12-14T08:00:00Z', NOW), '14 Dec, 8am');
    assert.equal(readAtLabel('2025-12-14T08:00:00Z', NOW), '14 Dec 2025, 8am');
    assert.equal(readAtLabel(null, NOW), '');
  });

  test('community: audience null still counts readers ("Seen by 3")', () => {
    const states = [read('a', '2026-12-21T21:40:00Z'), read('b', '2026-12-21T21:41:00Z'), read('c', '2026-12-21T21:42:00Z')];
    assert.deepEqual(line({ roomKind: 'COMMUNITY', audience: null, readStates: states }), { text: 'Seen by 3', readers: 3 });
  });

  test('a read with no time (hidden) is never counted', () => {
    assert.deepEqual(line({ readStates: [read('sam', null)] }), { text: 'Sent', readers: 0 });
    const states = [read('sam', null), read('olly', '2026-12-21T21:45:00Z')];
    assert.deepEqual(line({ roomKind: 'GROUP', audience: 2, readStates: states }), { text: 'Read by 1', readers: 1 });
  });

  test('noteUpdate: the note sends read receipts only when the member changed the switch', () => {
    // Untouched: only the note, so a choice made on another device stands.
    assert.deepEqual(noteUpdate({ touched: false, chosen: true, current: false }), { readReceiptsNoteSeen: true });
    assert.deepEqual(noteUpdate({ touched: false, chosen: true, current: true }), { readReceiptsNoteSeen: true });
    // Touched, and different from the latest known setting.
    assert.deepEqual(noteUpdate({ touched: true, chosen: false, current: true }), { readReceipts: false, readReceiptsNoteSeen: true });
    // Touched, but already what the server has (switched back, or the same
    // choice made elsewhere): nothing to change.
    assert.deepEqual(noteUpdate({ touched: true, chosen: true, current: true }), { readReceiptsNoteSeen: true });
    assert.deepEqual(noteUpdate({ touched: true, chosen: false, current: false }), { readReceiptsNoteSeen: true });
    // No known setting: a touched switch is sent.
    assert.deepEqual(noteUpdate({ touched: true, chosen: false, current: undefined }), { readReceipts: false, readReceiptsNoteSeen: true });
  });
}
