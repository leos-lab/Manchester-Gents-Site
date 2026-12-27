// The reports page and "This was a mistake" (components/admin/LockedPhotos.js,
// app/admin/chat-reports): when the button is there, what's asked, and the line
// that's left afterwards.
import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { call, cookie, db, load, reset } from './helpers/site.mjs';

const { default: LockedPhotos, MistakeDialog } = await load('components/admin/LockedPhotos.js');
const { default: ReportsPage } = await load('app/admin/chat-reports/page.js');
const { ReportActions } = await load('components/admin/ReportActions.js');
const heldPhoto = (await load('app/api/admin/held-photos/[id]/route.js')).POST;
const { undoneLine } = await load('lib/lockedByMistake.js');
const SEXUAL = 'Sexual or explicit content';
const NO_SEXUAL = `This one can’t be put back, because a report about it says “${SEXUAL}”.`;
const { NOT_KEPT, UNDER_18 } = await load('lib/reportReasons.js');

const plain = (element) => renderToStaticMarkup(element).replaceAll('&#x27;', '’').replaceAll('&quot;', '"');
const text = (element) => plain(element).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').replace(/ ([.,])/g, '$1');
const CAN = {
  can: true,
  answers: [
    { key: 'person', label: 'The person in the photo has told us they were 18 or over', hint: 'Don’t ask them. Only use this if they’ve contacted you.' },
    { key: 'reporter', label: 'The person who reported it has told us it was a mistake' }
  ],
  after: 'Everyone can see the photo again, and Bertie can post in the chats again.',
  seen: 'x'
};
const photo = (more) => ({ id: 'h1', kind: 'profile', hidden: true, kept: true, photoId: 'kept1', place: 'Their profile photo', sender: { id: 'b', name: 'Bertie Example', email: null }, when: null, reporter: 'Kit Example', reason: UNDER_18, others: [], reportedAt: null, mistake: CAN, ...more });
const page = (more) => text(createElement(LockedPhotos, { photos: [photo(more)] }));

beforeEach(() => reset());

test('the row: a button if it can go back, or why it can’t', () => {
  const row = 'Locked by mistake? You can put it back if you know who’s in it and that they’re over 18. Not sure? Leave it locked and report it. This was a mistake';
  assert.ok(page().includes(row));
  const cannot = page({ mistake: { can: false, why: 'This one can’t be put back from here.' } });
  assert.match(cannot, /Locked by mistake\? This one can’t be put back from here\./);
  assert.doesNotMatch(cannot, /This was a mistake|You can put it back/);
  assert.doesNotMatch(page({ mistake: null }), /mistake/, 'while it’s still being taken down');
  assert.doesNotMatch(page({ reportedAt: new Date(), reportedWhen: '26 December', reference: 'IWF-1', mistake: null }), /mistake/, 'nor once it’s reported');
  assert.match(page(), /Do it the same day\./);
});

test('a gallery photo never says its file is lost', () => {
  assert.doesNotMatch(page({ kind: 'gallery', mistake: { can: false, why: 'x' } }), new RegExp(NOT_KEPT.slice(0, 30)));
});

test('the question: who has said so, what they said, and what happens then', () => {
  const dialog = createElement(MistakeDialog, { photo: photo(), onClose: () => {} });
  assert.equal(
    text(dialog).trim(),
    'Put this photo back? Only if you know who’s in it and that they’re over 18. Who posted it, or which night it was, doesn’t tell you that. You can’t look at it, and don’t use this if the report mentions anything sexual. How do you know? ' +
      'The person in the photo has told us they were 18 or over Don’t ask them. Only use this if they’ve contacted you. The person who reported it has told us it was a mistake ' +
      'What did they tell you? Saved with your name and the time. Everyone can see the photo again, and Bertie can post in the chats again. Leave it locked Put it back'
  );
  const markup = plain(dialog);
  assert.match(markup, /<button[^>]*disabled=""[^>]*>Put it back/, 'off until both are filled in');
  assert.doesNotMatch(markup, /<input[^>]*checked/, 'nothing is picked for them');
  assert.doesNotMatch(markup, /<img|href=/);
});

test('the line that stays: who, whose photo, what they were told and when', () => {
  const lock = { kind: 'PROFILE', place: 'Their profile photo', senderId: 'b', senderName: 'Bertie Example', undoneByName: 'Archie Example', told: 'Kit told me they reported the wrong photo.', putBack: true };
  assert.equal(undoneLine(lock, '26 December'), 'Archie put back Bertie’s profile photo, which was locked by mistake: “Kit told me they reported the wrong photo.” 26 December.');
  assert.equal(undoneLine({ ...lock, told: 'wrong\nphoto', kind: 'CHAT', place: 'Community chat' }, '26 December'), 'Archie put back Bertie’s chat photo, which was locked by mistake: “wrong photo.” 26 December.');
  assert.equal(undoneLine({ ...lock, kind: 'GROUP', place: 'The picture of the group “Lads”', senderId: null, senderName: 'Not known' }, '26 December'), 'Archie put back the picture of the group “Lads”, which was locked by mistake: “Kit told me they reported the wrong photo.” 26 December.');
  assert.match(undoneLine({ ...lock, kind: 'GROUP', place: 'An earlier picture of the group “Lads”' }, '26 December'), /^Archie put back an earlier picture of the group “Lads”, which/);
  assert.equal(undoneLine({ ...lock, putBack: false }, '26 December'), 'Archie unlocked Bertie’s profile photo, which was locked by mistake: “Kit told me they reported the wrong photo.” It stayed hidden. 26 December.');
  assert.equal(undoneLine({ ...lock, senderName: 'A removed member', undoneByName: 'An admin' }, '26 December'), 'An admin put back a removed member’s profile photo, which was locked by mistake: “Kit told me they reported the wrong photo.” 26 December.');
});

test('on the page: the question goes and the line is there once, in order', async () => {
  const at = new Date('2026-12-24T20:00:00Z');
  const admin = { id: 'boss', name: 'Graham Marlow', role: 'ADMIN', emailVerifiedAt: at.toISOString() };
  cookie.session = { user: admin };
  cookie.admin = { user: admin };
  const room = { kind: 'COMMUNITY', title: null, event: null };
  const sam = await db.user.create({ data: { id: 'sam', firstName: 'Sam', lastName: 'Marlow', instagramHandle: 'sam', chatBannedAt: at } });
  const kit = await db.user.create({ data: { id: 'kit', firstName: 'Kit', lastName: 'Marlow', instagramHandle: 'kit' } });
  const message = await db.chatMessage.create({ data: { id: 'm1', roomId: 'all', userId: 'sam', user: sam, kind: 'IMAGE', imageUrl: 'pinstripe:sent1', deletedAt: at, room, reports: [], edits: [] } });
  const older = await db.chatMessage.create({ data: { id: 'm0', roomId: 'all', userId: 'kit', user: kit, kind: 'TEXT', body: 'hi', room, edits: [] } });
  await db.chatReport.create({ data: { id: 'c1', messageId: 'm1', message, reason: UNDER_18, reporter: kit } });
  await db.chatReport.create({ data: { id: 'c0', messageId: 'm0', message: older, reason: 'Spam or scam', status: 'DISMISSED', resolvedAt: new Date('2026-12-23T20:00:00Z') } });
  await db.heldPhoto.create({ data: { id: 'h1', imageUrl: 'pinstripe:sent1', messageId: 'm1', hiddenIds: ['m1'], place: 'Community chat', senderId: 'sam', senderName: 'Sam Marlow', reporterName: 'Kit Marlow', reason: UNDER_18, lockedAt: at, stoppedAt: at, triedAt: at } });
  const show = async () => {
    const markup = plain(await ReportsPage({ searchParams: Promise.resolve({}) }));
    assert.doesNotMatch(markup, /pinstripe:/);
    return markup.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
  };
  const before = await show();
  assert.match(before, /This was a mistake/);
  assert.doesNotMatch(before, /put back/);
  const { lockedPhotos } = await load('lib/heldPhotos.js');
  const [{ mistake }] = await lockedPhotos();
  assert.equal((await call(heldPhoto, { body: { action: 'mistake', because: 'reporter', told: 'Kit told me', seen: mistake.seen }, params: { id: 'h1' } })).status, 200);
  const after = await show();
  assert.doesNotMatch(after, /This was a mistake|Locked photos/);
  assert.match(after, /Dealt with Graham put back Sam’s chat photo, which was locked by mistake: “Kit told me\.” \d+ \w+\. Dismissed a report about Kit\./);
  assert.doesNotMatch(after, /Dismissed a report about Sam/, 'the report behind it is that line');
});

test('one they added themselves: the page says another admin has to, with no button', async () => {
  const locked = { kind: 'PROFILE', imageUrl: 'pinstripe:kept1', keptRef: 'pinstripe:kept1', targetId: 'boss', hiddenAt: new Date(), place: 'Their profile photo', senderId: 'boss', senderName: 'Graham Marlow', reporterId: 'kit', reporterName: 'Kit Marlow', reason: UNDER_18, lockedAt: new Date() };
  await db.user.create({ data: { id: 'boss', firstName: 'Graham', role: 'ADMIN', avatarUrl: null, chatBannedAt: null } });
  await db.heldPhoto.create({ data: locked });
  const seenBy = async (id) => {
    cookie.session = { user: { id, role: 'ADMIN', emailVerifiedAt: new Date().toISOString() } };
    return text(await ReportsPage({ searchParams: Promise.resolve({}) }));
  };
  assert.match(await seenBy('boss'), /Locked by mistake\? You added this one, so another admin has to do this\./);
  assert.doesNotMatch(await seenBy('boss'), /This was a mistake/);
  assert.match(await seenBy('henry'), /This was a mistake/);
});

test('one that was locked: looking isn’t offered from another report', async () => {
  const user = { id: 'boss', role: 'ADMIN', emailVerifiedAt: new Date().toISOString() };
  cookie.session = { user };
  const message = { id: 'm1', roomId: 'g1', userId: 'sam', user: null, kind: 'IMAGE', imageUrl: 'pinstripe:sent1', deletedAt: new Date(), room: { kind: 'GROUP', title: 'Lads', event: null }, reports: [], edits: [] };
  await db.chatReport.create({ data: { id: 'c1', messageId: 'm1', message, reason: 'Spam or scam', reporter: null } });
  await db.heldPhoto.create({ data: { id: 'h1', imageUrl: 'pinstripe:sent1', messageId: 'm1', hiddenIds: ['m1'], place: 'The group “Lads”', senderName: 'A removed member', reporterName: 'Kit Marlow' } });
  const reports = async () => plain(await ReportsPage({ searchParams: Promise.resolve({}) }));
  assert.match(await reports(), /Look at the photo/);
  await db.undoneLock.create({ data: { heldPhotoId: 'h1', kind: 'CHAT', place: 'x', senderName: 'A removed member', undoneByName: 'Graham Marlow', undoneAt: new Date(), told: 'x', putBack: false } });
  assert.doesNotMatch(await reports(), /Look at the photo/);
  // Nor once that record is too old to keep (lib/oldMistakes.js).
  db.undoneLock.rows.length = 0;
  db.heldPhoto.rows[0].wasLocked = true;
  assert.doesNotMatch(await reports(), /Look at the photo/);


  const actions = (more) => text(createElement(ReportActions, { reportId: 'c1', photo: true, author: { firstName: 'Sam' }, ...more }));
  assert.match(actions({ canLook: true }), /Put it back.*Look at the photo/);
  assert.match(actions({ canLook: false }), /Put it back/);
  assert.doesNotMatch(actions({ canLook: false }), /Look at the photo/);
});

test('reported as sexual after a mistake: the page says why it can’t be put back, and doesn’t offer it', async () => {
  const user = { id: 'boss', role: 'ADMIN', emailVerifiedAt: new Date().toISOString() };
  cookie.session = { user };
  const message = { id: 'm1', roomId: 'g1', userId: 'sam', user: null, kind: 'IMAGE', imageUrl: 'pinstripe:sent1', deletedAt: new Date(), room: { kind: 'GROUP', title: 'Lads', event: null }, reports: [], edits: [] };
  await db.chatReport.create({ data: { id: 'c1', messageId: 'm1', message, reason: SEXUAL, reporter: null } });
  const held = await db.heldPhoto.create({ data: { id: 'h1', imageUrl: 'pinstripe:sent1', messageId: 'm1', hiddenIds: ['m1'], place: 'The group “Lads”', senderName: 'A removed member', reporterName: 'Kit Marlow', saidSexual: true } });
  const shown = async () => text(await ReportsPage({ searchParams: Promise.resolve({}) }));
  assert.match(await shown(), /Remove for good.*Put it back/, 'one that was never locked can be');
  held.unchecked = true;
  const now = await shown();
  assert.match(now, new RegExp(`${NO_SEXUAL}.*Remove for good.*May be under 18`));
  assert.doesNotMatch(now, /Put it back/);
});
