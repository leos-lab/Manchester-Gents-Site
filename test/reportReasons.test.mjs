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

test('a gallery photo is hidden whatever the reason; the others only if it’s about the picture', () => {
  for (const { ABOUT_THE_PICTURE, REPORT_REASONS, UNDER_18, hidesPicture, hidingNote } of [site, app]) {
    assert.deepEqual(ABOUT_THE_PICTURE.filter((reason) => !REPORT_REASONS.includes(reason)), []);
    for (const reason of [...REPORT_REASONS, app.PHOTO_OF_ME, null]) {
      const about = ABOUT_THE_PICTURE.includes(reason);
      assert.equal(hidesPicture('photo', reason), true);
      assert.equal(hidingNote('photo', reason), site.PHOTO_HIDDEN_NOTE);
      for (const kind of ['member', 'room']) {
        assert.equal(hidesPicture(kind, reason && `${reason}: a note`), about, `${kind}: ${reason}`);
        assert.equal(Boolean(hidingNote(kind, reason, true)), about);
        assert.equal(hidingNote(kind, reason, false), null, 'no picture, nothing to hide');
        assert.equal(app.hidingNote(kind, reason, true), site.hidingNote(kind, reason, true));
      }
    }
    assert.equal(hidingNote('member', 'Someone’s privacy', true), 'Their profile photo is hidden from everyone while the team looks into it, unless they’ve checked it before.');
    assert.equal(hidingNote('room', UNDER_18, true), 'The picture is hidden from everyone while the team looks into it.', 'always, for this');
  }
});

test('what an admin is asked about a hidden picture', () => {
  for (const kind of ['photo', 'member', 'room']) {
    for (const action of ['dismiss', 'remove', 'look']) {
      const words = site.pictureWords(kind, action);
      assert.ok(words.title && words.body && words.action, `${kind} ${action}`);
      assert.deepEqual(app.pictureWords(kind, action), words);
    }
    assert.match(site.pictureWords(kind, 'look').body, /without seeing it.*note of who looked/);
    for (const picture of [{ hidden: true, ready: true, canPutBack: true }, { hidden: true, ready: true, canPutBack: false }, { hidden: true, ready: false }, { hidden: false }, null]) {
      assert.equal(app.pictureState(picture), site.pictureState(picture));
    }
  }
  assert.equal(site.pictureState(null), null);
  assert.match(site.pictureState({ hidden: true, ready: true, canPutBack: false }), /can’t be put back/);
});

test('under 18, with or without a note', () => {
  for (const { isUnder18 } of [site, chat]) {
    assert.ok(isUnder18(app.reportReason(app.UNDER_18)));
    assert.ok(isUnder18(app.reportReason(app.UNDER_18, 'looks 15')));
    assert.ok(!isUnder18('Something else: someone may be under 18?'));
    assert.ok(!isUnder18(null));
  }
});
