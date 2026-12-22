import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chatRows } from '../src/lib/chatRows.js';

const m = (id, from, at, extra) => ({ id, sender: { id: from }, kind: 'TEXT', body: id, createdAt: `2026-01-${at}:00.000Z`, ...extra });

test('newest first, the name above a run and the time under it, a divider above each day', () => {
  const rows = chatRows([m('a', 'x', '05T10:00'), m('b', 'x', '05T10:02'), m('c', 'y', '05T10:03'), m('d', 'y', '06T10:00')]);
  assert.deepEqual(
    rows.map((r) => (r.type === 'day' ? 'day' : `${r.key}${r.showSender ? ' name' : ''}${r.showTime ? ' time' : ''}`)),
    ['d name time', 'day', 'c name time', 'b time', 'a name', 'day']
  );
});

test('a gap of more than five minutes starts a new run; announcements stand alone', () => {
  const rows = chatRows([m('a', 'x', '05T10:00'), m('b', 'x', '05T10:06'), m('c', 'x', '05T10:07', { kind: 'ANNOUNCEMENT' })]);
  assert.ok(rows.filter((r) => r.type === 'message').every((r) => r.showSender && r.showTime));
});

test('a deleted message keeps its place in the run', () => {
  const rows = chatRows([m('a', 'x', '05T10:00'), m('b', 'x', '05T10:01', { deleted: true, body: null }), m('c', 'x', '05T10:02')]);
  assert.deepEqual(rows.filter((r) => r.type === 'message').map((r) => r.key), ['c', 'b', 'a']);
});

test('a message keeps its row from sending to sent', () => {
  const at = '05T10:00';
  const keys = (list) => chatRows(list).map((r) => r.key);
  assert.deepEqual(keys([m('pending:c1', 'x', at, { clientId: 'c1' })]), keys([m('real', 'x', at, { clientId: 'c1' })]));
});
