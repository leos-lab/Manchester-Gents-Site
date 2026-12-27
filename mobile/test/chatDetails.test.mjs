import { test } from 'node:test';
import assert from 'node:assert/strict';
import { afterBlocking, withDetails, withUpdate } from '../src/lib/chatDetails.js';

const dm = { type: 'joined', roomId: 'd1', kind: 'DIRECT', otherUserId: 'b', title: null, canPost: true, closed: false, audience: 1, muted: false, messages: ['old'] };
const group = { ...dm, roomId: 'g1', kind: 'GROUP', otherUserId: null, title: 'Old name', photoUrl: null, canManage: true };

test('blocked from their profile, then unblocked: the box goes, and comes back on returning', () => {
  const blocked = withDetails(dm, { ...dm, canPost: false, audience: 0 });
  assert.deepEqual([blocked.canPost, blocked.audience], [false, 0]);
  assert.equal(withDetails(blocked, dm).canPost, true);
});

test('blocked here: at once, in the chat with them only', () => {
  assert.deepEqual([afterBlocking(dm, 'b').canPost, afterBlocking(dm, 'b').audience], [false, 0]);
  assert.equal(afterBlocking(dm, 'c'), dm);
  assert.equal(afterBlocking(group, 'b'), group);
  assert.equal(afterBlocking(null, 'b'), null);
});

test('renamed, a new picture, no longer an admin, closed: all of it, by anyone, while it was out of sight', () => {
  const now = withDetails(group, { ...group, title: 'New name', photoUrl: 'p.jpg', canManage: false, canPost: false, closed: true, muted: true });
  assert.deepEqual([now.title, now.photoUrl, now.canManage, now.canPost, now.closed, now.muted], ['New name', 'p.jpg', false, false, true, true]);
  // A picture taken away again.
  assert.equal(withDetails(now, group).photoUrl, null);
});

test('what an older server leaves out stays, the messages aren’t touched, and another chat’s reply changes nothing', () => {
  const now = withDetails(group, { roomId: 'g1', title: 'New name', messages: ['new'] });
  assert.deepEqual([now.title, now.canPost, now.audience, now.messages], ['New name', true, 1, ['old']]);
  assert.equal(withDetails(group, dm), group);
  assert.equal(withDetails(null, dm), null);
});

test('withUpdate: renamed, or a new picture or none, and only the chat it’s about', () => {
  const room = { roomId: 'r1', title: 'Friday', photoUrl: 'https://x/p.jpg', canPost: true };
  assert.deepEqual(withUpdate(room, { roomId: 'r1', title: 'Saturday' }), { ...room, title: 'Saturday' });
  assert.deepEqual(withUpdate(room, { roomId: 'r1', photoUrl: null }), { ...room, photoUrl: null }, 'taken down');
  assert.equal(withUpdate(room, { roomId: 'r2', photoUrl: null }), room);
  assert.equal(withUpdate(null, { roomId: 'r1', photoUrl: null }), null);
});
