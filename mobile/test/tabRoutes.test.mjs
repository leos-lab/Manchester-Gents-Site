// Screens opened from inside a tab stay in that tab (src/lib/tabRoutes.js),
// so the tab bar and the folded iPhone Duo's rail stay (N10).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TAB_ROUTES, tabHref } from '../src/lib/tabRoutes.js';
import { existsSync } from 'node:fs';

test('paths a tab has open inside it', () => {
  assert.equal(tabHref('/member/12', 'home'), '/home/member/12');
  assert.equal(tabHref('/chat/new?userId=3', 'events'), '/events/chat/new?userId=3');
  assert.equal(tabHref('/notifications', 'admin'), '/admin/notifications');
  assert.equal(tabHref('/members?filter=met', 'profile'), '/profile/members?filter=met');
  assert.deepEqual(tabHref({ pathname: '/chat/[roomId]', params: { roomId: 'r' } }, 'chats'), { pathname: '/chats/chat/[roomId]', params: { roomId: 'r' } });
});

test('everything else is left alone', () => {
  assert.equal(tabHref('/member/12', null), '/member/12');
  assert.equal(tabHref('/event/1', 'chats'), '/event/1'); // the Chats tab has no night page of its own
  assert.equal(tabHref('/report?kind=member', 'home'), '/report?kind=member');
  assert.equal(tabHref('/members', 'events'), '/members');
});

test('every tab route has its screen file', () => {
  const file = {
    event: 'event/[id].js',
    gallery: 'gallery/[eventId].js',
    member: 'member/[id].js',
    members: 'members.js',
    chat: 'chat/[roomId].js',
    notifications: 'notifications.js'
  };
  for (const [tab, routes] of Object.entries(TAB_ROUTES)) {
    for (const route of routes) {
      const path = new URL(`../app/(tabs)/${tab}/${file[route]}`, import.meta.url);
      assert.ok(existsSync(path), `app/(tabs)/${tab}/${file[route]} is missing`);
    }
  }
});

test('links from outside open nights and galleries in What’s on (L15)', async () => {
  const { deepLinkPath } = await import('../src/lib/tabRoutes.js');
  assert.equal(deepLinkPath('mcrgents://gallery/abc'), '/events/gallery/abc');
  assert.equal(deepLinkPath('mcrgents.dev://event/abc?x=1'), '/events/event/abc?x=1');
  assert.equal(deepLinkPath('/gallery/abc'), '/events/gallery/abc');
  assert.equal(deepLinkPath('mcrgents.dev://dev-sign-in?token=t'), 'mcrgents.dev://dev-sign-in?token=t');
  assert.equal(deepLinkPath('mcrgents://chat/community'), 'mcrgents://chat/community');
  assert.equal(deepLinkPath('/events/gallery/abc'), '/events/gallery/abc');
});

test('an "open the app" link is one with nowhere in it', async () => {
  const { isOpenAppLink } = await import('../src/lib/tabRoutes.js');
  for (const link of ['mcrgents://', 'mcrgents.uat://', 'mcrgents.dev:///']) assert.equal(isOpenAppLink(link), true, link);
  for (const link of ['mcrgents://chat/community', 'mcrgents.dev://dev-sign-in?token=t', '/', '', null]) assert.equal(isOpenAppLink(link), false, String(link));
});
