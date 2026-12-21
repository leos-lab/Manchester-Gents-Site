// The website chat's link card (components/chat/LinkPreviewCard.js): where a
// card goes, its picture, and what it's called. Pure rules in lib/chatLinks.js.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cardLabel, cardLink, isSiteRoute, previewImage, siteLabel } from '../lib/chatLinks.js';

const SITE = 'dev.manchestergents.com';
const card = (url, extra = {}) => ({ id: 'p1', url, kind: 'site', title: 'A title', description: null, siteName: null, imagePath: null, ...extra });

test('cardLink: our own known pages stay on the site, as a path', () => {
  assert.deepEqual(cardLink(card('https://dev.manchestergents.com/events/winter-ball'), SITE), { type: 'internal', href: '/events/winter-ball' });
  assert.deepEqual(cardLink(card('https://dev.manchestergents.com/events/winter-ball/photos'), SITE), { type: 'internal', href: '/events/winter-ball/photos' });
  assert.deepEqual(cardLink(card('https://dev.manchestergents.com/members/abc123'), SITE), { type: 'internal', href: '/members/abc123' });
  assert.deepEqual(cardLink(card('https://dev.manchestergents.com/'), SITE), { type: 'internal', href: '/' });
  assert.deepEqual(cardLink(card('https://dev.manchestergents.com/events?past=1#top'), SITE), { type: 'internal', href: '/events?past=1#top' });
  // A trailing slash is the same page.
  assert.deepEqual(cardLink(card('https://dev.manchestergents.com/members/'), SITE), { type: 'internal', href: '/members/' });
});

test('cardLink: with or without www., either way round, and any letter case', () => {
  assert.equal(cardLink(card('https://www.dev.manchestergents.com/events'), SITE).type, 'internal');
  assert.equal(cardLink(card('https://manchestergents.com/events'), 'www.manchestergents.com').type, 'internal');
  assert.equal(cardLink(card('https://WWW.ManchesterGents.com/events'), 'manchestergents.com').type, 'internal');
});

test('cardLink: our own host but not a page members have (admin, unknown) opens in a new tab', () => {
  assert.deepEqual(cardLink(card('https://dev.manchestergents.com/admin/members'), SITE), {
    type: 'external',
    href: 'https://dev.manchestergents.com/admin/members'
  });
  assert.equal(cardLink(card('https://dev.manchestergents.com/no-such-page'), SITE).type, 'external');
  assert.equal(cardLink(card('https://dev.manchestergents.com/events/a/b/c'), SITE).type, 'external');
  assert.equal(cardLink(card('https://dev.manchestergents.com/api/v1/me'), SITE).type, 'external');
});

test('cardLink: other sites open in a new tab, by the normalised URL', () => {
  assert.deepEqual(cardLink(card('https://Example.com/a b'), SITE), { type: 'external', href: 'https://example.com/a%20b' });
  assert.deepEqual(cardLink(card('http://example.com'), SITE), { type: 'external', href: 'http://example.com/' });
  // A host that only ends with ours is someone else's.
  assert.equal(cardLink(card('https://evil-dev.manchestergents.com.example.net/events'), SITE).type, 'external');
  assert.equal(cardLink(card('https://notmanchestergents.com/events'), 'manchestergents.com').type, 'external');
  // Another port on our host is another site.
  assert.equal(cardLink(card('https://dev.manchestergents.com:8443/events'), SITE).type, 'external');
});

test('cardLink: anything but http and https is no link at all', () => {
  assert.equal(cardLink(card('javascript:alert(1)'), SITE), null);
  assert.equal(cardLink(card('data:text/html,hi'), SITE), null);
  assert.equal(cardLink(card('mailto:someone@example.com'), SITE), null);
  assert.equal(cardLink(card('not a url'), SITE), null);
  assert.equal(cardLink(card(''), SITE), null);
  assert.equal(cardLink(null, SITE), null);
  assert.equal(cardLink({ url: 42 }, SITE), null);
});

test('cardLink: with no site host known, every http(s) link opens in a new tab', () => {
  assert.equal(cardLink(card('https://dev.manchestergents.com/events'), '').type, 'external');
  assert.equal(cardLink(card('https://dev.manchestergents.com/events'), undefined).type, 'external');
});

test('isSiteRoute: the pages members can open', () => {
  for (const path of ['/', '/events', '/events/latest', '/events/x', '/events/x/photos', '/members', '/members/x', '/chat', '/profile', '/dashboard', '/notifications', '/guidelines', '/privacy', '/photo-notice', '/get-the-app', '/get-the-app/ios', '/get-the-app/android', '/delete-account']) {
    assert.equal(isSiteRoute(path), true, path);
  }
  for (const path of ['/admin', '/admin/members', '/events/x/admin', '/events/x/admin/door', '/events/x/assets', '/api/health', '/login', '/x', '/members/x/y', '//example.com', '']) {
    assert.equal(isSiteRoute(path), false, path);
  }
});

test('previewImage: only our own preview-picture route, exactly', () => {
  const good = '/api/v1/link-preview/abc_DEF-123/image?v=0123456789ab';
  assert.equal(previewImage(good), good);
  for (const bad of [
    null,
    undefined,
    '',
    42,
    'https://example.com/api/v1/link-preview/abc/image?v=0123456789ab',
    '//example.com/api/v1/link-preview/abc/image?v=0123456789ab',
    '/api/v1/link-preview/abc/image',
    '/api/v1/link-preview/abc/image?v=0123456789AB',
    '/api/v1/link-preview/abc/image?v=0123456789a',
    '/api/v1/link-preview/abc/image?v=0123456789abc',
    '/api/v1/link-preview/abc/image?v=0123456789ab&x=1',
    '/api/v1/link-preview/../me/image?v=0123456789ab',
    '/api/v1/link-preview/a%2Fb/image?v=0123456789ab',
    '/api/v1/link-preview/abc/image?v=0123456789ab\n',
    '/api/v1/link-preview//image?v=0123456789ab',
    ' /api/v1/link-preview/abc/image?v=0123456789ab'
  ]) {
    assert.equal(previewImage(bad), null, String(bad));
  }
});

test('siteLabel and cardLabel: the site name, else the host without www.', () => {
  assert.equal(siteLabel(card('https://www.example.com/a', { siteName: '  Example  ' })), 'Example');
  assert.equal(siteLabel(card('https://www.Example.com/a')), 'example.com');
  assert.equal(siteLabel(card('nonsense')), '');
  assert.equal(cardLabel(card('https://www.example.com/a', { title: 'Hello' })), 'Link: Hello, example.com');
  assert.equal(cardLabel(card('https://example.com/a', { title: 'Hello', siteName: 'Ex' })), 'Link: Hello, Ex');
});
