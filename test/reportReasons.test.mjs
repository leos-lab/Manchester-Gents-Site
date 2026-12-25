import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as site from '../lib/reportReasons.js';
import * as app from '../mobile/src/lib/report.js';
import * as chat from '../chat-server/src/reports.js';

test('the website, the app and the chat server agree on the reasons and the words', () => {
  assert.deepEqual(app.REPORT_REASONS, site.REPORT_REASONS);
  for (const name of ['UNDER_18', 'UNDER_18_NOTE', 'UNDER_18_STEPS', 'PHOTO_HIDDEN_NOTE', 'HIDDEN_NOW', 'NOT_DOWN_YET', 'NOT_KEPT']) {
    assert.ok(site[name], name);
    assert.deepEqual(app[name], site[name], name);
  }
  assert.equal(chat.UNDER_18, site.UNDER_18, 'or a photo would be reported without being locked');
  assert.ok(site.REPORT_REASONS.includes(site.UNDER_18));
});

test('child sexual abuse must be reported to the National Crime Agency, not "may"', () => {
  const step = site.UNDER_18_STEPS.find((s) => /National Crime Agency/.test(s));
  assert.match(step, /If it’s child sexual abuse, the club must also report it to the National Crime Agency/);
  assert.doesNotMatch(site.UNDER_18_STEPS.join(' '), /may also/);
});

test('locking from a report: what it does, and who it stops from posting', () => {
  for (const { lockWords } of [site, app]) {
    const words = (kind, name) => lockWords(kind, name);
    assert.equal(words('photo').title, 'Lock this photo?');
    assert.doesNotMatch(words('photo').body, /post in any chat/, 'nobody is stopped for a gallery photo');
    assert.match(words('member', 'Kit Marlow').title, /profile photo/);
    assert.match(words('member', 'Kit Marlow').body, /Kit Marlow can’t post in any chat/);
    assert.match(words('member').body, /They can’t post in any chat/);
    assert.match(words('room', 'Lads').body, /If we know who added it, they can’t post in any chat/);
    for (const kind of ['photo', 'member', 'room']) {
      assert.match(words(kind).body, /admins included.*can’t be undone/);
      assert.deepEqual(site.lockWords(kind, 'Kit'), app.lockWords(kind, 'Kit'));
    }
  }
});

test('who a locked photo is from: only a chat’s was "sent", and a gallery’s name is only what was typed', () => {
  const from = (kind, sender) => {
    assert.deepEqual(site.lockedFrom({ kind, sender }), app.lockedFrom({ kind, sender }));
    return site.lockedFrom({ kind, sender });
  };
  const sam = { name: 'Sam Marlow', email: 'sam@example.com' };
  assert.deepEqual(from('chat', sam), { label: 'Sent by', text: 'Sam Marlow (sam@example.com)' });
  assert.deepEqual(from(undefined, sam), { label: 'Sent by', text: 'Sam Marlow (sam@example.com)' }, 'an older server');
  assert.deepEqual(from('profile', sam), { label: 'Added by', text: 'Sam Marlow (sam@example.com)' });
  assert.deepEqual(from('group', { name: 'Not known', email: null }), { label: 'Added by', text: 'Not known' });
  assert.deepEqual(from('gallery', { name: 'Alfie', email: null }), { label: 'Added by', text: '“Alfie”, the name typed when it was added' });
  assert.deepEqual(from('gallery', { name: 'Not known', email: null }), { label: 'Added by', text: 'Not known' });
});

test('under 18, with or without a note', () => {
  for (const { isUnder18 } of [site, chat]) {
    assert.ok(isUnder18(app.reportReason(app.UNDER_18)));
    assert.ok(isUnder18(app.reportReason(app.UNDER_18, 'looks 15')));
    assert.ok(!isUnder18('Something else: someone may be under 18?'));
    assert.ok(!isUnder18(null));
  }
});
