import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sql, setup } from './setup.js';

const EMPTY = { counts: [], total: 0, mine: null };

// Alex and Sam in their DM; Sam posts "Evening all".
async function dmWithMessage() {
  const ctx = await setup();
  const alex = await ctx.connect('alex');
  const sam = await ctx.connect('sam');
  await ctx.say(alex, { type: 'dm', userId: 'sam' });
  const roomId = alex.last('joined').roomId;
  await ctx.say(sam, { type: 'join', roomId });
  await ctx.say(sam, { type: 'send', roomId, clientId: 'm1', body: 'Evening all' });
  return { ...ctx, alex, sam, roomId, messageId: sam.last('sent').message.id };
}

// Alex, Sam and the admin in the event chat; the admin posts.
async function eventRoomWithMessage() {
  const ctx = await setup();
  const alex = await ctx.connect('alex');
  const sam = await ctx.connect('sam');
  const admin = await ctx.connect('admin');
  for (const c of [alex, sam, admin]) await ctx.say(c, { type: 'join', eventId: 'ev1' });
  const roomId = alex.last('joined').roomId;
  await ctx.say(admin, { type: 'send', roomId, clientId: 'e1', body: 'Doors at 7' });
  return { ...ctx, alex, sam, admin, roomId, messageId: admin.last('sent').message.id };
}

test('reactions: one per member, picking another replaces it, null takes it off', async () => {
  const { alex, sam, say, roomId, messageId } = await dmWithMessage();

  await say(alex, { type: 'react', messageId, emoji: '🥃', ref: 'r1' });
  assert.deepEqual(alex.last('ok'), { type: 'ok', ref: 'r1' });
  await say(alex, { type: 'react', messageId, emoji: '❤️' });
  assert.equal(await sql(`SELECT count(*) FROM "ChatReaction"`), '1');
  assert.deepEqual(alex.last('reaction'), {
    type: 'reaction',
    roomId,
    messageId,
    reactions: { counts: [{ emoji: '❤️', count: 1 }], total: 1, mine: '❤️' }
  });
  assert.deepEqual(sam.last('reaction').reactions, { counts: [{ emoji: '❤️', count: 1 }], total: 1, mine: null });

  await say(alex, { type: 'react', messageId, emoji: null });
  assert.equal(await sql(`SELECT count(*) FROM "ChatReaction"`), '0');
  assert.deepEqual(sam.last('reaction').reactions, EMPTY);
  assert.deepEqual(alex.last('reaction').reactions, EMPTY);
});

test('reactions: counts by most used, then first reacted; who reacted, viewer first then newest', async () => {
  const { alex, sam, admin, say, messageId } = await eventRoomWithMessage();
  await say(alex, { type: 'react', messageId, emoji: '😂' });
  await say(sam, { type: 'react', messageId, emoji: '❤️' });
  assert.deepEqual(admin.last('reaction').reactions.counts, [
    { emoji: '😂', count: 1 },
    { emoji: '❤️', count: 1 }
  ]);
  await say(admin, { type: 'react', messageId, emoji: '❤️' });
  assert.deepEqual(alex.last('reaction').reactions, {
    counts: [
      { emoji: '❤️', count: 2 },
      { emoji: '😂', count: 1 }
    ],
    total: 3,
    mine: '😂'
  });

  await sql(
    `UPDATE "ChatReaction" SET "createdAt" = CASE "userId" WHEN 'alex' THEN '2026-12-01 10:00' WHEN 'sam' THEN '2026-12-01 10:01' ELSE '2026-12-01 10:02' END::timestamp`
  );
  await say(sam, { type: 'reactions', messageId, ref: 'p' });
  const list = sam.last('reactions');
  assert.equal(list.messageId, messageId);
  assert.equal(list.ref, 'p');
  assert.deepEqual(
    list.people.map((p) => [p.user.id, p.emoji]),
    [
      ['sam', '❤️'],
      ['admin', '❤️'],
      ['alex', '😂']
    ]
  );
  assert.deepEqual(list.people[2].user, { id: 'alex', name: 'Alex', photoUrl: null });
  assert.equal(new Date(list.people[2].at).toISOString(), new Date('2026-12-01T10:00:00Z').toISOString());
});

test('reactions: a plain-text heart counts with the emoji heart', async () => {
  const { alex, sam, say, messageId } = await eventRoomWithMessage();
  await say(alex, { type: 'react', messageId, emoji: '❤' });
  await say(sam, { type: 'react', messageId, emoji: '❤️' });
  assert.deepEqual(alex.last('reaction').reactions, { counts: [{ emoji: '❤️', count: 2 }], total: 2, mine: '❤️' });
  assert.equal(await sql(`SELECT count(DISTINCT "emoji") FROM "ChatReaction"`), '1');
});

test('reactions: anything but one emoji is refused', async () => {
  const { alex, say, messageId } = await dmWithMessage();
  for (const emoji of ['hello', '❤️❤️', undefined, 7, '👍' + '\u0301'.repeat(20), '👍\u{E0068}', '👍\u200D']) {
    await say(alex, { type: 'react', messageId, emoji });
    assert.equal(alex.last('error').code, 'bad_emoji', String(emoji));
  }
  assert.equal(await sql(`SELECT count(*) FROM "ChatReaction"`), '0');
});

test('reactions: not in chats you cannot read, not on deleted or missing messages', async () => {
  const { connect, say, sam, messageId: eventMessageId } = await eventRoomWithMessage();
  const olly = await connect('outsider');
  await say(olly, { type: 'react', messageId: eventMessageId, emoji: '👍' });
  assert.equal(olly.last('error').code, 'forbidden');
  await say(olly, { type: 'reactions', messageId: eventMessageId });
  assert.equal(olly.last('error').code, 'forbidden');

  const roomId = sam.last('joined').roomId;
  await say(sam, { type: 'send', roomId, clientId: 'gone', body: 'oops' });
  const gone = sam.last('sent').message.id;
  await say(sam, { type: 'delete', messageId: gone });
  await say(sam, { type: 'react', messageId: gone, emoji: '👍' });
  assert.equal(sam.last('error').code, 'not_found');
  await say(sam, { type: 'react', messageId: 'nope', emoji: '👍' });
  assert.equal(sam.last('error').code, 'not_found');
  assert.equal(await sql(`SELECT count(*) FROM "ChatReaction"`), '0');
});

test('reactions: not in chats you can read but not post in', async () => {
  const { alex, sam, say, messageId } = await dmWithMessage();
  await say(sam, { type: 'block', userId: 'alex' });
  await say(alex, { type: 'react', messageId, emoji: '👍' });
  assert.equal(alex.last('error').code, 'forbidden');
  assert.equal(await sql(`SELECT count(*) FROM "ChatReaction"`), '0');
});

test('reactions: not on system lines', async () => {
  const { connect, say, pushes } = await setup();
  const alex = await connect('alex');
  await say(alex, { type: 'create_group', title: 'Pre-drinks', userIds: ['sam'] });
  const line = alex.last('joined').messages.at(-1);
  assert.equal(line.kind, 'SYSTEM');
  const sam = await connect('sam');
  await say(sam, { type: 'react', messageId: line.id, emoji: '👍' });
  assert.equal(sam.last('error').code, 'not_reactable');
  assert.equal(await sql(`SELECT count(*) FROM "ChatReaction"`), '0');
  assert.equal(pushes.length, 0);
});

test('reactions: blocking hides them both ways', async () => {
  const { alex, sam, admin, say, messageId, roomId } = await eventRoomWithMessage();
  await say(sam, { type: 'block', userId: 'alex' });

  const samEvents = () => sam.inbox.filter((m) => m.type === 'reaction').length;
  const before = samEvents();
  await say(alex, { type: 'react', messageId, emoji: '🥃' });
  assert.equal(samEvents(), before, 'no reaction event from someone Sam blocked');
  assert.deepEqual(admin.last('reaction').reactions, { counts: [{ emoji: '🥃', count: 1 }], total: 1, mine: null });

  const alexEvents = alex.inbox.filter((m) => m.type === 'reaction').length;
  await say(sam, { type: 'react', messageId, emoji: '❤️' });
  assert.equal(alex.inbox.filter((m) => m.type === 'reaction').length, alexEvents, 'no reaction event from someone who blocked Alex');
  assert.equal(admin.last('reaction').reactions.total, 2);

  await say(sam, { type: 'history', roomId });
  assert.deepEqual(sam.last('history').messages.find((m) => m.id === messageId).reactions, {
    counts: [{ emoji: '❤️', count: 1 }],
    total: 1,
    mine: '❤️'
  });
  await say(alex, { type: 'history', roomId });
  assert.deepEqual(alex.last('history').messages.find((m) => m.id === messageId).reactions, {
    counts: [{ emoji: '🥃', count: 1 }],
    total: 1,
    mine: '🥃'
  });
  await say(sam, { type: 'reactions', messageId });
  assert.deepEqual(
    sam.last('reactions').people.map((p) => p.user.id),
    ['sam']
  );
  await say(alex, { type: 'reactions', messageId });
  assert.deepEqual(
    alex.last('reactions').people.map((p) => p.user.id),
    ['alex']
  );
});

test('reactions on every message: sent, message, joined, history; empty once deleted', async () => {
  const { alex, sam, say, roomId, messageId } = await dmWithMessage();
  assert.deepEqual(sam.last('sent').message.reactions, EMPTY);
  assert.deepEqual(alex.last('message').message.reactions, EMPTY);

  await say(alex, { type: 'react', messageId, emoji: '👍🏽' });
  await say(sam, { type: 'join', roomId });
  assert.deepEqual(sam.last('joined').messages.find((m) => m.id === messageId).reactions, {
    counts: [{ emoji: '👍🏽', count: 1 }],
    total: 1,
    mine: null
  });
  await say(alex, { type: 'history', roomId });
  assert.equal(alex.last('history').messages.find((m) => m.id === messageId).reactions.mine, '👍🏽');

  await say(sam, { type: 'delete', messageId });
  await say(alex, { type: 'history', roomId });
  assert.deepEqual(alex.last('history').messages.find((m) => m.id === messageId).reactions, EMPTY);
});

test('reaction pushes: to the author in DMs when away; not on removal, own messages, event chats or muted chats', async () => {
  const { alex, sam, say, pushes, roomId, messageId } = await dmWithMessage();
  assert.equal(pushes.length, 0);

  await say(alex, { type: 'react', messageId, emoji: '😂' });
  assert.equal(pushes.length, 0, 'no push while Sam is in the chat');

  await say(sam, { type: 'leave', roomId });
  await say(alex, { type: 'react', messageId, emoji: '🥃' });
  assert.equal(pushes.length, 1);
  assert.deepEqual(
    pushes[0].targets.map((t) => t.userId),
    ['sam']
  );
  assert.equal(pushes[0].msg.title, 'Alex');
  assert.equal(pushes[0].msg.body, 'reacted 🥃 to "Evening all"');
  assert.deepEqual(pushes[0].msg.data, { roomId, messageId, url: `mcrgents://chat/${roomId}` });

  await say(alex, { type: 'react', messageId, emoji: null });
  assert.equal(pushes.length, 1, 'no push for taking a reaction off');

  await say(alex, { type: 'send', roomId, clientId: 'own', body: 'Mine' });
  const afterSend = pushes.length; // the message itself pushes to Sam
  await say(alex, { type: 'react', messageId: alex.last('sent').message.id, emoji: '❤️' });
  assert.equal(pushes.length, afterSend, 'no push for reacting to your own message');

  // Long bodies are cut to 60 characters; photos and locations are named.
  const long = 'Who is up for the curry house on Wilmslow Road after the Lodge social next week?';
  await sql(`INSERT INTO "ChatMessage" ("id","roomId","userId","kind","body","imageUrl","latitude","longitude") VALUES
    ('long','${roomId}','sam','TEXT','${long}',NULL,NULL,NULL),
    ('photo','${roomId}','sam','IMAGE',NULL,'pinstripe:abc',NULL,NULL),
    ('captioned','${roomId}','sam','IMAGE','The Lodge','pinstripe:def',NULL,NULL),
    ('loc','${roomId}','sam','LOCATION',NULL,NULL,53.47,-2.24)`);
  await say(alex, { type: 'react', messageId: 'long', emoji: '❤️' });
  assert.equal(pushes.at(-1).msg.body, `reacted ❤️ to "${long.slice(0, 60)}…"`);
  await say(alex, { type: 'react', messageId: 'photo', emoji: '👍' });
  assert.equal(pushes.at(-1).msg.body, 'reacted 👍 to your photo');
  await say(alex, { type: 'react', messageId: 'captioned', emoji: '👍' });
  assert.equal(pushes.at(-1).msg.body, 'reacted 👍 to "The Lodge"');
  await say(alex, { type: 'react', messageId: 'loc', emoji: '😮' });
  assert.equal(pushes.at(-1).msg.body, 'reacted 😮 to your location');
  const count = pushes.length;

  await say(sam, { type: 'mute', roomId, muted: true });
  await say(alex, { type: 'react', messageId, emoji: '😂' });
  assert.equal(pushes.length, count, 'muted chats send no reaction pushes');

  // Event chats are too busy for reaction pushes.
  await say(sam, { type: 'join', eventId: 'ev1' });
  const eventRoomId = sam.last('joined').roomId;
  await say(sam, { type: 'send', roomId: eventRoomId, clientId: 'ev', body: 'See you at 8' });
  const eventMessageId = sam.last('sent').message.id;
  await say(sam, { type: 'leave', roomId: eventRoomId });
  await say(alex, { type: 'join', eventId: 'ev1' });
  await say(alex, { type: 'react', messageId: eventMessageId, emoji: '🥃' });
  assert.equal(pushes.length, count, 'no reaction pushes in event chats');
});

test('reaction pushes in group chats; not to someone the reactor has blocked', async () => {
  const { connect, say, pushes } = await setup();
  const alex = await connect('alex');
  const sam = await connect('sam');
  await say(sam, { type: 'create_group', title: 'Pre-drinks', userIds: ['alex', 'outsider'] });
  const roomId = sam.last('joined').roomId;
  await say(sam, { type: 'send', roomId, clientId: 'g1', body: 'See you at 8' });
  const messageId = sam.last('sent').message.id;
  await say(sam, { type: 'leave', roomId });
  await say(alex, { type: 'join', roomId });
  const before = pushes.length;
  await say(alex, { type: 'react', messageId, emoji: '🥃' });
  assert.equal(pushes.length, before + 1);
  assert.deepEqual(
    pushes.at(-1).targets.map((t) => t.userId),
    ['sam']
  );
  assert.equal(pushes.at(-1).msg.body, 'reacted 🥃 to "See you at 8"');

  await say(alex, { type: 'block', userId: 'sam' });
  await say(alex, { type: 'react', messageId, emoji: '❤️' });
  assert.equal(pushes.length, before + 1, 'no push to someone the reactor has blocked');
});
