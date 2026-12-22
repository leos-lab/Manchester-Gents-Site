// Browser notifications on the website: when the chat's banner shows, which
// devices need the Home Screen first, whether a subscription is for the
// current key, and where a tapped notification may go. Pure rules in
// lib/webNotify.js (components/chat/NotificationsBanner.js, ServiceWorker.js
// and ChatApp.js use them).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  DISMISSED_KEY,
  HOME_SCREEN_TEXT,
  OWNER_KEY,
  subscriptionAction,
  TURN_ON_TEXT,
  bannerView,
  isAppleMobile,
  isStandalone,
  keyBytes,
  keyChanged,
  openTarget
} from '../lib/webNotify.js';

const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Mobile/15E148 Safari/604.1';
const IPAD_OLD = 'Mozilla/5.0 (iPad; CPU OS 15_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/15.0 Mobile/15E148 Safari/604.1';
const MAC = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Safari/605.1.15';
const CHROME_IOS = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0.6778.73 Mobile/15E148 Safari/604.1';
const ANDROID = 'Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36';
const WINDOWS = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

test('the exact words and the storage key', () => {
  assert.equal(TURN_ON_TEXT, 'Turn on notifications');
  assert.equal(HOME_SCREEN_TEXT, 'Add Manchester Gents to your Home Screen to get notifications');
  assert.equal(DISMISSED_KEY, 'mg.notify.dismissed');
});

test('isAppleMobile: iPhone, iPod and iPad, including an iPad that says it is a Mac', () => {
  assert.equal(isAppleMobile({ userAgent: IPHONE, maxTouchPoints: 5 }), true);
  assert.equal(isAppleMobile({ userAgent: CHROME_IOS, maxTouchPoints: 5 }), true);
  assert.equal(isAppleMobile({ userAgent: IPAD_OLD, maxTouchPoints: 5 }), true);
  assert.equal(isAppleMobile({ userAgent: 'Mozilla/5.0 (iPod touch; CPU iPhone OS 15_0 like Mac OS X)', maxTouchPoints: 5 }), true);
  // iPadOS 13+ asks for desktop sites: a Mac user agent, but a touch screen.
  assert.equal(isAppleMobile({ userAgent: MAC, platform: 'MacIntel', maxTouchPoints: 5 }), true);
  // A real Mac has no touch screen (0, or 1 on some setups).
  assert.equal(isAppleMobile({ userAgent: MAC, platform: 'MacIntel', maxTouchPoints: 0 }), false);
  assert.equal(isAppleMobile({ userAgent: MAC, platform: 'MacIntel', maxTouchPoints: 1 }), false);
  assert.equal(isAppleMobile({ userAgent: ANDROID, maxTouchPoints: 5 }), false);
  assert.equal(isAppleMobile({ userAgent: WINDOWS, maxTouchPoints: 10 }), false);
  assert.equal(isAppleMobile({}), false);
  assert.equal(isAppleMobile(), false);
});

test('isStandalone: opened from the Home Screen, by either signal', () => {
  assert.equal(isStandalone({ navigatorStandalone: true, displayModeStandalone: false }), true);
  assert.equal(isStandalone({ navigatorStandalone: undefined, displayModeStandalone: true }), true);
  assert.equal(isStandalone({ navigatorStandalone: false, displayModeStandalone: false }), false);
  assert.equal(isStandalone({}), false);
  assert.equal(isStandalone(), false);
});

const base = {
  supported: true,
  permission: 'default',
  dismissed: false,
  publicKey: 'BKey',
  waiting: false,
  appleMobile: false,
  standalone: false,
  failed: false,
  closed: false
};
const view = (extra) => bannerView({ ...base, ...extra });

test('bannerView: offers to turn them on when the browser can and hasn’t been asked', () => {
  assert.equal(view({}), 'turnOn');
  // An iPhone or iPad opened from the Home Screen is a normal browser here.
  assert.equal(view({ appleMobile: true, standalone: true }), 'turnOn');
});

test('bannerView: hidden once asked, dismissed, waiting, closed, or while web push is off', () => {
  assert.equal(view({ permission: 'granted' }), 'hidden');
  assert.equal(view({ permission: 'denied' }), 'hidden');
  assert.equal(view({ dismissed: true }), 'hidden');
  // The read receipts note (or another dialog or menu) comes first.
  assert.equal(view({ waiting: true }), 'hidden');
  // Closed for this visit (the browser's prompt was closed without an answer).
  assert.equal(view({ closed: true }), 'hidden');
  assert.equal(view({ publicKey: null }), 'hidden');
  assert.equal(view({ publicKey: '' }), 'hidden');
  assert.equal(view({ supported: false }), 'hidden');
  assert.equal(view({ appleMobile: true, standalone: true, supported: false }), 'hidden');
});

test('bannerView: iPhone and iPad in a browser tab explain the Home Screen instead', () => {
  // Safari has no Notification or PushManager in a tab, so "unsupported" too.
  assert.equal(view({ appleMobile: true, standalone: false, supported: false, permission: undefined }), 'homeScreen');
  assert.equal(view({ appleMobile: true, standalone: false }), 'homeScreen');
  // The same rules hide it.
  assert.equal(view({ appleMobile: true, dismissed: true }), 'hidden');
  assert.equal(view({ appleMobile: true, waiting: true }), 'hidden');
  assert.equal(view({ appleMobile: true, publicKey: null }), 'hidden');
});

test('bannerView: allowed in this browser but not for this member (a shared computer): offered again, same words', () => {
  assert.equal(view({ permission: 'granted', subscribed: false }), 'turnOn');
  assert.equal(view({ permission: 'granted', subscribed: true }), 'hidden');
  assert.equal(view({ permission: 'granted', subscribed: false, dismissed: true }), 'hidden');
  assert.equal(view({ permission: 'denied', subscribed: false }), 'hidden');
});

test('subscriptionAction: whose this browser’s notifications are decides what a load does', () => {
  assert.equal(OWNER_KEY, 'mg.notify.owner');
  const act = (extra) => subscriptionAction({ status: 'authenticated', userId: 'alex', owner: 'alex', permission: 'granted', hasSubscription: true, ...extra });
  assert.equal(act({}), 'resave', 'his own: saved again (or made again if gone)');
  assert.equal(act({ hasSubscription: false }), 'resave');
  assert.equal(act({ owner: 'sam' }), 'release', 'someone else’s: removed, and the banner offers');
  assert.equal(act({ owner: null }), 'release', 'nobody’s known: removed too');
  assert.equal(act({ owner: 'sam', hasSubscription: false }), 'none', 'nothing to remove; the banner offers');
  assert.equal(act({ owner: null, hasSubscription: false }), 'none');
  // Storage blocked: whose it is can't be known, so it's left as it is.
  assert.equal(act({ owner: undefined }), 'none');
  assert.equal(act({ owner: undefined, hasSubscription: false }), 'none');
  assert.equal(act({ permission: 'default' }), 'none');
  assert.equal(act({ permission: 'denied', owner: 'sam' }), 'none');
  assert.equal(act({ status: 'loading' }), 'none');
  assert.equal(act({ status: 'unauthenticated', userId: null }), 'forget', 'signed out: the subscription goes');
  assert.equal(act({ status: 'unauthenticated', userId: null, hasSubscription: false, owner: null }), 'none');
  assert.equal(act({ status: 'unauthenticated', userId: null, hasSubscription: false }), 'forget', 'the owner is forgotten too');
});

test('bannerView: after a failed subscribe or save, it stays to try again', () => {
  // Permission was granted by the tap, but the subscription didn't save.
  assert.equal(view({ permission: 'granted', failed: true }), 'turnOn');
  assert.equal(view({ permission: 'granted', failed: true, dismissed: true }), 'hidden');
  assert.equal(view({ permission: 'denied', failed: true }), 'hidden');
});

// A real P-256 public key is 65 bytes; base64url, unpadded.
const KEY_BYTES = Uint8Array.from({ length: 65 }, (_, i) => (i * 37 + 4) & 255);
const KEY = Buffer.from(KEY_BYTES).toString('base64url');

test('keyBytes: base64url (with or without padding) to bytes', () => {
  assert.deepEqual(keyBytes(KEY), KEY_BYTES);
  assert.deepEqual(keyBytes(`${KEY}===`), KEY_BYTES);
  // The two characters base64url has instead of + and /.
  assert.deepEqual(keyBytes('-_8'), Uint8Array.from([0xfb, 0xff]));
});

test('keyChanged: a subscription made with another key needs a new one', () => {
  assert.equal(keyChanged(KEY_BYTES.buffer.slice(0), KEY), false);
  assert.equal(keyChanged(KEY_BYTES, KEY), false);
  const other = KEY_BYTES.slice();
  other[10] ^= 1;
  assert.equal(keyChanged(other.buffer, KEY), true);
  assert.equal(keyChanged(KEY_BYTES.slice(0, 64).buffer, KEY), true);
  // A browser that doesn't say which key it used: leave it alone.
  assert.equal(keyChanged(null, KEY), false);
  assert.equal(keyChanged(undefined, KEY), false);
});

const ORIGIN = 'https://dev.manchestergents.com';

test('openTarget: a chat on this site opens in the chat', () => {
  assert.deepEqual(openTarget('/chat?room=abc', ORIGIN), { href: `${ORIGIN}/chat?room=abc`, path: '/chat', roomId: 'abc' });
  assert.deepEqual(openTarget(`${ORIGIN}/chat?room=${encodeURIComponent('dm:a b')}`, ORIGIN), {
    href: `${ORIGIN}/chat?room=dm%3Aa%20b`,
    path: '/chat',
    roomId: 'dm:a b'
  });
  assert.deepEqual(openTarget('/chat', ORIGIN), { href: `${ORIGIN}/chat`, path: '/chat', roomId: null });
  assert.deepEqual(openTarget('/admin/chat-reports', ORIGIN), { href: `${ORIGIN}/admin/chat-reports`, path: '/admin/chat-reports', roomId: null });
});

test('openTarget: nothing off this site, and nothing odd', () => {
  for (const raw of [
    'https://evil.example/chat?room=x',
    '//evil.example/chat',
    '/\\evil.example',
    '\t//evil.example',
    '/chat\n?room=x',
    '\u0000/chat',
    'javascript:alert(1)',
    'data:text/html,hi',
    'http://dev.manchestergents.com/chat',
    'https://dev.manchestergents.com.evil.example/chat',
    '',
    null,
    undefined,
    42,
    {}
  ]) {
    assert.equal(openTarget(raw, ORIGIN), null, JSON.stringify(raw));
  }
});
