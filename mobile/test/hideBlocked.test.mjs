import { test } from 'node:test';
import assert from 'node:assert/strict';
import { hideBlocked } from '../src/lib/hideBlocked.js';

const from = (id, sender, replyTo) => ({ id, sender: sender && { id: sender }, ...(replyTo && { replyTo }) });

test('their messages go, and their words in replies are hidden', () => {
  const list = [
    from('1', 'bertie'),
    from('2', 'alfie', { id: '1', sender: { id: 'bertie' }, text: 'hello', imageUrl: 'x' }),
    from('3', 'alfie', { id: '2', sender: { id: 'alfie' }, text: 'mine' }),
    from('4', null)
  ];
  const shown = hideBlocked(list, 'bertie');
  assert.deepEqual(shown.map((m) => m.id), ['2', '3', '4']);
  assert.deepEqual(shown[0].replyTo, { id: '1', sender: { id: 'bertie' }, text: null, imageUrl: null, blocked: true });
  assert.equal(shown[1], list[2]);
});

test('nothing of theirs: the same list', () => {
  const list = [from('1', 'alfie'), from('2', null)];
  assert.equal(hideBlocked(list, 'bertie'), list);
});
