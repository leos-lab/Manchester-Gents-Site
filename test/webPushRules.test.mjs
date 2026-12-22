// Unit tests for lib/webPushRules.js (npm run test:unit). No database.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseSubscription, isPushServiceEndpoint, webPushNotices, webPushPath, eventIdOf, cut, browserOnlyIds } from '../lib/webPushRules.js';

// The shape of a real PushSubscription.toJSON() (random values).
const P256DH = 'B' + 'A1b2_C3-d4'.repeat(8) + 'xyzwvu';
const AUTH = 'Zx9_Yw8-Vu7tS6rQ5pO4nM';
const ENDPOINT = 'https://fcm.googleapis.com/fcm/send/abc:def';

test('subscriptions: a browser’s subscription is accepted, keys unpadded, user agent cut', () => {
  assert.equal(P256DH.length, 87);
  assert.equal(AUTH.length, 22);
  const { subscription } = parseSubscription({ endpoint: ENDPOINT, keys: { p256dh: `${P256DH}=`, auth: `${AUTH}==` } }, 'x'.repeat(400));
  assert.deepEqual(subscription, { endpoint: ENDPOINT, p256dh: P256DH, auth: AUTH, userAgent: 'x'.repeat(255) });
  assert.equal(parseSubscription({ endpoint: ENDPOINT, keys: { p256dh: P256DH, auth: AUTH } }).subscription.userAgent, null);
});

test('subscriptions: the endpoint must be https on a browser push service', () => {
  for (const endpoint of [
    'https://fcm.googleapis.com/fcm/send/x',
    'https://updates.push.services.mozilla.com/wpush/v2/x',
    'https://web.push.apple.com/x',
    'https://wns2-db5p.notify.windows.com/w/?token=x'
  ]) {
    assert.ok(isPushServiceEndpoint(endpoint), endpoint);
  }
  for (const endpoint of [
    'http://fcm.googleapis.com/fcm/send/x',
    'https://192.168.68.27/x',
    'https://localhost/x',
    'https://[::1]/x',
    'https://fcm.googleapis.com.evil.example/x',
    'https://fcm.googleapis.com:8443/x',
    'https://me@fcm.googleapis.com/x',
    `https://fcm.googleapis.com/${'x'.repeat(1024)}`,
    'nope',
    '',
    null,
    42
  ]) {
    assert.equal(isPushServiceEndpoint(endpoint), false, String(endpoint).slice(0, 60));
    assert.equal(parseSubscription({ endpoint, keys: { p256dh: P256DH, auth: AUTH } }).error, 'Invalid subscription endpoint.');
  }
});

test('subscriptions: keys must be there and the right length', () => {
  const bad = [
    {},
    { p256dh: P256DH },
    { auth: AUTH },
    { p256dh: P256DH.slice(1), auth: AUTH },
    { p256dh: `C${P256DH.slice(1)}`, auth: AUTH },
    { p256dh: P256DH, auth: AUTH.slice(1) },
    { p256dh: P256DH, auth: `${AUTH}a` },
    { p256dh: P256DH.replace('A', '+'), auth: AUTH },
    { p256dh: P256DH, auth: AUTH.replace('Z', '/') },
    { p256dh: 5, auth: AUTH }
  ];
  for (const keys of bad) assert.equal(parseSubscription({ endpoint: ENDPOINT, keys }).error, 'Invalid subscription keys.', JSON.stringify(keys));
  assert.equal(parseSubscription({ endpoint: ENDPOINT }).error, 'Invalid subscription keys.');
  assert.equal(parseSubscription(null).error, 'Invalid subscription endpoint.');
});

test('relay notices: every one fits in pg_notify, at most 150 members each, title and body cut', () => {
  const ids = Array.from({ length: 1000 }, (_, i) => `cm${String(i).padStart(23, '0')}`);
  const notices = webPushNotices([...ids, ids[0]], { title: '📣 '.repeat(200), body: '🥃'.repeat(1000), path: '/events/x' });
  assert.deepEqual(
    notices.flatMap((n) => n.userIds),
    ids,
    'everyone once, in order'
  );
  for (const n of notices) {
    assert.ok(Buffer.byteLength(JSON.stringify(n)) <= 7000);
    assert.ok(n.userIds.length <= 150);
    assert.equal(n.type, 'web_push');
    assert.equal([...n.title].length, 120);
    assert.equal([...n.body].length, 240);
    assert.equal(n.path, '/events/x');
  }
  // Long ids: the byte limit, not the count, splits them.
  const long = Array.from({ length: 300 }, (_, i) => `${'u'.repeat(60)}${i}`);
  for (const n of webPushNotices(long, { title: 't', body: 'b', path: '/' })) assert.ok(Buffer.byteLength(JSON.stringify(n)) <= 7000);
  assert.deepEqual(webPushNotices([], { title: 't', body: 'b', path: '/' }), []);
  assert.equal(webPushNotices(['a'], { title: 't', body: 'b' })[0].path, '/');
});

test('cut: short text is kept; long text ends in an ellipsis, by whole characters', () => {
  assert.equal(cut('Doors at 7', 120), 'Doors at 7');
  assert.equal(cut('🥃🥃🥃', 2), '🥃…');
  assert.equal(cut(null, 5), '');
});

test('paths: the website page each existing notification opens', () => {
  // Announcements: the community chat, or the night's page.
  assert.equal(webPushPath({ roomId: 'community' }), '/chat?room=community');
  assert.equal(webPushPath({ eventId: 'ev1', path: '/event/ev1' }, 'lodge-jan'), '/events/lodge-jan');
  // Reminders and "you're going" (eventId, with an app path or an app url).
  assert.equal(webPushPath({ eventId: 'ev1', url: 'mcrgents://event/ev1' }, 'lodge-jan'), '/events/lodge-jan');
  assert.equal(webPushPath({ eventId: 'ev1' }, null), '/', 'an event that has gone opens the home page');
  // Admin alerts.
  assert.equal(webPushPath({ path: '/admin/reports' }), '/admin/chat-reports');
  assert.equal(webPushPath({ path: '/admin/event/ev1' }), '/admin');
  assert.equal(webPushPath({ path: '/admin/member/u1' }), '/admin');
  assert.equal(webPushPath({ path: '/admin/beta' }), '/admin');
  // App chat paths, website paths, and nothing at all.
  assert.equal(webPushPath({ path: '/chat/r 1' }), '/chat?room=r%201');
  assert.equal(webPushPath({ path: '/events/lodge-jan' }), '/events/lodge-jan');
  assert.equal(webPushPath({ path: '/chat' }), '/', 'never the chat without a chat');
  assert.equal(webPushPath({ path: '//evil.example/x' }), '/');
  assert.equal(webPushPath({ path: 'https://evil.example/events/x' }), '/');
  assert.equal(webPushPath({}), '/');
  assert.equal(webPushPath(undefined), '/');
  assert.equal(webPushPath({ path: '/somewhere-new' }), '/');
});

test('paths: which event a notification is about', () => {
  assert.equal(eventIdOf({ path: '/event/ev1' }), 'ev1');
  assert.equal(eventIdOf({ eventId: 'ev2', url: 'mcrgents://event/ev2' }), 'ev2');
  assert.equal(eventIdOf({ roomId: 'community' }), null);
  assert.equal(eventIdOf(undefined), null);
});

test('new nights: browsers of members the app push doesn’t reach, each once', () => {
  // Sam and Alex have the app (pushToUsers relays to their browsers too); Olly
  // and Leo have browsers only, Olly with two.
  assert.deepEqual(browserOnlyIds(['sam', 'alex', 'sam'], ['olly', 'sam', 'leo', 'olly']), ['olly', 'leo']);
  assert.deepEqual(browserOnlyIds([], ['olly']), ['olly']);
  assert.deepEqual(browserOnlyIds(['sam'], []), []);
  assert.deepEqual(browserOnlyIds(undefined, undefined), []);
});

// Drift guard: the chat server sends to the endpoints the website accepted,
// so the two allowlists must be the same list.
test('the website and the chat server allow the same push services', async () => {
  const hostsIn = (file) => {
    const match = readFileSync(new URL(file, import.meta.url), 'utf8').match(/const PUSH_SERVICE_HOSTS = (\[[^\]]*\]);/);
    assert.ok(match, `${file} declares PUSH_SERVICE_HOSTS`);
    return JSON.parse(match[1].replace(/'/g, '"'));
  };
  const website = hostsIn('../lib/webPushRules.js');
  assert.deepEqual(hostsIn('../chat-server/src/pushServices.js'), website);
  assert.ok(website.length > 0);

  const server = await import('../chat-server/src/pushServices.js');
  for (const endpoint of [
    ...website.map((host) => `https://${host}/x`),
    ...website.map((host) => `https://edge.${host}/x`),
    'https://evil.example/x',
    'https://fcm.googleapis.com.evil.example/x',
    'http://fcm.googleapis.com/x',
    'https://fcm.googleapis.com:8443/x',
    'https://192.168.68.27/x',
    ''
  ]) {
    assert.equal(server.isPushServiceEndpoint(endpoint), isPushServiceEndpoint(endpoint), endpoint);
  }
});
