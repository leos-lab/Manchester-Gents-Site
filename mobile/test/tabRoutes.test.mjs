// Screens opened from inside a tab stay in that tab (src/lib/tabRoutes.js),
// so the tab bar and the folded iPhone Duo's rail stay (N10).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TAB_ROUTES, tabHref } from '../src/lib/tabRoutes.js';
import { existsSync, readFileSync, readdirSync } from 'node:fs';

test('paths a tab has open inside it', () => {
  assert.equal(tabHref('/member/12', 'home'), '/home/member/12');
  assert.equal(tabHref('/chat/new?userId=3', 'events'), '/events/chat/new?userId=3');
  assert.equal(tabHref('/member/12', 'members'), '/members/member/12');
  assert.equal(tabHref('/members?filter=met', 'profile'), '/profile/members?filter=met');
  assert.deepEqual(tabHref({ pathname: '/chat/[roomId]', params: { roomId: 'r' } }, 'chats'), { pathname: '/chats/chat/[roomId]', params: { roomId: 'r' } });
});

test('everything else is left alone', () => {
  assert.equal(tabHref('/member/12', null), '/member/12');
  assert.equal(tabHref('/event/1', 'chats'), '/event/1'); // the Chats tab has no night page of its own
  assert.equal(tabHref('/report?kind=member', 'home'), '/report?kind=member');
  assert.equal(tabHref('/members', 'events'), '/members'); // the Members tab
  assert.equal(tabHref('/members', 'home'), '/members');
});

test('Admin is inside Home, wherever its path came from', async () => {
  // Notifications name the screen as /admin/…: the server's paths, and those already sent.
  for (const tab of [null, 'home', 'chats', 'members']) {
    assert.equal(tabHref('/admin/reports', tab), '/home/admin/reports', String(tab));
    assert.equal(tabHref('/admin', tab), '/home/admin', String(tab));
    assert.equal(tabHref('/admin/members?filter=new', tab), '/home/admin/members?filter=new', String(tab));
  }
  assert.equal(tabHref('/home/admin/reports', 'home'), '/home/admin/reports');
  assert.equal(tabHref('/administer', 'home'), '/administer');
  const { deepLinkPath } = await import('../src/lib/tabRoutes.js');
  for (const initial of [true, false]) {
    assert.equal(deepLinkPath('mcrgents://admin/event/abc', { initial }), '/home/admin/event/abc');
    assert.equal(deepLinkPath('/admin/reports', { initial }), '/home/admin/reports');
    assert.equal(deepLinkPath('mcrgents.dev://admin', { initial }), '/home/admin');
  }
  // A tapped notification goes through the same rule.
  const push = readFileSync(new URL('../src/lib/push.js', import.meta.url), 'utf8');
  assert.match(push, /return tabHref\(data\.path, null\)/);
});

test('Admin’s screens are all in Home’s stack, for admins only', () => {
  const layout = readFileSync(new URL('../app/(tabs)/home/_layout.js', import.meta.url), 'utf8');
  const guarded = layout.match(/<Stack\.Protected guard=\{Boolean\(user\?\.isAdmin\)\}>([\s\S]*?)<\/Stack\.Protected>/)?.[1] || '';
  const files = readdirSync(new URL('../app/(tabs)/home/admin/', import.meta.url), { recursive: true }).filter((f) => f.endsWith('.js'));
  assert.ok(files.length > 15);
  for (const f of files) assert.ok(guarded.includes(`name="admin/${f.replace(/\.js$/, '')}"`), f);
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
  assert.equal(deepLinkPath('mcrgents://gallery'), 'mcrgents://gallery');
});

test('a link that starts the app opens inside a tab, so there is a way back', async () => {
  const { deepLinkPath } = await import('../src/lib/tabRoutes.js');
  const cold = (path) => deepLinkPath(path, { initial: true });
  assert.equal(cold('mcrgents://chat/community'), '/chats/chat/community');
  assert.equal(cold('mcrgents.dev://chat/new?userId=3'), '/chats/chat/new?userId=3');
  assert.equal(cold('/chat/abc'), '/chats/chat/abc');
  assert.equal(cold('mcrgents://member/abc'), '/home/member/abc');
  assert.equal(cold('mcrgents://members?filter=met'), 'mcrgents://members?filter=met'); // the Members tab itself
  assert.equal(cold('mcrgents://notifications/'), '/home/notifications/');
  assert.equal(cold('mcrgents://gallery/abc'), '/events/gallery/abc');
  // Open to anyone, for signing in, already in a tab, or not one of ours.
  for (const path of ['mcrgents.dev://dev-sign-in?token=t', 'mcrgents://', 'mcrgents://forgot-password', 'mcrgents://info/privacy', '/chats/chat/abc', 'mcrgents://chat', 'mcrgents://members/abc', '/constructor', '/', '', null]) {
    assert.equal(cold(path), path, String(path));
  }
  // With the app open it goes over the screen you're on.
  assert.equal(deepLinkPath('mcrgents://chat/community', { initial: false }), 'mcrgents://chat/community');
});

test('each tab a link can start in keeps its first screen behind it', () => {
  for (const tab of ['home', 'events', 'members', 'chats']) {
    const source = readFileSync(new URL(`../app/(tabs)/${tab}/_layout.js`, import.meta.url), 'utf8');
    assert.match(source, /unstable_settings = \{ anchor: 'index' \}/, tab);
  }
});

test('an "open the app" link is one with nowhere in it', async () => {
  const { isOpenAppLink } = await import('../src/lib/tabRoutes.js');
  for (const link of ['mcrgents://', 'mcrgents.uat://', 'mcrgents.dev:///']) assert.equal(isOpenAppLink(link), true, link);
  for (const link of ['mcrgents://chat/community', 'mcrgents.dev://dev-sign-in?token=t', '/', '', null]) assert.equal(isOpenAppLink(link), false, String(link));
});
