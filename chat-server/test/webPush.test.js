import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generateVAPIDKeys } from 'web-push';
import { sql, seed, pool } from './setup.js';
import { createStore } from '../src/store.js';
import { createWebPusher, parseWebPushNotice } from '../src/webPush.js';
import { createPusher } from '../src/push.js';

// Throwaway keys, made fresh for each run; the send is a stub, so nothing
// ever reaches a real push service.
const KEYS = generateVAPIDKeys();
const SUBJECT = 'mailto:hello@manchestergents.com';

const web = (userId, n = userId) => ({ kind: 'web', userId, endpoint: `https://fcm.googleapis.com/fcm/send/${n}-secret`, p256dh: `B${n}`, auth: `a${n}` });
const expo = (userId) => ({ kind: 'expo', userId, token: `ExponentPushToken[${userId}]` });

function pusher({ send, log, maxQueued } = {}) {
  const calls = [];
  const logged = [];
  const store = createStore(pool);
  const sender = createWebPusher({
    store,
    publicKey: KEYS.publicKey,
    privateKey: KEYS.privateKey,
    subject: SUBJECT,
    maxQueued,
    log: log || { error: (...a) => logged.push(a.join(' ')), warn: (...a) => logged.push(a.join(' ')) },
    send:
      send ||
      (async (subscription, payload, options) => {
        calls.push({ subscription, payload: JSON.parse(payload), options });
        return { statusCode: 201 };
      })
  });
  return { ...sender, calls, logged, store };
}

async function addSubscription(t) {
  await sql(
    `INSERT INTO "WebPushSubscription" ("id","userId","endpoint","p256dh","auth") VALUES ('${t.p256dh}','${t.userId}','${t.endpoint}','${t.p256dh}','${t.auth}')`
  );
}

test('web push: only browser targets, with the chat to open, grouped by chat; urgent for a day', async () => {
  const { sendPush, calls } = pusher();
  await sendPush([expo('sam'), web('sam'), web('alex')], {
    title: 'Alex',
    body: 'Pint?',
    data: { roomId: 'r 1', messageId: 'm1', url: 'mcrgents://chat/r1' },
    threadId: 'room-r1'
  });
  assert.equal(calls.length, 2);
  assert.deepEqual(calls[0].subscription, { endpoint: web('sam').endpoint, keys: { p256dh: 'Bsam', auth: 'asam' } });
  assert.deepEqual(calls[0].payload, { title: 'Alex', body: 'Pint?', url: '/chat?room=r%201', tag: 'room-r 1' });
  assert.deepEqual(calls[0].options, {
    TTL: 86400,
    urgency: 'high',
    vapidDetails: { subject: SUBJECT, publicKey: KEYS.publicKey, privateKey: KEYS.privateKey }
  });
});

test('web push: no chat means data.webPath, data.path or the home page; never an address off the site', async () => {
  const { sendPush, calls } = pusher();
  await sendPush([web('admin')], { title: 'Message reported', body: 'Reason: rude', data: { path: '/admin/reports', webPath: '/admin/chat-reports' } });
  await sendPush([web('admin')], { title: 'Message reported', body: 'Reason: rude', data: { path: '/admin/reports' } });
  await sendPush([web('admin')], { title: 'Hello', body: 'There', data: {} });
  await sendPush([web('admin')], { title: 'Hello', body: 'There', data: { path: '//evil.example/x' } });
  await sendPush([web('admin')], { title: 'Hello', body: 'There', data: { path: 'https://evil.example/x' } });
  assert.deepEqual(
    calls.map((c) => c.payload),
    [
      { title: 'Message reported', body: 'Reason: rude', url: '/admin/chat-reports' },
      { title: 'Message reported', body: 'Reason: rude', url: '/admin/reports' },
      { title: 'Hello', body: 'There', url: '/' },
      { title: 'Hello', body: 'There', url: '/' },
      { title: 'Hello', body: 'There', url: '/' }
    ]
  );
});

test('web push: long titles and bodies are cut, by whole characters', async () => {
  const { sendPush, calls } = pusher();
  await sendPush([web('sam')], { title: '🥃'.repeat(200), body: 'x'.repeat(1000), data: {} });
  const { title, body } = calls[0].payload;
  assert.equal([...title].length, 120);
  assert.ok(title.endsWith('…'));
  assert.ok([...title].slice(0, -1).every((c) => c === '🥃'));
  assert.equal([...body].length, 240);
  assert.ok(Buffer.byteLength(JSON.stringify(calls[0].payload)) < 3000);
});

test('web push: a subscription the push service says is gone is deleted; other failures are logged by host only', async () => {
  await seed();
  const gone = web('sam', 'gone');
  const missing = web('alex', 'missing');
  const broken = web('outsider', 'broken');
  const fine = web('admin', 'fine');
  for (const t of [gone, missing, broken, fine]) await addSubscription(t);
  const status = { [gone.endpoint]: 410, [missing.endpoint]: 404, [broken.endpoint]: 500 };
  const { sendPush, logged } = pusher({
    send: async (subscription) => {
      const code = status[subscription.endpoint];
      if (!code) return { statusCode: 201 };
      throw Object.assign(new Error(`Received unexpected response code ${subscription.endpoint}`), { statusCode: code, endpoint: subscription.endpoint });
    }
  });
  await sendPush([gone, missing, broken, fine], { title: 't', body: 'b', data: {} });
  assert.equal(await sql(`SELECT string_agg("userId", ',' ORDER BY "userId") FROM "WebPushSubscription"`), 'admin,outsider');
  assert.equal(logged.length, 1);
  assert.match(logged[0], /fcm\.googleapis\.com/);
  assert.ok(!logged.some((l) => l.includes('secret')), 'the endpoint itself is never logged');
});

test('web push: only to the browsers’ own push services, never anywhere else', async () => {
  const { sendPush, calls, logged } = pusher();
  const at = (endpoint) => ({ ...web('sam'), endpoint });
  const allowed = [
    'https://fcm.googleapis.com/fcm/send/abc',
    'https://updates.push.services.mozilla.com/wpush/v2/abc',
    'https://web.push.apple.com/abc',
    'https://wns2-db5p.notify.windows.com/w/?token=abc'
  ];
  const refused = [
    'http://fcm.googleapis.com/fcm/send/abc',
    'https://192.168.68.27/abc',
    'https://localhost/abc',
    'https://[::1]/abc',
    'https://fcm.googleapis.com.evil.example/abc',
    'https://evilfcm.googleapis.com.example/abc',
    'https://fcm.googleapis.com:8443/abc',
    'https://user@fcm.googleapis.com/abc',
    'not a url'
  ];
  await sendPush([...allowed, ...refused].map(at), { title: 't', body: 'b', data: {} });
  assert.deepEqual(
    calls.map((c) => c.subscription.endpoint),
    allowed
  );
  assert.equal(logged.length, 1, 'one line for the skipped ones');
});

test('web push: at most ten sends at once', async () => {
  let inFlight = 0;
  let most = 0;
  let count = 0;
  const { sendPush } = pusher({
    send: async () => {
      inFlight += 1;
      most = Math.max(most, inFlight);
      await new Promise((r) => setTimeout(r, 2));
      inFlight -= 1;
      count += 1;
      return { statusCode: 201 };
    }
  });
  await sendPush(
    Array.from({ length: 35 }, (_, i) => web(`u${i}`)),
    { title: 't', body: 'b', data: {} }
  );
  assert.equal(count, 35);
  assert.equal(most, 10);
});

// A stub send that holds each request open a moment and counts how many are open at once.
function slowSend() {
  const stats = { inFlight: 0, most: 0, count: 0 };
  const send = async () => {
    stats.inFlight += 1;
    stats.most = Math.max(stats.most, stats.inFlight);
    await new Promise((r) => setTimeout(r, 2));
    stats.inFlight -= 1;
    stats.count += 1;
    return { statusCode: 201 };
  };
  return { stats, send };
}

test('web push: at most ten at once across overlapping sends, each resolving when its own are done', async () => {
  await seed();
  for (let i = 0; i < 30; i++) await addSubscription(web(i % 2 ? 'sam' : 'alex', `n${i}`));
  const { stats, send } = slowSend();
  const { toUsers, sendPush } = pusher({ send });
  // Back-to-back notices from the website (a big announcement), and a chat send meanwhile.
  let chatDoneAt = null;
  const chat = sendPush([web('outsider', 'chat')], { title: 't', body: 'b', data: { roomId: 'r1' } }).then(() => (chatDoneAt = stats.count));
  await Promise.all([toUsers(['sam'], { title: 't', body: 'b', path: '/' }), toUsers(['alex'], { title: 't', body: 'b', path: '/' }), chat]);
  assert.equal(stats.count, 31);
  assert.equal(stats.most, 10, 'one limit for the whole pusher');
  assert.ok(chatDoneAt < 31, 'the chat send resolved once its own send was done, not after everyone’s');
});

test('web push: the waiting line is bounded; sends past it are dropped and logged', async () => {
  const { stats, send } = slowSend();
  const { sendPush, logged } = pusher({ send, maxQueued: 5 });
  const targets = (n, from) => Array.from({ length: n }, (_, i) => web(`u${from + i}`));
  // Ten start at once, five wait, and the rest of the second call is dropped.
  await Promise.all([sendPush(targets(12, 0), { title: 't', body: 'b', data: {} }), sendPush(targets(12, 100), { title: 't', body: 'b', data: {} })]);
  assert.equal(stats.count, 15);
  assert.equal(logged.length, 1);
  assert.match(logged[0], /dropped 9/);
});

test('web push: website sends go to every browser the members have, not urgent', async () => {
  await seed();
  for (const t of [web('sam', 's1'), web('sam', 's2'), web('alex', 'a1'), web('outsider', 'o1')]) await addSubscription(t);
  const { toUsers, calls } = pusher();
  await toUsers(['sam', 'alex', 'admin'], { title: 'See you at the Lodge', body: 'Doors at 7', path: '/events/lodge-jan' });
  assert.deepEqual(calls.map((c) => c.subscription.endpoint).sort(), [web('alex', 'a1'), web('sam', 's1'), web('sam', 's2')].map((t) => t.endpoint).sort());
  assert.deepEqual(calls[0].payload, { title: 'See you at the Lodge', body: 'Doors at 7', url: '/events/lodge-jan' });
  assert.equal(calls[0].options.urgency, 'normal');
  assert.equal(calls[0].options.TTL, 86400);

  await toUsers(['sam'], { title: 't', body: 'b', path: '//evil.example' });
  assert.equal(calls.at(-1).payload.url, '/');

  await toUsers(['sam'], { title: 'New report', body: 'b', path: '/admin/chat-reports', urgent: true });
  assert.equal(calls.at(-1).options.urgency, 'high');
  const notice = { userIds: ['sam'], title: 't', body: 'b', path: '/' };
  assert.equal(parseWebPushNotice({ ...notice, urgent: true }).msg.urgent, true);
  assert.ok(!('urgent' in parseWebPushNotice({ ...notice, urgent: 'yes' }).msg));
});

test('web push: the keys must be valid', () => {
  const store = createStore(pool);
  assert.throws(() => createWebPusher({ store, publicKey: 'nope', privateKey: KEYS.privateKey, subject: SUBJECT }));
  assert.throws(() => createWebPusher({ store, publicKey: KEYS.publicKey, privateKey: '', subject: SUBJECT }));
});

test('expo push: browser targets are left out; targets without a kind still count as phones', async () => {
  const realFetch = globalThis.fetch;
  const bodies = [];
  globalThis.fetch = async (url, init) => {
    bodies.push(JSON.parse(init.body));
    return { json: async () => ({ data: [] }) };
  };
  try {
    const sendPush = createPusher({ store: createStore(pool), log: { error: () => {} } });
    await sendPush([expo('sam'), web('alex'), { userId: 'old', token: 'ExponentPushToken[old]' }], { title: 't', body: 'b', data: {} });
    assert.deepEqual(
      bodies[0].map((m) => m.to),
      ['ExponentPushToken[sam]', 'ExponentPushToken[old]']
    );
    await sendPush([web('alex')], { title: 't', body: 'b', data: {} });
    assert.equal(bodies.length, 1, 'no call to Expo for browsers only');
  } finally {
    globalThis.fetch = realFetch;
  }
});

test('expo push: urgent ones are high priority and time sensitive; refusals are logged without the token', async (t) => {
  const bodies = [];
  const logged = [];
  t.mock.method(globalThis, 'fetch', async (url, init) => (bodies.push(...JSON.parse(init.body)), Response.json({ data: [{ status: 'error', message: 'ExponentPushToken[sam] is wrong', details: { error: 'InvalidCredentials' } }] })));
  const sendPush = createPusher({ store: createStore(pool), log: { error: (...a) => logged.push(a.join(' ')) } });
  await sendPush([expo('sam')], { title: 't', body: 'b', data: {}, urgent: true });
  await sendPush([expo('sam')], { title: 't', body: 'b', data: {} });
  assert.equal(bodies[0].priority, 'high');
  assert.equal(bodies[0].interruptionLevel, 'time-sensitive');
  assert.ok(!('priority' in bodies[1]) && !('interruptionLevel' in bodies[1]));
  assert.match(logged[0], /InvalidCredentials/);
  assert.doesNotMatch(logged.join(' '), /ExponentPushToken/);
});
