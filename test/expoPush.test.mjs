// What the website sends Expo for a notification (npm run test:unit).
import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { db, load, notices, reset } from './helpers/site.mjs';

const { pushToUsers } = await load('lib/expoPush.js');
const TOKEN = 'ExponentPushToken[leo]';

beforeEach(async () => {
  reset();
  db.notification = { createMany: async () => ({}) };
  await db.pushToken.create({ data: { userId: 'leo', token: TOKEN } });
  await db.webPushSubscription.create({ data: { userId: 'leo', endpoint: 'https://fcm.googleapis.com/x' } });
});

const send = async (t, msg, reply = { data: [{ status: 'ok' }] }, status = 200) => {
  const sent = [];
  t.mock.method(globalThis, 'fetch', async (_url, { body }) => (sent.push(...JSON.parse(body)), Response.json(reply, { status })));
  const delivered = await pushToUsers(['leo'], { title: 't', body: 'b', data: { path: '/admin/reports' }, ...msg });
  return { sent, delivered };
};

test('urgent: high priority and time sensitive, in phones and browsers', async (t) => {
  const { sent, delivered } = await send(t, { urgent: true });
  assert.equal(delivered, 1);
  assert.equal(sent[0].priority, 'high');
  assert.equal(sent[0].interruptionLevel, 'time-sensitive');
  assert.equal(sent[0].channelId, 'chat', 'the only channel every Android copy has');
  assert.equal(notices[0].urgent, true);
});

test('anything else is sent as before', async (t) => {
  const { sent } = await send(t, {});
  assert.deepEqual(Object.keys(sent[0]).sort(), ['body', 'channelId', 'data', 'sound', 'title', 'to']);
  assert.ok(!('urgent' in notices[0]));
});

test('a refused push is logged, without the phone’s token', async (t) => {
  const logged = [];
  t.mock.method(console, 'error', (...args) => logged.push(args.join(' ')));
  await send(t, {}, { data: [{ status: 'error', message: `${TOKEN} is wrong`, details: { error: 'InvalidCredentials' } }] });
  await send(t, {}, { errors: [{ code: 'UNAUTHORIZED' }] }, 401);
  assert.equal(logged.length, 2);
  assert.match(logged[0], /InvalidCredentials/);
  assert.match(logged[1], /401.*UNAUTHORIZED/);
  assert.doesNotMatch(logged.join(' '), /ExponentPushToken/);
});
