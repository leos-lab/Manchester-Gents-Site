// Drift guard: lib/chatReplies.js is a copy of the app's mobile/src/lib/replies.js.
// The app's own cases (mobile/test/replies.test.mjs) run against both copies,
// so the two can't drift apart unnoticed. Change both files together, and copy
// new app cases here.
import { test as nodeTest } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as website from '../lib/chatReplies.js';
import * as app from '../mobile/src/lib/replies.js';

const IMPLEMENTATIONS = [
  ['website', website],
  ['app', app]
];

nodeTest('the website and the app export the same names', () => {
  assert.deepEqual(Object.keys(website).sort(), Object.keys(app).sort());
});

nodeTest('the website file is the app file, byte for byte, under its 3-line header', () => {
  const site = readFileSync(new URL('../lib/chatReplies.js', import.meta.url), 'utf8');
  const original = readFileSync(new URL('../mobile/src/lib/replies.js', import.meta.url), 'utf8');
  assert.equal(site.split('\n').slice(3).join('\n'), original);
});

for (const [where, lib] of IMPLEMENTATIONS) {
  const test = (title, fn) => nodeTest(`${where}: ${title}`, fn);
  const { canEdit, canRemovePreview, canReplyTo, canSaveEdit, editError, editText, editUnchanged, firstLine, quoteContent, quoteLabel, removePreviewError, replyingTo } = lib;

  const open = { canPost: true };
  const readOnly = { canPost: false };
  const me = { id: 'me', name: 'Leo' };
  const sam = { id: 'sam', name: 'Sam' };
  const m = (extra = {}) => ({ id: 'm1', kind: 'TEXT', body: 'Pint later?', sender: sam, createdAt: '2026-12-21T10:00:00.000Z', ...extra });

  test('canReplyTo: sent, not deleted, not a group event line, where you can post', () => {
    assert.equal(canReplyTo(m(), open), true);
    assert.equal(canReplyTo(m({ sender: me }), open), true);
    assert.equal(canReplyTo(m({ kind: 'ANNOUNCEMENT' }), open), true);
    assert.equal(canReplyTo(m({ kind: 'IMAGE', body: null, imageUrl: 'pinstripe:1' }), open), true);
    assert.equal(canReplyTo(m({ kind: 'LOCATION', body: null }), open), true);
    assert.equal(canReplyTo(m({ kind: 'SYSTEM' }), open), false);
    assert.equal(canReplyTo(m({ deleted: true }), open), false);
    assert.equal(canReplyTo(m({ status: 'pending' }), open), false);
    assert.equal(canReplyTo(m({ status: 'failed' }), open), false);
    assert.equal(canReplyTo(m({ id: 'pending:abc' }), open), false);
    assert.equal(canReplyTo(m(), readOnly), false);
    assert.equal(canReplyTo(m(), null), false);
  });

  test('canEdit: your own sent text, caption or announcement, where you can post', () => {
    assert.equal(canEdit(m({ sender: me }), 'me', open), true);
    assert.equal(canEdit(m({ sender: me, kind: 'IMAGE', body: null, imageUrl: 'pinstripe:1' }), 'me', open), true);
    assert.equal(canEdit(m({ sender: me, kind: 'ANNOUNCEMENT' }), 'me', open), true);
    assert.equal(canEdit(m(), 'me', open), false, 'not someone else’s');
    assert.equal(canEdit(m({ sender: me, kind: 'LOCATION' }), 'me', open), false);
    assert.equal(canEdit(m({ sender: me, kind: 'SYSTEM' }), 'me', open), false);
    assert.equal(canEdit(m({ sender: me, deleted: true }), 'me', open), false);
    assert.equal(canEdit(m({ sender: me, status: 'pending' }), 'me', open), false);
    assert.equal(canEdit(m({ sender: me }), 'me', readOnly), false);
    assert.equal(canEdit(m({ sender: null }), undefined, open), false);
  });

  test('canRemovePreview: your own message with a card, even where you can only read', () => {
    const card = { url: 'https://example.com', title: 'Example' };
    assert.equal(canRemovePreview(m({ sender: me, preview: card }), 'me'), true);
    assert.equal(canRemovePreview(m({ sender: me, preview: null }), 'me'), false);
    assert.equal(canRemovePreview(m({ sender: me }), 'me'), false);
    assert.equal(canRemovePreview(m({ preview: card }), 'me'), false);
    assert.equal(canRemovePreview(m({ sender: me, preview: card, deleted: true }), 'me'), false);
    assert.equal(canRemovePreview(m({ sender: me, preview: card, status: 'failed' }), 'me'), false);
  });

  test('edit text, saving and the unchanged check', () => {
    assert.equal(editText(m()), 'Pint later?');
    assert.equal(editText(m({ kind: 'IMAGE', body: null })), '');
    assert.equal(canSaveEdit(m(), '  '), false);
    assert.equal(canSaveEdit(m(), 'Two pints'), true);
    assert.equal(canSaveEdit(m({ kind: 'IMAGE', body: 'Caption' }), ''), true, 'a caption can go');
    assert.equal(editUnchanged(m(), ' Pint later? '), true);
    assert.equal(editUnchanged(m(), 'Pint later'), false);
    assert.equal(editUnchanged(m({ kind: 'IMAGE', body: null }), ''), true);
  });

  test('editError: a short line per server code', () => {
    assert.match(editError({ code: 'empty' }), /some words/);
    assert.equal(editError({ code: 'too_long' }), 'Keep it under 2,000 characters.');
    assert.equal(editError({ code: 'not_editable' }), 'This message can’t be edited any more.');
    assert.match(editError({ code: 'rate_limited' }), /a little fast/);
    assert.equal(editError({ code: 'timeout', message: 'Timed out.' }), 'Something went wrong. Try again in a moment.');
    assert.equal(editError(undefined), 'Something went wrong. Try again in a moment.');
  });

  test('removePreviewError', () => {
    assert.equal(removePreviewError({ code: 'not_found' }), 'That message has been deleted.');
    assert.match(removePreviewError({ code: 'forbidden' }), /Only the person/);
    assert.equal(removePreviewError({ code: 'timeout' }), 'Something went wrong. Try again in a moment.');
  });

  test('the strip: who you are replying to and the first line', () => {
    assert.equal(replyingTo(m(), 'me'), 'Replying to Sam');
    assert.equal(replyingTo(m({ sender: me }), 'me'), 'Replying to yourself');
    assert.equal(replyingTo(m({ sender: null }), 'me'), 'Replying to a former member');
    assert.equal(firstLine(m({ body: '\n  First line\nSecond' })), 'First line');
    assert.equal(firstLine(m({ kind: 'IMAGE', body: null, imageUrl: 'pinstripe:1' })), 'Photo');
    assert.equal(firstLine(m({ kind: 'IMAGE', body: 'At the bar', imageUrl: 'pinstripe:1' })), 'At the bar');
    assert.equal(firstLine(m({ kind: 'LOCATION', body: null, location: { latitude: 1, longitude: 2, name: 'The Lodge' } })), 'Location: The Lodge');
    assert.equal(firstLine(m({ kind: 'LOCATION', body: null, location: { latitude: 1, longitude: 2 } })), 'Location');
  });

  test('quoteContent: deleted, blocked, words, photo and location', () => {
    const base = { id: 'o', kind: 'TEXT', sender: sam, text: 'Pint later?', imageUrl: null, deleted: false, blocked: false };
    assert.equal(quoteContent(null), null);
    assert.deepEqual(quoteContent(base), { hidden: false, name: 'Sam', text: 'Pint later?', photo: false, tappable: true });
    assert.deepEqual(quoteContent({ ...base, deleted: true, text: null }), { hidden: true, label: 'Message deleted', tappable: true });
    assert.deepEqual(quoteContent({ ...base, blocked: true, text: null }), { hidden: true, label: 'Message from someone you’ve blocked', tappable: false });
    // Blocked wins over deleted: nothing about it shows.
    assert.equal(quoteContent({ ...base, blocked: true, deleted: true }).tappable, false);
    assert.deepEqual(quoteContent({ ...base, kind: 'IMAGE', text: null, imageUrl: 'pinstripe:1' }), {
      hidden: false,
      name: 'Sam',
      text: 'Photo',
      photo: true,
      tappable: true
    });
    assert.equal(quoteContent({ ...base, kind: 'IMAGE', text: 'Caption', imageUrl: 'pinstripe:1' }).text, 'Caption');
    assert.equal(quoteContent({ ...base, kind: 'LOCATION', text: null }).text, 'Location');
    assert.equal(quoteContent({ ...base, sender: null }).name, 'Former member');
    assert.equal(quoteLabel(base), 'Reply to Sam: Pint later?');
    assert.equal(quoteLabel({ ...base, deleted: true }), 'Reply to: Message deleted');
  });
}
