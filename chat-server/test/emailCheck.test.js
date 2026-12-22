// The email check at sign-up: members who haven't confirmed their address
// (User.emailVerifiedAt null) get no chat pushes and no connection.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CONFIRM_EMAILS, pool, sql, setup } from './setup.js';
import { createStore } from '../src/store.js';

const unconfirm = (id) => sql(`UPDATE "User" SET "emailVerifiedAt" = NULL WHERE "id" = '${id}'`);
const confirm = (id) => sql(`UPDATE "User" SET "emailVerifiedAt" = now() WHERE "id" = '${id}'`);

// Sam and Olly each have a phone and a browser; so does the admin.
async function start(options) {
  const all = await setup(options);
  await sql(`INSERT INTO "PushToken" ("id","userId","token","platform","updatedAt") VALUES ('p3','admin','ExponentPushToken[leo]','ios',now());
    INSERT INTO "WebPushSubscription" ("id","userId","endpoint","p256dh","auth")
      SELECT 'w' || u, u, 'https://fcm.googleapis.com/fcm/send/' || u, 'B' || u, 'a' || u FROM unnest(ARRAY['sam','outsider','admin']) u`);
  // Who the pushes since the last look went to, as "sam expo".
  const pushed = () => all.pushes.splice(0).flatMap((p) => p.targets.map((t) => `${t.userId} ${t.kind}`)).sort();
  return { ...all, pushed };
}
const both = (...ids) => ids.flatMap((id) => [`${id} expo`, `${id} web`]).sort();

// Each way a chat push goes out, and who gets it when everyone's confirmed.
const PATHS = {
  'an event chat message': async ({ connect, say }) => {
    const alex = await connect('alex');
    await say(alex, { type: 'join', eventId: 'ev1' });
    await say(alex, { type: 'send', roomId: alex.last('joined').roomId, clientId: 'e1', body: 'Evening' });
    return both('sam');
  },
  'a DM': async ({ connect, say }) => {
    const alex = await connect('alex');
    await say(alex, { type: 'dm', userId: 'sam' });
    await say(alex, { type: 'send', roomId: alex.last('joined').roomId, clientId: 'd1', body: 'Pint?' });
    return both('sam');
  },
  'a group message': async ({ connect, say }) => {
    const alex = await connect('alex');
    await say(alex, { type: 'create_group', title: 'Pre-drinks', userIds: ['sam', 'outsider'] });
    await say(alex, { type: 'send', roomId: alex.last('joined').roomId, clientId: 'g1', body: 'Where to?' });
    return both('sam', 'outsider');
  },
  'a mention': async ({ connect, say }) => {
    const alex = await connect('alex');
    await say(alex, { type: 'join', roomId: 'community' });
    const mentions = [{ userId: 'sam', offset: 0, length: 4 }];
    await say(alex, { type: 'send', roomId: 'community', clientId: 'm1', body: '@Sam hello', mentions });
    return both('sam');
  },
  'an announcement': async ({ connect, say }) => {
    const admin = await connect('admin');
    await say(admin, { type: 'join', roomId: 'community' });
    await say(admin, { type: 'announce', roomId: 'community', clientId: 'a1', body: 'New night' });
    return both('sam', 'outsider');
  },
  'a reaction': async ({ connect, say, store, pushes }) => {
    const alex = await connect('alex');
    await say(alex, { type: 'dm', userId: 'sam' });
    const { roomId } = alex.last('joined');
    const { message } = await store.insertMessage({ roomId, userId: 'sam', kind: 'TEXT', body: 'Pint?', clientId: 'r1' });
    pushes.length = 0;
    await say(alex, { type: 'react', messageId: message.id, emoji: '👍' });
    return both('sam');
  }
};

for (const [name, run] of Object.entries(PATHS)) {
  test(`${name}: pushed to confirmed members’ phones and browsers, never to an unconfirmed member’s`, async () => {
    const everyone = await start();
    const expected = await run(everyone);
    assert.deepEqual(everyone.pushed(), expected);

    const some = await start();
    await unconfirm('sam');
    await run(some);
    assert.deepEqual(some.pushed(), expected.filter((t) => !t.startsWith('sam ')));
  });
}

test('a mention that was allowed just before they changed address still isn’t pushed', async () => {
  const { store } = await start();
  assert.equal((await store.mentionPushTargets(['sam', 'outsider'], 'alex')).length, 4);
  await unconfirm('sam');
  assert.deepEqual((await store.mentionPushTargets(['sam', 'outsider'], 'alex')).map((t) => t.userId), ['outsider', 'outsider']);
});

test('report alerts and the website’s browser sends leave them out too', async () => {
  const { store } = await start();
  assert.equal((await store.adminPushTargets()).length, 2);
  assert.equal((await store.webPushSubscriptions(['sam', 'admin'])).length, 2);
  await unconfirm('admin');
  assert.deepEqual(await store.adminPushTargets(), []);
  assert.deepEqual((await store.webPushSubscriptions(['sam', 'admin'])).map((t) => t.userId), ['sam']);
});

test('a chat token doesn’t get an unconfirmed member in; it does once they’ve confirmed', async () => {
  const { connect, say } = await start();
  await unconfirm('sam');
  const sam = await connect('sam');
  assert.equal(sam.last('ready'), undefined);
  assert.equal(sam.last('error').code, 'email_unverified');
  await say(sam, { type: 'join', eventId: 'ev1' });
  assert.equal(sam.last('error').code, 'unauthenticated');
  assert.equal(sam.last('joined'), undefined);

  await confirm('sam');
  assert.ok((await connect('sam')).last('ready'));
});

test('changing address closes all the member’s open chats at once, and nobody else’s', async () => {
  const { hub, connect, say, pushed } = await start();
  const closed = [];
  const open = async (id, name) => {
    const c = await connect(id);
    c.close = () => closed.push(name);
    await say(c, { type: 'join', eventId: 'ev1' });
    return c;
  };
  const phone = await open('sam', 'phone');
  const laptop = await open('sam', 'laptop');
  const alex = await open('alex', 'alex');
  const { roomId } = alex.last('joined');

  // Any other change leaves them connected.
  await hub.onUserChanged({ userId: 'sam' });
  assert.deepEqual(closed, []);

  await unconfirm('sam');
  await hub.onUserChanged({ userId: 'sam' });
  assert.deepEqual(closed.sort(), ['laptop', 'phone']);

  // The sockets are still closing: nothing more in or out.
  const seen = [phone.inbox.length, laptop.inbox.length];
  await say(phone, { type: 'send', roomId, clientId: 's1', body: 'Still here' });
  await say(alex, { type: 'send', roomId, clientId: 's2', body: 'Evening' });
  assert.deepEqual([phone.inbox.length, laptop.inbox.length], seen);
  assert.equal(await sql(`SELECT count(*) FROM "ChatMessage" WHERE "userId" = 'sam'`), '0');
  assert.equal(alex.last('sent').message.body, 'Evening');
  assert.deepEqual(pushed(), []);

  await confirm('sam');
  const back = await connect('sam');
  await say(back, { type: 'join', roomId });
  assert.equal(back.last('joined').messages.at(-1).body, 'Evening');
});

test('before the website’s migration adds the column, everyone counts as confirmed', async () => {
  await sql(`ALTER TABLE "User" DROP COLUMN "emailVerifiedAt"`);
  try {
    for (const run of Object.values(PATHS)) {
      const all = await start();
      const expected = await run(all);
      assert.deepEqual(all.pushed(), expected);
    }
    const { hub, connect, store } = await start();
    const sam = await connect('sam');
    assert.ok(sam.last('ready'));
    sam.close = () => assert.fail('closed');
    await hub.onUserChanged({ userId: 'sam' });
    assert.equal((await store.adminPushTargets()).length, 2);
    assert.equal((await createStore(pool).webPushSubscriptions(['sam', 'admin'])).length, 2);
  } finally {
    await sql(`ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "emailVerifiedAt" TIMESTAMP(3); ${CONFIRM_EMAILS}`);
  }
});
