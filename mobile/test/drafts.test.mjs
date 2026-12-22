import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { clearDrafts, getDraft, getEdit, hasDrafts, restoreMode, setDraft, setEdit, setMode } from '../src/lib/drafts.js';

const draft = (text) => ({ text, mentions: [] });
const message = { id: 'm1', body: 'See you at eight' };
const edit = { kind: 'edit', message };
beforeEach(clearDrafts);

test('an edit survives the chat closing and opening again (folding an iPhone Duo)', () => {
  setDraft('r1', draft('Half a thought'));
  setMode('r1', edit);
  setEdit('r1', 'm1', draft('See you at nine'));
  // The other copy of the chat opens.
  assert.deepEqual(restoreMode('r1', [message]), edit);
  assert.equal(getEdit('r1', 'm1').text, 'See you at nine');
  assert.equal(getDraft('r1').text, 'Half a thought', 'the message being written is still there, apart');
  assert.equal(restoreMode('r2', [message]), null, 'only in its own chat');
});

test('saved or cancelled, the edit is gone', () => {
  setMode('r1', edit);
  setEdit('r1', 'm1', draft('See you at nine'));
  assert.equal(hasDrafts(), true, 'an urgent update waits for it');
  setMode('r1', null);
  assert.equal(restoreMode('r1', [message]), null);
  assert.equal(getEdit('r1', 'm1'), null);
  assert.equal(hasDrafts(), false);
  setEdit('r1', 'm1', draft('late'));
  assert.equal(hasDrafts(), false, 'a late change brings nothing back');
});

test('another message’s edit starts from its own words', () => {
  setMode('r1', edit);
  setEdit('r1', 'm1', draft('See you at nine'));
  setMode('r1', { kind: 'edit', message: { id: 'm2', body: 'Two' } });
  assert.equal(getEdit('r1', 'm2'), null);
});

test('a reply or edit isn’t restored to a message deleted meanwhile, or no longer allowed', () => {
  setMode('r1', { kind: 'reply', message });
  assert.equal(restoreMode('r1', [{ ...message, deleted: true }]), null);
  assert.equal(restoreMode('r1', [message]), null, 'forgotten');
  setMode('r1', edit);
  assert.equal(restoreMode('r1', [message], () => false), null);
});

test('a reply keeps the message as it is now, or as it was when it’s further back', () => {
  setMode('r1', { kind: 'reply', message });
  assert.equal(restoreMode('r1', [{ ...message, body: 'See you at ten' }]).message.body, 'See you at ten');
  assert.equal(restoreMode('r1', []).message.body, 'See you at eight');
});
