import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sql, setup, pool } from './setup.js';
import { createStore } from '../src/store.js';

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

// Alex posts "Evening all" in the DM; Sam replies to it.
async function dmWithReply() {
  const ctx = await setup();
  const alex = await ctx.connect('alex');
  const sam = await ctx.connect('sam');
  await ctx.say(alex, { type: 'dm', userId: 'sam' });
  const roomId = alex.last('joined').roomId;
  await ctx.say(sam, { type: 'join', roomId });
  await ctx.say(alex, { type: 'send', roomId, clientId: 'o1', body: 'Evening all' });
  const originalId = alex.last('sent').message.id;
  await ctx.say(sam, { type: 'send', roomId, clientId: 'r1', body: 'Evening!', replyToId: originalId });
  return { ...ctx, alex, sam, roomId, originalId };
}

test('replies: the quote carries the original text and sender, live and in history', async () => {
  const { alex, sam, say, roomId, originalId } = await dmWithReply();
  const expected = { id: originalId, kind: 'TEXT', sender: { id: 'alex', name: 'Alex' }, text: 'Evening all', imageUrl: null, deleted: false, blocked: false };
  assert.deepEqual(sam.last('sent').message.replyTo, expected);
  assert.equal(sam.last('sent').message.replyToId, originalId);
  assert.deepEqual(alex.last('message').message.replyTo, expected);
  await say(alex, { type: 'history', roomId });
  const history = alex.last('history').messages;
  assert.equal(history[0].replyTo, null);
  assert.deepEqual(history[1].replyTo, expected);
});

test('replies: a reply to a message in another chat is refused', async () => {
  const { alex, say, messageId } = await eventRoomWithMessage();
  await say(alex, { type: 'dm', userId: 'sam' });
  const roomId = alex.last('joined').roomId;
  await say(alex, { type: 'send', roomId, clientId: 'x1', body: 'Sneaky', replyToId: messageId });
  assert.equal(alex.last('error').code, 'bad_reply');
  assert.equal(await sql(`SELECT count(*) FROM "ChatMessage" WHERE "roomId" = '${roomId}'`), '0');
  await say(alex, { type: 'send', roomId, clientId: 'x2', body: 'Nothing there', replyToId: 'nope' });
  assert.equal(alex.last('error').code, 'bad_reply');
});

test('replies: a deleted original shows deleted with no text', async () => {
  const { alex, sam, say, roomId, originalId } = await dmWithReply();
  await say(alex, { type: 'delete', messageId: originalId });
  await say(sam, { type: 'history', roomId });
  const quote = sam.last('history').messages.at(-1).replyTo;
  assert.equal(quote.deleted, true);
  assert.equal(quote.text, null);
  assert.equal(quote.imageUrl, null);
  assert.equal(quote.sender.name, 'Alex');
});

test('replies: a viewer who blocked the original author, or was blocked by them, sees a blocked quote; others read it', async () => {
  const { alex, sam, admin, say, roomId, messageId } = await eventRoomWithMessage();
  // Alex has blocked the admin; the admin has blocked Sam.
  await say(alex, { type: 'block', userId: 'admin' });
  await say(admin, { type: 'block', userId: 'sam' });
  await say(sam, { type: 'send', roomId, clientId: 'r1', body: 'Noted', replyToId: messageId });
  const sent = sam.last('sent').message;
  assert.equal(sent.replyTo.blocked, true, 'the author blocked the replier');
  assert.equal(sent.replyTo.text, null);
  assert.equal(admin.last('message')?.message.body === 'Noted', false, 'the admin blocked Sam so never sees the reply');
  assert.equal(alex.last('message')?.message.body === 'Noted', true);
  assert.equal(alex.last('message').message.replyTo.blocked, true, 'Alex blocked the admin');
  assert.equal(alex.last('message').message.replyTo.text, null);
  await say(alex, { type: 'history', roomId });
  assert.equal(alex.last('history').messages.at(-1).replyTo.blocked, true);
});

test('replies: a plain-message viewer outside the blocks still reads the quote live', async () => {
  const { alex, sam, say, roomId, messageId } = await eventRoomWithMessage();
  await say(sam, { type: 'send', roomId, clientId: 'r1', body: 'Noted', replyToId: messageId });
  assert.equal(alex.last('message').message.replyTo.text, 'Doors at 7');
  assert.equal(alex.last('message').message.replyTo.blocked, false);
});

test('replies: photo quotes show the caption and photo, locations show no text, long text cuts by whole emoji', async () => {
  const { alex, sam, say, roomId } = await dmWithReply();
  // One from before private chats went photo-free: still there, and still works.
  await say(alex, { type: 'send', roomId, clientId: 'p1', body: 'Look at this' });
  const photoId = alex.last('sent').message.id;
  await sql(`UPDATE "ChatMessage" SET "kind" = 'IMAGE', "imageUrl" = 'pinstripe:abc123' WHERE "id" = '${photoId}'`);
  await say(alex, { type: 'send', roomId, clientId: 'l1', location: { latitude: 53.48, longitude: -2.24, name: 'The Lodge' } });
  const locationId = alex.last('sent').message.id;
  const family = '👩‍💻';
  await say(alex, { type: 'send', roomId, clientId: 't1', body: family.repeat(201) });
  const longId = alex.last('sent').message.id;
  for (const [i, id] of [photoId, locationId, longId].entries()) await say(sam, { type: 'send', roomId, clientId: `q${i}`, body: 'Ha', replyToId: id });
  await say(sam, { type: 'history', roomId });
  const quotes = sam
    .last('history')
    .messages.filter((m) => m.replyToId && m.body === 'Ha')
    .map((m) => m.replyTo);
  assert.deepEqual(quotes[0], {
    id: photoId,
    kind: 'IMAGE',
    sender: { id: 'alex', name: 'Alex' },
    text: 'Look at this',
    imageUrl: 'pinstripe:abc123',
    deleted: false,
    blocked: false
  });
  assert.equal(quotes[1].kind, 'LOCATION');
  assert.equal(quotes[1].text, null);
  assert.equal(quotes[2].text, family.repeat(200));
});

test('replies: back-to-back replies with a plain message between arrive in send order for everyone', async () => {
  const { alex, sam, admin, say, roomId, messageId } = await eventRoomWithMessage();
  // Each send starts once the previous one is saved (Sam has its 'sent'), so
  // the order is fixed; the room broadcasts still overlap, which is what
  // could reorder them.
  const sent = (clientId) => sam.inbox.some((m) => m.type === 'sent' && m.clientId === clientId);
  const saved = async (clientId) => {
    while (!sent(clientId)) await new Promise((resolve) => setImmediate(resolve));
  };
  const sends = [];
  for (const [clientId, body, replyToId] of [
    ['o1', 'first reply', messageId],
    ['o2', 'plain', undefined],
    ['o3', 'second reply', messageId]
  ]) {
    sends.push(say(sam, { type: 'send', roomId, clientId, body, ...(replyToId ? { replyToId } : {}) }));
    await saved(clientId);
  }
  await Promise.all(sends);
  for (const c of [alex, admin]) {
    const bodies = c.inbox
      .filter((m) => m.type === 'message')
      .map((m) => m.message.body)
      .filter((b) => ['first reply', 'plain', 'second reply'].includes(b));
    assert.deepEqual(bodies, ['first reply', 'plain', 'second reply']);
  }
});

// Alex posts "Evening all" in his DM with Sam, from two phones.
async function dmWithAlexMessage() {
  const ctx = await setup();
  const alex = await ctx.connect('alex');
  const alexPhone2 = await ctx.connect('alex');
  const sam = await ctx.connect('sam');
  await ctx.say(alex, { type: 'dm', userId: 'sam' });
  const roomId = alex.last('joined').roomId;
  await ctx.say(alexPhone2, { type: 'join', roomId });
  await ctx.say(sam, { type: 'join', roomId });
  await ctx.say(alex, { type: 'send', roomId, clientId: 'a1', body: 'Evening all' });
  return { ...ctx, alex, alexPhone2, sam, roomId, messageId: alex.last('sent').message.id };
}

const edits = (c) => c.inbox.filter((m) => m.type === 'edited');

test('edits: the author edits his message and everyone in the chat, his other phone included, sees it live', async () => {
  const { alex, alexPhone2, sam, say, roomId, messageId } = await dmWithAlexMessage();
  await say(alex, { type: 'edit', messageId, body: '  Evening, all  ', ref: 'e1' });

  const reply = alex.last('edited');
  assert.equal(reply.ref, 'e1');
  assert.equal(reply.message.id, messageId);
  assert.equal(reply.message.body, 'Evening, all');
  assert.ok(reply.message.editedAt, 'editedAt is set');
  assert.deepEqual(reply.message.reactions, EMPTY, 'the reply is decorated for the editor');

  for (const c of [sam, alexPhone2]) {
    const event = c.last('edited');
    assert.equal(event.message.id, messageId);
    assert.equal(event.message.body, 'Evening, all');
    assert.ok(event.message.editedAt);
    assert.equal('reactions' in event.message, false, 'clients keep the reactions they have');
  }
  assert.equal(edits(alex).length, 1, 'the editor gets the reply, not the room event as well');

  await say(sam, { type: 'history', roomId });
  const shown = sam.last('history').messages.find((m) => m.id === messageId);
  assert.equal(shown.body, 'Evening, all');
  assert.ok(shown.editedAt);
  assert.equal(await sql(`SELECT "body" FROM "ChatMessageEdit" WHERE "messageId" = '${messageId}'`), 'Evening all');
});

test('edits: every earlier version is kept, oldest first', async () => {
  const { alex, say, messageId } = await dmWithAlexMessage();
  await say(alex, { type: 'edit', messageId, body: 'Second' });
  await say(alex, { type: 'edit', messageId, body: 'Third' });
  assert.equal(
    await sql(`SELECT string_agg("body", ',' ORDER BY "editedAt", "id") FROM "ChatMessageEdit" WHERE "messageId" = '${messageId}'`),
    'Evening all,Second'
  );
  assert.equal(await sql(`SELECT "body" FROM "ChatMessage" WHERE "id" = '${messageId}'`), 'Third');
});

test('edits: only your own message', async () => {
  const { sam, say, messageId } = await dmWithAlexMessage();
  await say(sam, { type: 'edit', messageId, body: 'Hijacked' });
  assert.equal(sam.last('error').code, 'forbidden');
  assert.equal(await sql(`SELECT "body" FROM "ChatMessage" WHERE "id" = '${messageId}'`), 'Evening all');
  assert.equal(await sql(`SELECT count(*) FROM "ChatMessageEdit"`), '0');
  await say(sam, { type: 'edit', messageId: 'nope', body: 'Hello' });
  assert.equal(sam.last('error').code, 'not_found');
});

test('edits: not deleted messages, locations or system lines', async () => {
  const { alex, sam, say, roomId, messageId } = await dmWithAlexMessage();
  await say(alex, { type: 'delete', messageId });
  await say(alex, { type: 'edit', messageId, body: 'Back again' });
  assert.equal(alex.last('error').code, 'not_editable');

  await say(alex, { type: 'send', roomId, clientId: 'l1', location: { latitude: 53.48, longitude: -2.24, name: 'The Lodge' } });
  await say(alex, { type: 'edit', messageId: alex.last('sent').message.id, body: 'Somewhere else' });
  assert.equal(alex.last('error').code, 'not_editable');

  await say(alex, { type: 'create_group', title: 'Pre-drinks', userIds: ['sam'] });
  const line = alex.last('joined').messages.at(-1);
  assert.equal(line.kind, 'SYSTEM');
  await say(alex, { type: 'edit', messageId: line.id, body: 'Alex made the best group' });
  assert.equal(alex.last('error').code, 'not_editable');
  assert.equal(await sql(`SELECT count(*) FROM "ChatMessageEdit"`), '0');
  assert.equal(edits(sam).length, 0);
});

test('edits: text needs words; a photo caption can be cleared; the send length limit applies', async () => {
  const { alex, sam, say, roomId, messageId } = await dmWithAlexMessage();
  await say(alex, { type: 'edit', messageId, body: '   ' });
  assert.equal(alex.last('error').code, 'empty');
  await say(alex, { type: 'edit', messageId, body: 'x'.repeat(2001) });
  assert.equal(alex.last('error').code, 'too_long');
  assert.equal(await sql(`SELECT "body" FROM "ChatMessage" WHERE "id" = '${messageId}'`), 'Evening all');

  // One from before private chats went photo-free: still there, and still works.
  await say(alex, { type: 'send', roomId, clientId: 'p1', body: 'Look at this' });
  const photoId = alex.last('sent').message.id;
  await sql(`UPDATE "ChatMessage" SET "kind" = 'IMAGE', "imageUrl" = 'pinstripe:abc123' WHERE "id" = '${photoId}'`);
  await say(alex, { type: 'edit', messageId: photoId, body: '' });
  assert.equal(alex.last('edited').message.body, null);
  assert.equal(alex.last('edited').message.imageUrl, 'pinstripe:abc123');
  assert.equal(sam.last('edited').message.body, null);
  assert.equal(await sql(`SELECT "body" FROM "ChatMessageEdit" WHERE "messageId" = '${photoId}'`), 'Look at this');
});

test('edits: the same text again changes nothing and tells nobody', async () => {
  const { alex, alexPhone2, sam, say, messageId } = await dmWithAlexMessage();
  await say(alex, { type: 'edit', messageId, body: 'Evening all ', ref: 'same' });
  assert.equal(alex.last('edited').ref, 'same');
  assert.equal(alex.last('edited').message.body, 'Evening all');
  assert.equal(alex.last('edited').message.editedAt, null);
  assert.equal(await sql(`SELECT count(*) FROM "ChatMessageEdit"`), '0');
  assert.equal(edits(sam).length + edits(alexPhone2).length, 0);
});

test('edits: announcements by their own sender only', async () => {
  const { alex, admin, say, roomId } = await eventRoomWithMessage();
  await say(admin, { type: 'announce', roomId, clientId: 'an1', body: 'Doors at 7' });
  const announcementId = admin.last('sent').message.id;
  await say(admin, { type: 'edit', messageId: announcementId, body: 'Doors at 7.30' });
  assert.equal(admin.last('edited').message.body, 'Doors at 7.30');
  assert.equal(alex.last('edited').message.kind, 'ANNOUNCEMENT');
  await say(alex, { type: 'edit', messageId: announcementId, body: 'Doors at 9' });
  assert.equal(alex.last('error').code, 'forbidden');
});

test('edits: not in a chat you can no longer post in', async () => {
  const { alex, sam, say, messageId } = await dmWithAlexMessage();
  await say(sam, { type: 'block', userId: 'alex' });
  await say(alex, { type: 'edit', messageId, body: 'Sorry' });
  assert.equal(alex.last('error').code, 'forbidden');
  assert.equal(await sql(`SELECT count(*) FROM "ChatMessageEdit"`), '0');
});

test('edits: someone who blocked the author never hears of it; an edited reply keeps each viewer’s quote masking', async () => {
  const { alex, sam, admin, say, roomId, messageId } = await eventRoomWithMessage();
  // Alex has blocked the admin, whose message Sam replies to.
  await say(alex, { type: 'block', userId: 'admin' });
  await say(sam, { type: 'send', roomId, clientId: 'r1', body: 'Noted', replyToId: messageId });
  const replyId = sam.last('sent').message.id;
  await say(sam, { type: 'edit', messageId: replyId, body: 'Noted, see you there' });
  assert.equal(alex.last('edited').message.body, 'Noted, see you there');
  assert.equal(alex.last('edited').message.replyTo.blocked, true);
  assert.equal(alex.last('edited').message.replyTo.text, null);
  assert.equal(admin.last('edited').message.replyTo.text, 'Doors at 7');
  assert.equal(sam.last('edited').message.replyTo.text, 'Doors at 7');

  // The admin edits; Alex (who blocked him) hears nothing.
  const before = edits(alex).length;
  await say(admin, { type: 'edit', messageId, body: 'Doors at 7.30' });
  assert.equal(edits(alex).length, before);
  assert.equal(sam.last('edited').message.body, 'Doors at 7.30');
});

test('edits: editing the latest message refreshes members’ chat lists; an older one does not', async () => {
  const { alex, sam, connect, say, passTime, roomId, messageId } = await dmWithAlexMessage();
  await passTime(2000);
  const samElsewhere = await connect('sam'); // on the chat list, not in the chat
  const olly = await connect('outsider');
  const changes = (c) => c.inbox.filter((m) => m.type === 'rooms_changed').length;

  await say(alex, { type: 'edit', messageId, body: 'Evening, all' });
  assert.equal(changes(samElsewhere), 1);
  assert.equal(changes(alex), 1);
  assert.equal(changes(olly), 0, 'not to people outside the chat');

  await say(sam, { type: 'send', roomId, clientId: 's1', body: 'Hello' });
  await passTime(2000);
  assert.equal(changes(samElsewhere), 2, 'the new message');
  await passTime(2000);
  await say(alex, { type: 'edit', messageId, body: 'Evening, everyone' });
  assert.equal(changes(samElsewhere), 2, 'not the latest message any more');
});

test('edits after a report: the report keeps the reported text and the history has the original; no push', async () => {
  const { alex, sam, say, pushes, messageId } = await dmWithAlexMessage();
  await say(sam, { type: 'report', messageId, reason: 'Rude' });
  const pushesBefore = pushes.length;
  await say(alex, { type: 'edit', messageId, body: 'Something harmless' });
  assert.equal(alex.last('edited').message.body, 'Something harmless');
  assert.equal(await sql(`SELECT "bodyAtReport" FROM "ChatReport" WHERE "messageId" = '${messageId}'`), 'Evening all');
  assert.equal(await sql(`SELECT count(*) FROM "ChatMessageEdit" WHERE "messageId" = '${messageId}'`), '1');
  assert.equal(await sql(`SELECT "body" FROM "ChatMessageEdit" WHERE "messageId" = '${messageId}'`), 'Evening all');
  assert.equal(pushes.length, pushesBefore, 'an edit sends no push');

  // Reporting again (a new reason) keeps the text as first reported.
  await say(sam, { type: 'report', messageId, reason: 'Still rude' });
  assert.equal(await sql(`SELECT "bodyAtReport" FROM "ChatReport" WHERE "messageId" = '${messageId}'`), 'Evening all');
});

test('reports: a report from before edits existed gets the text when the same member reports again', async () => {
  const { alex, sam, say, messageId } = await dmWithAlexMessage();
  await say(sam, { type: 'report', messageId, reason: 'Rude' });
  await sql(`UPDATE "ChatReport" SET "bodyAtReport" = NULL WHERE "messageId" = '${messageId}'`);
  await say(alex, { type: 'edit', messageId, body: 'Still rude' });
  await say(sam, { type: 'report', messageId, reason: 'Again' });
  assert.equal(await sql(`SELECT "bodyAtReport" FROM "ChatReport" WHERE "messageId" = '${messageId}'`), 'Still rude');
  assert.equal(await sql(`SELECT "reason" FROM "ChatReport" WHERE "messageId" = '${messageId}'`), 'Again');
});

// Read receipts. The seed's launch time (readReceiptsFrom) is 2026-12-01.
const readStatesOf = (c) => c.inbox.filter((m) => m.type === 'read_state');
const iso = (at) => (at === null ? null : new Date(at).toISOString());
const setRead = (userId, at) => sql(`UPDATE "ChatRoomMember" SET "lastReadAt" = '${at}' WHERE "userId" = '${userId}'`);

test('read receipts: a read before the launch time does not count; one after does', async () => {
  const { alex, sam, say, roomId } = await dmWithAlexMessage();
  await say(sam, { type: 'read', roomId });
  await setRead('sam', '2026-11-30 12:00');
  await say(alex, { type: 'join', roomId });
  assert.deepEqual(alex.last('joined').readStates, []);
  assert.equal(alex.last('joined').readReceiptsFrom, '2026-12-01T00:00:00.000Z');

  await setRead('sam', '2026-12-02 12:00');
  await say(alex, { type: 'join', roomId });
  const [state] = alex.last('joined').readStates;
  assert.deepEqual({ ...state, at: iso(state.at) }, { userId: 'sam', name: 'Sam', photoUrl: null, at: '2026-12-02T12:00:00.000Z' });
  assert.equal(alex.last('joined').readStates.length, 1, 'never the viewer’s own read');
});

test('read receipts: looking in again doesn’t move when it was read; something new does', async () => {
  const { alex, sam, say, roomId } = await dmWithAlexMessage();
  const at = () => iso(readStatesOf(alex).at(-1)?.at);
  await sql(`UPDATE "ChatMessage" SET "createdAt" = '2026-12-02 11:00' WHERE "roomId" = '${roomId}'`);
  await say(sam, { type: 'read', roomId });
  await setRead('sam', '2026-12-02 12:00');
  await say(sam, { type: 'read', roomId });
  assert.equal(at(), '2026-12-02T12:00:00.000Z', 'when it was first read');

  // A read from before they turned receipts on doesn't count: this one does.
  await sql(`UPDATE "User" SET "readReceiptsOnAt" = '2026-12-02 13:00' WHERE "id" = 'sam'`);
  await say(sam, { type: 'read', roomId });
  assert.ok(at() > '2026-12-02T13:00', at());

  await sql(`UPDATE "User" SET "readReceiptsOnAt" = NULL WHERE "id" = 'sam'`);
  await setRead('sam', '2026-12-02 12:00');
  await say(alex, { type: 'send', roomId, clientId: 'later', body: 'And another' });
  await say(sam, { type: 'read', roomId });
  assert.ok(at() > '2026-12-02T13:00', at());
});

test('read receipts: a read tells everyone else in the chat, not the reader’s own phones', async () => {
  const { alex, alexPhone2, sam, say, connect, roomId } = await dmWithAlexMessage();
  const samPhone2 = await connect('sam');
  await say(samPhone2, { type: 'join', roomId });
  for (const c of [alex, alexPhone2, sam, samPhone2]) c.inbox.length = 0;
  await say(sam, { type: 'read', roomId, ref: 'r' });
  assert.deepEqual(sam.last('read'), { type: 'read', roomId, ref: 'r' });
  for (const c of [alex, alexPhone2]) {
    const [state] = readStatesOf(c);
    assert.equal(readStatesOf(c).length, 1);
    assert.deepEqual(Object.keys(state).sort(), ['at', 'roomId', 'type', 'userId']);
    assert.equal(state.roomId, roomId);
    assert.equal(state.userId, 'sam');
    assert.ok(Date.now() - new Date(state.at).getTime() < 60_000);
  }
  assert.deepEqual([...readStatesOf(sam), ...readStatesOf(samPhone2)], [], 'the reader hears nothing about himself');
});

test('read receipts off: his reads go to nobody and he sees nobody’s', async () => {
  const { hub, alex, sam, say, roomId } = await dmWithAlexMessage();
  await say(alex, { type: 'read', roomId });
  await sql(`UPDATE "User" SET "readReceipts" = false WHERE "id" = 'sam'`);
  await hub.onUserChanged({ userId: 'sam' });
  assert.equal(sam.state.user.readReceipts, false, 'the open connection carries the change');

  alex.inbox.length = 0;
  sam.inbox.length = 0;
  await say(sam, { type: 'read', roomId });
  assert.deepEqual(readStatesOf(alex), []);
  await say(alex, { type: 'read', roomId });
  assert.deepEqual(readStatesOf(sam), [], 'no receipts reach him either');

  await say(sam, { type: 'join', roomId });
  assert.deepEqual(sam.last('joined').readStates, []);
  await say(alex, { type: 'join', roomId });
  assert.deepEqual(alex.last('joined').readStates, []);
});

test('read receipts: switching them off hides his reads live, even with no chat open; on again counts only later reads', async () => {
  const { hub, alex, sam, say, roomId } = await dmWithAlexMessage();
  await say(sam, { type: 'read', roomId });
  await say(sam, { type: 'leave', roomId });
  sam.close = () => {};
  hub.detach(sam);

  alex.inbox.length = 0;
  await sql(`UPDATE "User" SET "readReceipts" = false WHERE "id" = 'sam'`);
  await hub.onUserChanged({ userId: 'sam' });
  assert.deepEqual(
    readStatesOf(alex).map((s) => [s.roomId, s.userId, s.at]),
    [[roomId, 'sam', null]]
  );

  // On again after his last read: that read stays hidden until he reads again.
  await setRead('sam', '2026-12-05 12:00');
  await sql(`UPDATE "User" SET "readReceipts" = true, "readReceiptsOnAt" = '2026-12-06 12:00' WHERE "id" = 'sam'`);
  alex.inbox.length = 0;
  await hub.onUserChanged({ userId: 'sam' });
  assert.deepEqual(
    readStatesOf(alex).map((s) => [s.userId, s.at]),
    [['sam', null]]
  );
  await say(alex, { type: 'join', roomId });
  assert.deepEqual(alex.last('joined').readStates, []);

  await setRead('sam', '2026-12-07 12:00');
  alex.inbox.length = 0;
  await hub.onUserChanged({ userId: 'sam' });
  assert.deepEqual(readStatesOf(alex), [], 'no switch changed, so nothing is resent');
  await say(alex, { type: 'join', roomId });
  assert.deepEqual(
    alex.last('joined').readStates.map((s) => s.userId),
    ['sam']
  );
});

test('read receipts: his own phones and browser hear about his switch and the note live', async () => {
  const { hub, connect } = await setup();
  const sam = await connect('sam');
  assert.deepEqual(
    { readReceipts: sam.last('ready').user.readReceipts, readReceiptsNoteSeen: sam.last('ready').user.readReceiptsNoteSeen },
    { readReceipts: true, readReceiptsNoteSeen: false }
  );
  const samPhone2 = await connect('sam');
  const alex = await connect('alex');
  await sql(`UPDATE "User" SET "readReceipts" = false, "readReceiptsNoteSeenAt" = now() WHERE "id" = 'sam'`);
  await hub.onUserChanged({ userId: 'sam' });
  for (const c of [sam, samPhone2]) assert.deepEqual(c.last('me'), { type: 'me', user: { readReceipts: false, readReceiptsNoteSeen: true } });
  assert.equal(alex.last('me'), undefined, 'only his own connections');
  const fresh = await connect('sam');
  assert.equal(fresh.last('ready').user.readReceipts, false);
  assert.equal(fresh.last('ready').user.readReceiptsNoteSeen, true);
});

test('read receipts: none between members who have blocked each other, either way, live or on join', async () => {
  for (const [blocker, blocked] of [
    ['alex', 'sam'],
    ['sam', 'alex']
  ]) {
    const { hub, alex, sam, admin, say, roomId, connect } = await eventRoomWithMessage();
    await sql(`INSERT INTO "EventSignup" ("id","userId","eventId") VALUES ('s3','outsider','ev1')`);
    const olly = await connect('outsider');
    await say(olly, { type: 'join', roomId });
    const conns = { alex, sam };
    await say(conns[blocker], { type: 'block', userId: blocked });
    for (const c of [alex, sam, admin]) c.inbox.length = 0;

    await say(sam, { type: 'read', roomId });
    assert.deepEqual(readStatesOf(alex), [], `${blocker} blocked ${blocked}: alex hears nothing of sam`);
    assert.deepEqual(
      readStatesOf(admin).map((s) => s.userId),
      ['sam'],
      'others still do'
    );
    await say(alex, { type: 'read', roomId });
    assert.deepEqual(readStatesOf(sam), [], `${blocker} blocked ${blocked}: sam hears nothing of alex`);

    await say(olly, { type: 'read', roomId });
    for (const c of [alex, sam]) await say(c, { type: 'join', roomId });
    assert.deepEqual(
      alex.last('joined').readStates.map((s) => s.userId),
      ['outsider']
    );
    assert.deepEqual(
      sam.last('joined').readStates.map((s) => s.userId),
      ['outsider']
    );

    // Nor when he switches receipts on or off.
    alex.inbox.length = 0;
    admin.inbox.length = 0;
    await sql(`UPDATE "User" SET "readReceipts" = false WHERE "id" = 'sam'`);
    await hub.onUserChanged({ userId: 'sam' });
    assert.deepEqual(readStatesOf(alex), []);
    assert.deepEqual(
      readStatesOf(admin).map((s) => [s.userId, s.at]),
      [['sam', null]]
    );
  }
});

test('read receipts: who could read the chat, the sender aside', async () => {
  const { say, connect, alex, sam } = await dmWithAlexMessage();
  assert.equal(alex.last('joined').audience, 1);
  assert.equal(sam.last('joined').audience, 1);

  const admin = await connect('admin');
  for (const c of [alex, sam, admin]) await say(c, { type: 'join', eventId: 'ev1' });
  // Alex and Sam are going. The admin can read every event chat but isn't
  // going, so receipts aren't about him: his own messages count both.
  assert.equal(alex.last('joined').audience, 1);
  assert.equal(admin.last('joined').audience, 2);
  await sql(`UPDATE "EventSignup" SET "status" = 'CANCELLED' WHERE "userId" = 'sam'`);
  await say(alex, { type: 'join', eventId: 'ev1' });
  assert.equal(alex.last('joined').audience, 0);

  await say(alex, { type: 'create_group', title: 'Pre-drinks', userIds: ['sam', 'outsider'] });
  assert.equal(alex.last('joined').audience, 2);

  await say(alex, { type: 'join', roomId: 'community' });
  assert.equal(alex.last('joined').audience, null);
});

test('message info: who read your message and when, who hasn’t yet, and the reactions', async () => {
  const { alex, sam, admin, say, roomId, connect } = await eventRoomWithMessage();
  await sql(`INSERT INTO "EventSignup" ("id","userId","eventId") VALUES ('s3','outsider','ev1')`);
  const olly = await connect('outsider');
  await say(olly, { type: 'join', roomId });
  await say(alex, { type: 'send', roomId, clientId: 'a1', body: 'Who’s in for drinks after?' });
  const messageId = alex.last('sent').message.id;
  await say(sam, { type: 'read', roomId });
  await say(sam, { type: 'react', messageId, emoji: '🥃' });

  await say(alex, { type: 'message_info', messageId, ref: 'i' });
  const info = alex.last('message_info');
  assert.equal(info.messageId, messageId);
  assert.equal(info.ref, 'i');
  assert.deepEqual(
    info.readBy.map((r) => r.user),
    [{ id: 'sam', name: 'Sam', photoUrl: null }]
  );
  assert.ok(info.readBy[0].at);
  assert.deepEqual(info.notYet, [{ user: { id: 'outsider', name: 'Olly', photoUrl: null } }], 'the admin isn’t going, so isn’t listed');
  assert.deepEqual(
    info.reactions.map((p) => [p.user.id, p.emoji]),
    [['sam', '🥃']]
  );

  // A read from before the message doesn't count for it.
  await say(olly, { type: 'read', roomId });
  await setRead('outsider', '2026-12-02 12:00');
  await say(alex, { type: 'message_info', messageId });
  assert.deepEqual(
    alex.last('message_info').notYet.map((r) => r.user.id),
    ['outsider']
  );

  // The admin reading it changes nothing.
  await say(admin, { type: 'read', roomId });
  await say(alex, { type: 'message_info', messageId });
  assert.deepEqual(
    alex.last('message_info').readBy.map((r) => r.user.id),
    ['sam']
  );

  // Someone with receipts off is never in "read by", but can be in "not yet".
  await sql(`UPDATE "User" SET "readReceipts" = false WHERE "id" = 'sam'`);
  await say(alex, { type: 'message_info', messageId });
  assert.deepEqual(alex.last('message_info').readBy, []);
  assert.deepEqual(
    alex.last('message_info').notYet.map((r) => r.user.id),
    ['outsider', 'sam']
  );

  // Blocked either way: in neither list.
  await say(olly, { type: 'block', userId: 'alex' });
  await say(alex, { type: 'message_info', messageId });
  assert.deepEqual(
    alex.last('message_info').notYet.map((r) => r.user.id),
    ['sam']
  );
  await sql(`UPDATE "User" SET "readReceipts" = true WHERE "id" = 'sam'`);
  await say(alex, { type: 'block', userId: 'sam' });
  await say(alex, { type: 'message_info', messageId });
  assert.deepEqual(alex.last('message_info').readBy, []);
  assert.deepEqual(alex.last('message_info').notYet, []);

  // Only for your own messages.
  await say(sam, { type: 'message_info', messageId });
  assert.equal(sam.last('error').code, 'forbidden');
  await say(alex, { type: 'message_info', messageId: 'nope' });
  assert.equal(alex.last('error').code, 'not_found');
});

test('message info: viewer with receipts off sees reactions but no read lists', async () => {
  const { hub, alex, sam, say, roomId, messageId } = await dmWithAlexMessage();
  await say(sam, { type: 'read', roomId });
  await say(sam, { type: 'react', messageId, emoji: '❤️' });
  await sql(`UPDATE "User" SET "readReceipts" = false WHERE "id" = 'alex'`);
  await hub.onUserChanged({ userId: 'alex' });
  await say(alex, { type: 'message_info', messageId });
  const info = alex.last('message_info');
  assert.deepEqual(info.readBy, []);
  assert.equal(info.notYet, null);
  assert.deepEqual(
    info.reactions.map((p) => p.emoji),
    ['❤️']
  );
});

test('message info: in the community chat there is no "not yet" list; before the launch, no read lists', async () => {
  const { connect, say } = await setup();
  const alex = await connect('alex');
  const sam = await connect('sam');
  for (const c of [alex, sam]) await say(c, { type: 'join', roomId: 'community' });
  await say(alex, { type: 'send', roomId: 'community', clientId: 'c1', body: 'Morning all' });
  const messageId = alex.last('sent').message.id;
  await say(sam, { type: 'read', roomId: 'community' });
  await say(alex, { type: 'message_info', messageId });
  assert.deepEqual(
    alex.last('message_info').readBy.map((r) => r.user.id),
    ['sam']
  );
  assert.equal(alex.last('message_info').notYet, null);

  await sql(`UPDATE "ChatMessage" SET "createdAt" = '2026-11-30 12:00' WHERE "id" = '${messageId}'`);
  await say(alex, { type: 'message_info', messageId });
  assert.deepEqual(alex.last('message_info').readBy, []);
  assert.equal(alex.last('message_info').notYet, null);
});

test('read receipts in event chats are about the night’s attendees: an admin reading changes no count', async () => {
  const { alex, sam, admin, say, roomId } = await eventRoomWithMessage();
  await say(alex, { type: 'send', roomId, clientId: 'a1', body: 'See you there' });
  const messageId = alex.last('sent').message.id;
  for (const c of [alex, sam]) c.inbox.length = 0;

  await say(admin, { type: 'read', roomId });
  assert.deepEqual(readStatesOf(alex), [], 'no read_state for the admin');
  assert.deepEqual(readStatesOf(sam), []);
  await say(alex, { type: 'join', roomId });
  assert.deepEqual(alex.last('joined').readStates, []);
  assert.equal(alex.last('joined').audience, 1, 'everyone = Sam');

  await say(sam, { type: 'read', roomId });
  assert.deepEqual(
    readStatesOf(alex).map((s) => s.userId),
    ['sam']
  );
  assert.deepEqual(
    readStatesOf(admin).map((s) => s.userId),
    ['sam'],
    'an admin viewing still sees the attendees’ receipts'
  );
  await say(alex, { type: 'message_info', messageId });
  assert.deepEqual(
    alex.last('message_info').readBy.map((r) => r.user.id),
    ['sam']
  );
  assert.deepEqual(alex.last('message_info').notYet, [], 'read by everyone');
});

test('read receipts: the launch time always reaches clients as ISO; a value that isn’t a time shows nothing and breaks nothing', async () => {
  const { roomId } = await dmWithAlexMessage();
  await sql(`UPDATE "GlobalSetting" SET "value" = '2026-12-01T01:00:00+01:00' WHERE "key" = 'readReceiptsFrom'`);
  const warnings = [];
  const store = createStore(pool, { log: { warn: (...a) => warnings.push(a.join(' ')) } });
  assert.equal(await store.readReceiptsFrom(), '2026-12-01T00:00:00.000Z');

  await sql(`UPDATE "GlobalSetting" SET "value" = 'soon' WHERE "key" = 'readReceiptsFrom'`);
  const fresh = createStore(pool, { log: { warn: (...a) => warnings.push(a.join(' ')) } });
  assert.equal(await fresh.readReceiptsFrom(), null);
  await fresh.markRead(roomId, 'sam');
  assert.equal(warnings.length, 1, 'said once');
  assert.match(warnings[0], /readReceiptsFrom/);

  // Through the hub (a new setup reads the setting afresh): reads still save
  // and unread counts still work; no receipts show.
  const ctx = await setup();
  await sql(`UPDATE "GlobalSetting" SET "value" = 'soon' WHERE "key" = 'readReceiptsFrom'`);
  const a = await ctx.connect('alex');
  const s = await ctx.connect('sam');
  await ctx.say(a, { type: 'dm', userId: 'sam' });
  const dm = a.last('joined').roomId;
  await ctx.say(s, { type: 'join', roomId: dm });
  await ctx.say(a, { type: 'send', roomId: dm, clientId: 'x1', body: 'Evening' });
  a.inbox.length = 0;
  await ctx.say(s, { type: 'read', roomId: dm, ref: 'r' });
  assert.deepEqual(s.last('read'), { type: 'read', roomId: dm, ref: 'r' });
  assert.deepEqual(readStatesOf(a), []);
  await ctx.say(a, { type: 'join', roomId: dm });
  assert.deepEqual(a.last('joined').readStates, []);
  assert.equal(a.last('joined').readReceiptsFrom, null);
  await ctx.say(s, { type: 'rooms' });
  assert.equal(s.last('rooms').rooms.find((r) => r.id === dm).unread, 0);
});

test('read receipts: audience leaves out anyone blocked either way with the viewer, so "everyone" is reachable', async () => {
  const { connect, say } = await setup();
  const alex = await connect('alex');
  const sam = await connect('sam');
  const olly = await connect('outsider');
  await say(alex, { type: 'create_group', title: 'Pre-drinks', userIds: ['sam', 'outsider'] });
  const roomId = alex.last('joined').roomId;
  assert.equal(alex.last('joined').audience, 2);

  await say(alex, { type: 'block', userId: 'sam' });
  await say(alex, { type: 'join', roomId });
  assert.equal(alex.last('joined').audience, 1, 'Sam, whom he blocked, is left out');
  await say(sam, { type: 'join', roomId });
  assert.equal(sam.last('joined').audience, 1, 'and Alex, who blocked Sam, from Sam’s count');

  await say(alex, { type: 'send', roomId, clientId: 'g1', body: 'Seven at the Lodge?' });
  const messageId = alex.last('sent').message.id;
  await say(olly, { type: 'join', roomId });
  await say(olly, { type: 'read', roomId });
  await say(alex, { type: 'join', roomId });
  const joined = alex.last('joined');
  assert.equal(joined.readStates.length, joined.audience, 'read by everyone');
  await say(alex, { type: 'message_info', messageId });
  assert.deepEqual(alex.last('message_info').notYet, []);

  // A DM with someone blocked: nobody to read it.
  await say(alex, { type: 'dm', userId: 'sam' });
  assert.equal(alex.last('joined').audience, 0);
});

// Link previews. The website is never called: a stub stands in for it, and
// the previews it names are rows put in LinkPreview here.
const LP1 = {
  id: 'lp1',
  url: 'https://manchestergents.com/events/x',
  kind: 'night',
  title: 'Lodge Social: January',
  description: 'Doors at 7',
  siteName: 'Manchester Gents',
  imagePath: '/api/v1/link-preview/lp1/image?v=276a1ac00ba4'
};
const LP2 = { id: 'lp2', url: 'https://b.com', kind: 'web', title: 'B', description: null, siteName: null, imagePath: null };

function insertPreviews() {
  return sql(`INSERT INTO "LinkPreview" ("id","url","kind","title","description","siteName","imageUrl") VALUES
    ('lp1','https://manchestergents.com/events/x','night','Lodge Social: January','Doors at 7','Manchester Gents','https://example.com/a.jpg'),
    ('lp2','https://b.com','web','B',NULL,NULL,NULL)`);
}

// Answers each link with the preview id in `answers` (or none), as the website would.
function previewStub(answers = { 'https://manchestergents.com/events/x': 'lp1', 'https://b.com': 'lp2' }) {
  const asked = [];
  const fn = async (url) => {
    asked.push(url);
    return answers[url] ? { id: answers[url], url, kind: 'web', title: 'x', description: null, siteName: null, hasImage: false, imageVersion: null } : null;
  };
  fn.asked = asked;
  return fn;
}

// Holds every request until the test answers it.
function heldStub() {
  const pending = [];
  const fn = (url) => new Promise((resolve) => pending.push({ url, answer: (id) => resolve(id ? { id, url } : null) }));
  fn.pending = pending;
  return fn;
}

const previews = (c) => c.inbox.filter((m) => m.type === 'preview');
const tick = () => new Promise((resolve) => setImmediate(resolve));

// Alex (two phones) and Sam in their DM, with previews from `requestPreview`.
async function dmWithPreviews(requestPreview = previewStub(), options = {}) {
  const ctx = await setup({ requestPreview, ...options });
  await insertPreviews();
  const alex = await ctx.connect('alex');
  const alexPhone2 = await ctx.connect('alex');
  const sam = await ctx.connect('sam');
  await ctx.say(alex, { type: 'dm', userId: 'sam' });
  const roomId = alex.last('joined').roomId;
  await ctx.say(alexPhone2, { type: 'join', roomId });
  await ctx.say(sam, { type: 'join', roomId });
  const send = async (clientId, body) => {
    await ctx.say(alex, { type: 'send', roomId, clientId, body });
    return alex.last('sent').message.id;
  };
  return { ...ctx, alex, alexPhone2, sam, roomId, requestPreview, send, settled: () => ctx.hub.previewsSettled() };
}

test('link previews: after a send with a link, everyone in the chat gets the preview; join and history carry it', async () => {
  const { alex, alexPhone2, sam, say, roomId, requestPreview, send, settled } = await dmWithPreviews();
  const messageId = await send('l1', 'see manchestergents.com/events/x.');
  assert.equal(alex.last('sent').message.preview, null, 'not there yet when sent');
  assert.equal(sam.last('message').message.preview, null);
  await settled();

  assert.deepEqual(requestPreview.asked, ['https://manchestergents.com/events/x']);
  for (const c of [alex, alexPhone2, sam]) {
    assert.deepEqual(previews(c), [{ type: 'preview', roomId, messageId, preview: LP1 }]);
  }
  await say(sam, { type: 'history', roomId });
  assert.deepEqual(sam.last('history').messages.find((m) => m.id === messageId).preview, LP1);
  await say(alex, { type: 'join', roomId });
  assert.deepEqual(alex.last('joined').messages.find((m) => m.id === messageId).preview, LP1);

  await send('l2', 'no links here');
  await settled();
  assert.equal(requestPreview.asked.length, 1, 'nothing asked for a message without a link');
  await say(alex, { type: 'send', roomId, clientId: 'l1', body: 'see manchestergents.com/events/x.' });
  await settled();
  assert.equal(requestPreview.asked.length, 1, 'nor for a retried send that already landed');
  assert.deepEqual(alex.last('sent').message.preview, LP1, 'which comes back with its preview');
});

test('link previews: no picture means no imagePath; a preview the website deleted, or a deleted message, shows none', async () => {
  const { sam, say, roomId, send, settled } = await dmWithPreviews();
  const b = await send('l1', 'try https://b.com');
  const x = await send('l2', 'and manchestergents.com/events/x');
  await settled();
  assert.deepEqual(sam.last('preview'), { type: 'preview', roomId, messageId: x, preview: LP1 });
  assert.deepEqual(previews(sam).find((p) => p.messageId === b).preview, LP2);

  await sql(`DELETE FROM "LinkPreview" WHERE "id" = 'lp2'`);
  await sql(`UPDATE "ChatMessage" SET "deletedAt" = now() WHERE "id" = '${x}'`);
  await say(sam, { type: 'history', roomId });
  const shown = sam.last('history').messages;
  assert.equal(shown.find((m) => m.id === b).preview, null);
  assert.equal(shown.find((m) => m.id === x).preview, null);
});

test('remove_preview: the sender only; tells everyone once; stays removed through edits', async () => {
  const { alex, alexPhone2, sam, say, roomId, requestPreview, send, settled } = await dmWithPreviews();
  const messageId = await send('l1', 'see manchestergents.com/events/x');
  await settled();

  await say(sam, { type: 'remove_preview', messageId, ref: 'no' });
  assert.deepEqual(sam.last('error'), { type: 'error', code: 'forbidden', message: 'Not your message.', ref: 'no' });
  assert.equal(previews(alex).length, 1);

  await say(alex, { type: 'remove_preview', messageId, ref: 'rp' });
  assert.deepEqual(alex.last('ok'), { type: 'ok', ref: 'rp' });
  for (const c of [alex, alexPhone2, sam]) assert.deepEqual(c.last('preview'), { type: 'preview', roomId, messageId, preview: null });
  await say(alex, { type: 'remove_preview', messageId, ref: 'again' });
  assert.deepEqual(alex.last('ok'), { type: 'ok', ref: 'again' }, 'removing twice is fine');
  assert.equal(previews(sam).length, 2, 'and tells nobody again');
  await say(sam, { type: 'history', roomId });
  assert.equal(sam.last('history').messages.find((m) => m.id === messageId).preview, null);

  await say(alex, { type: 'edit', messageId, body: 'see https://b.com instead' });
  await settled();
  assert.equal(requestPreview.asked.length, 1, 'an edit does not bring a removed preview back');
  assert.equal(sam.last('edited').message.preview, null);
  assert.equal(previews(sam).length, 2);

  await say(alex, { type: 'remove_preview', messageId: 'nope' });
  assert.equal(alex.last('error').code, 'not_found');
  await say(alex, { type: 'delete', messageId });
  await say(alex, { type: 'remove_preview', messageId });
  assert.equal(alex.last('error').code, 'not_found');
});

test('remove_preview: not in a chat you cannot read', async () => {
  const { connect, say, send, settled } = await dmWithPreviews();
  const messageId = await send('l1', 'see manchestergents.com/events/x');
  await settled();
  const olly = await connect('outsider');
  await say(olly, { type: 'remove_preview', messageId });
  assert.equal(olly.last('error').code, 'forbidden');
  assert.equal(await sql(`SELECT "previewRemoved" FROM "ChatMessage" WHERE "id" = '${messageId}'`), 'false');
});

test('edits: keeping the link keeps its preview; changing it clears it and asks for the new one; editing it out clears it', async () => {
  const { alex, sam, say, roomId, requestPreview, send, settled } = await dmWithPreviews();
  const messageId = await send('l1', 'see manchestergents.com/events/x');
  await settled();
  const nulls = () => previews(sam).filter((p) => p.preview === null).length;

  await say(alex, { type: 'edit', messageId, body: 'see manchestergents.com/events/x tonight' });
  await settled();
  assert.equal(requestPreview.asked.length, 1, 'the same link is not asked for again');
  assert.deepEqual(alex.last('edited').message.preview, LP1);
  assert.deepEqual(sam.last('edited').message.preview, LP1);
  assert.equal(previews(sam).length, 1);

  await say(alex, { type: 'edit', messageId, body: 'see https://b.com' });
  assert.equal(sam.last('edited').message.preview, null, 'the old card goes with the old link');
  await settled();
  assert.deepEqual(requestPreview.asked, ['https://manchestergents.com/events/x', 'https://b.com']);
  assert.deepEqual(
    previews(sam).map((p) => p.preview?.id ?? null),
    ['lp1', null, 'lp2']
  );

  await say(alex, { type: 'edit', messageId, body: 'never mind' });
  await settled();
  assert.equal(requestPreview.asked.length, 2);
  assert.equal(nulls(), 2);
  assert.deepEqual(sam.last('preview'), { type: 'preview', roomId, messageId, preview: null });
  assert.equal(await sql(`SELECT count(*) FROM "ChatMessage" WHERE "id" = '${messageId}' AND "linkPreviewId" IS NULL`), '1');

  await say(alex, { type: 'edit', messageId, body: 'still no link' });
  await settled();
  assert.equal(nulls(), 2, 'no preview, nothing to clear');
});

test('link previews: a website answer of none, or a failure, tells nobody', async () => {
  const { alex, sam, send, settled } = await dmWithPreviews(previewStub({}));
  const messageId = await send('l1', 'see manchestergents.com/events/x');
  await settled();
  assert.equal(previews(alex).length + previews(sam).length, 0);
  assert.equal(await sql(`SELECT count(*) FROM "ChatMessage" WHERE "id" = '${messageId}' AND "linkPreviewId" IS NULL`), '1');

  const errors = [];
  const failing = await dmWithPreviews(
    async () => {
      throw new Error('website down');
    },
    { log: { error: (...a) => errors.push(a.join(' ')) } }
  );
  await failing.send('l1', 'see manchestergents.com/events/x');
  assert.ok(failing.alex.last('sent'), 'the send itself is not held up');
  await failing.settled();
  assert.equal(previews(failing.sam).length, 0);
  assert.equal(errors.length, 1);
  assert.match(errors[0], /website down/);
});

test('link previews: a late answer is dropped if the link changed, the message was deleted or its preview removed', async () => {
  const held = heldStub();
  const { alex, sam, say, roomId, send, settled } = await dmWithPreviews(held);
  const edited = await send('l1', 'see manchestergents.com/events/x');
  await say(alex, { type: 'edit', messageId: edited, body: 'see https://b.com' });
  const deleted = await send('l2', 'see manchestergents.com/events/x');
  await say(alex, { type: 'delete', messageId: deleted });
  const removed = await send('l3', 'see manchestergents.com/events/x');
  await say(alex, { type: 'remove_preview', messageId: removed });
  assert.equal(held.pending.length, 4);

  for (const p of held.pending) p.answer(p.url === 'https://b.com' ? 'lp2' : 'lp1');
  await settled();
  assert.deepEqual(
    previews(sam).map((p) => [p.messageId, p.preview?.id ?? null]),
    [
      [removed, null],
      [edited, 'lp2']
    ]
  );
  assert.equal(await sql(`SELECT count(*) FROM "ChatMessage" WHERE "linkPreviewId" IS NOT NULL`), '1');
  await say(sam, { type: 'history', roomId });
  assert.deepEqual(sam.last('history').messages.find((m) => m.id === edited).preview, LP2);
});

test('link previews: nobody who blocked the sender hears of them', async () => {
  const ctx = await setup({ requestPreview: previewStub() });
  await insertPreviews();
  const alex = await ctx.connect('alex');
  const sam = await ctx.connect('sam');
  const admin = await ctx.connect('admin');
  for (const c of [alex, sam, admin]) await ctx.say(c, { type: 'join', eventId: 'ev1' });
  const roomId = alex.last('joined').roomId;
  await ctx.say(sam, { type: 'block', userId: 'admin' });
  await ctx.say(admin, { type: 'send', roomId, clientId: 'e1', body: 'Details: manchestergents.com/events/x' });
  await ctx.hub.previewsSettled();
  assert.equal(previews(alex).length, 1);
  assert.equal(previews(admin).length, 1);
  assert.equal(previews(sam).length, 0);
});

test('link previews: at most 4 asked for at once; the rest wait their turn', async () => {
  const held = heldStub();
  const { send, settled } = await dmWithPreviews(held);
  for (let i = 0; i < 7; i++) await send(`q${i}`, `link ${i}: https://b.com/${i}`);
  assert.equal(held.pending.length, 4);
  let answered = 0;
  while (answered < held.pending.length) {
    held.pending[answered++].answer(null);
    await tick();
    assert.ok(held.pending.length - answered <= 4);
  }
  await settled();
  assert.deepEqual(
    held.pending.map((p) => p.url),
    [0, 1, 2, 3, 4, 5, 6].map((i) => `https://b.com/${i}`)
  );
});

test('link previews: off without a website; messages still send', async () => {
  const { connect, say, hub } = await setup();
  const alex = await connect('alex');
  await say(alex, { type: 'join', eventId: 'ev1' });
  await say(alex, { type: 'send', roomId: alex.last('joined').roomId, clientId: 'x', body: 'see manchestergents.com/events/x' });
  assert.equal(alex.last('sent').message.preview, null);
  await hub.previewsSettled();
  assert.equal(previews(alex).length, 0);
});

test('store edit: the preview stays only if the text it saw is still the text being replaced', async () => {
  const { store, send } = await dmWithPreviews();
  const messageId = await send('l1', 'see manchestergents.com/events/x');
  await sql(`UPDATE "ChatMessage" SET "linkPreviewId" = 'lp1' WHERE "id" = '${messageId}'`);

  const kept = await store.editMessage(messageId, 'see manchestergents.com/events/x now', { keepPreview: true, seenBody: 'see manchestergents.com/events/x' });
  assert.deepEqual([kept.previewCleared, kept.stale], [false, false]);
  assert.deepEqual(kept.message.preview, LP1);

  const stale = await store.editMessage(messageId, 'see manchestergents.com/events/x later', { keepPreview: true, seenBody: 'something older' });
  assert.deepEqual([stale.previewCleared, stale.stale], [true, true], 'someone else edited it meanwhile: the card can’t be trusted');
  assert.equal(stale.message.preview, null);
});

// Browser notifications. Olly has a browser subscription as well as his phone.
const OLLY_WEB = { kind: 'web', userId: 'outsider', endpoint: 'https://push.example.test/olly', p256dh: 'BOlly', auth: 'aOlly' };
async function dmWithOlly({ browserOnly = false } = {}) {
  const ctx = await setup();
  await sql(`INSERT INTO "WebPushSubscription" ("id","userId","endpoint","p256dh","auth") VALUES ('w1','outsider','${OLLY_WEB.endpoint}','BOlly','aOlly')`);
  if (browserOnly) await sql(`DELETE FROM "PushToken" WHERE "userId" = 'outsider'`);
  const alex = await ctx.connect('alex');
  await ctx.say(alex, { type: 'dm', userId: 'outsider' });
  return { ...ctx, alex, roomId: alex.last('joined').roomId };
}

test('browser notifications: a DM to a browser-only member goes to his browser', async () => {
  const { alex, say, pushes, roomId } = await dmWithOlly({ browserOnly: true });
  await say(alex, { type: 'send', roomId, clientId: 'w1', body: 'Pint?' });
  assert.equal(pushes.length, 1);
  assert.deepEqual(pushes[0].targets, [OLLY_WEB]);
  assert.deepEqual(pushes[0].msg.data, { roomId, messageId: alex.last('sent').message.id, url: `mcrgents://chat/${roomId}` });
});

test('browser notifications: a member with the app and a browser gets both; Expo targets keep their shape', async () => {
  const { alex, say, pushes, roomId } = await dmWithOlly();
  await say(alex, { type: 'send', roomId, clientId: 'w1', body: 'Pint?' });
  const { targets } = pushes[0];
  assert.deepEqual(
    targets.filter((t) => t.kind === 'expo'),
    [{ kind: 'expo', userId: 'outsider', token: 'ExponentPushToken[olly]' }]
  );
  assert.deepEqual(
    targets.filter((t) => t.kind === 'web'),
    [OLLY_WEB]
  );
});

test('browser notifications: none for a muted chat, while he is in the chat, or if he blocked the sender', async () => {
  const { alex, connect, say, pushes, roomId } = await dmWithOlly({ browserOnly: true });
  const olly = await connect('outsider');
  await say(olly, { type: 'join', roomId });
  await say(alex, { type: 'send', roomId, clientId: 'w1', body: 'Here?' });
  assert.equal(pushes.length, 0, 'no push while he has the chat open');

  await say(olly, { type: 'leave', roomId });
  await say(olly, { type: 'mute', roomId, muted: true });
  await say(alex, { type: 'send', roomId, clientId: 'w2', body: 'Muted?' });
  assert.equal(pushes.length, 0, 'muted chats send nothing to browsers');

  await say(olly, { type: 'mute', roomId, muted: false });
  await say(olly, { type: 'block', userId: 'alex' });
  await say(alex, { type: 'send', roomId, clientId: 'w3', body: 'Blocked?' });
  assert.equal(pushes.length, 0, 'nothing from someone he blocked');
});

test('browser notifications: reaction pushes reach the author’s browser', async () => {
  const { alex, connect, say, pushes, roomId } = await dmWithOlly({ browserOnly: true });
  const olly = await connect('outsider');
  await say(olly, { type: 'join', roomId });
  await say(olly, { type: 'send', roomId, clientId: 'o1', body: 'Evening' });
  await say(olly, { type: 'leave', roomId });
  await say(alex, { type: 'join', roomId });
  await say(alex, { type: 'react', messageId: olly.last('sent').message.id, emoji: '🥃' });
  assert.deepEqual(pushes.at(-1).targets, [OLLY_WEB]);
});

test('browser notifications: report alerts go to admins’ browsers too', async () => {
  const { store } = await setup();
  await sql(`INSERT INTO "WebPushSubscription" ("id","userId","endpoint","p256dh","auth") VALUES ('w2','admin','https://push.example.test/leo','BLeo','aLeo'),
    ('w3','alex','https://push.example.test/alex','BAlex','aAlex')`);
  await sql(`INSERT INTO "PushToken" ("id","userId","token","platform","updatedAt") VALUES ('p3','admin','ExponentPushToken[leo]','ios',now())`);
  const targets = await store.adminPushTargets();
  assert.deepEqual(
    targets.sort((a, b) => a.kind.localeCompare(b.kind)),
    [
      { kind: 'expo', userId: 'admin', token: 'ExponentPushToken[leo]' },
      { kind: 'web', userId: 'admin', endpoint: 'https://push.example.test/leo', p256dh: 'BLeo', auth: 'aLeo' }
    ]
  );
});

test('browser notifications: the website’s web_push notice is checked before anything is sent', async () => {
  const sent = [];
  const logged = [];
  const { hub } = await setup({
    sendWebPush: async (userIds, msg) => sent.push({ userIds, msg }),
    log: { error: (...a) => logged.push(a.join(' ')), warn: (...a) => logged.push(a.join(' ')) }
  });
  await hub.onWebPush({ type: 'web_push', userIds: ['alex', 'sam', 'alex'], title: 'See you at the Lodge', body: 'Doors at 7', path: '/events/lodge-jan' });
  assert.deepEqual(sent, [{ userIds: ['alex', 'sam'], msg: { title: 'See you at the Lodge', body: 'Doors at 7', path: '/events/lodge-jan' } }]);

  const bad = [
    { type: 'web_push', userIds: 'alex', title: 't', body: 'b' },
    { type: 'web_push', userIds: [1, 2], title: 't', body: 'b' },
    { type: 'web_push', userIds: [], title: 't', body: 'b' },
    { type: 'web_push', userIds: Array.from({ length: 501 }, (_, i) => `u${i}`), title: 't', body: 'b' },
    { type: 'web_push', userIds: ['alex'], title: 5, body: 'b' },
    { type: 'web_push', userIds: ['alex'], title: 't', body: null },
    { type: 'web_push', userIds: ['alex'], title: '', body: 'b' },
    { type: 'web_push', userIds: ['alex'], title: 't', body: 'b', path: 7 }
  ];
  for (const notice of bad) await hub.onWebPush(notice);
  assert.equal(sent.length, 1, 'invalid notices send nothing');
  assert.equal(logged.length, bad.length, 'each one is logged');

  // A path that isn't one of the site's own pages opens the home page.
  await hub.onWebPush({ type: 'web_push', userIds: ['alex'], title: 't', body: 'b', path: '//evil.example/x' });
  assert.equal(sent.at(-1).msg.path, '/');
  await hub.onWebPush({ type: 'web_push', userIds: ['alex'], title: 't', body: 'b' });
  assert.equal(sent.at(-1).msg.path, '/');
});

test('browser notifications: web_push notices are ignored with web push off', async () => {
  const { hub } = await setup({ log: { error: () => {}, warn: () => {} } });
  await hub.onWebPush({ type: 'web_push', userIds: ['alex'], title: 't', body: 'b' });
});

test('reactions: two quick reactions reach everyone with the newer summary last', async () => {
  const { alex, sam, admin, say, messageId } = await eventRoomWithMessage();
  // Hold back the result of the first reaction lookup, so the second
  // reaction's events are ready first.
  const realQuery = pool.query.bind(pool);
  let armed = true;
  let queried;
  const firstLookup = new Promise((resolve) => (queried = resolve));
  pool.query = async (text, ...rest) => {
    const result = await realQuery(text, ...rest);
    if (armed && typeof text === 'string' && /SELECT/i.test(text) && /FROM "ChatReaction"/.test(text)) {
      armed = false;
      queried();
      await new Promise((resolve) => setTimeout(resolve, 150));
    }
    return result;
  };
  try {
    const first = say(alex, { type: 'react', messageId, emoji: '🥃' });
    await firstLookup;
    await say(sam, { type: 'react', messageId, emoji: '❤️' });
    await first;
  } finally {
    pool.query = realQuery;
  }
  for (const c of [alex, sam, admin]) assert.equal(c.last('reaction').reactions.total, 2, `${c.state.user.id} ends on the newest summary`);
});

test('reactions: one lookup per reaction, however many people are in the chat', async () => {
  const { alex, say, messageId } = await eventRoomWithMessage();
  const realQuery = pool.query.bind(pool);
  const lookups = [];
  pool.query = (text, ...rest) => {
    if (typeof text === 'string' && /FROM "ChatReaction"/.test(text) && /SELECT/i.test(text)) lookups.push(text);
    return realQuery(text, ...rest);
  };
  try {
    await say(alex, { type: 'react', messageId, emoji: '🥃' });
  } finally {
    pool.query = realQuery;
  }
  assert.equal(lookups.length, 1);
});

test('read receipts: a member change that leaves receipts alone sends no read states', async () => {
  const { hub, alex, sam, say, roomId } = await dmWithAlexMessage();
  await say(sam, { type: 'read', roomId });
  alex.inbox.length = 0;
  await sql(`UPDATE "User" SET "readReceiptsNoteSeenAt" = now(), "chatBannedAt" = NULL WHERE "id" = 'sam'`);
  await hub.onUserChanged({ userId: 'sam' });
  assert.deepEqual(readStatesOf(alex), [], 'the note, a ban lifted, a name change: nothing to resend');
  await sql(`UPDATE "User" SET "readReceipts" = false WHERE "id" = 'sam'`);
  await hub.onUserChanged({ userId: 'sam' });
  assert.deepEqual(
    readStatesOf(alex).map((s) => s.at),
    [null]
  );
});

test(
  'timestamps: reads, messages, reactions and edits are stored in UTC whatever the session time zone',
  { skip: !process.env.TEST_DATABASE_URL && 'needs TEST_DATABASE_URL' },
  async () => {
    await setup();
    const pg = (await import('pg')).default;
    const tzPool = new pg.Pool({ connectionString: process.env.TEST_DATABASE_URL, max: 1, options: '-c TimeZone=Pacific/Kiritimati' });
    try {
      assert.equal((await tzPool.query('SHOW TimeZone')).rows[0].TimeZone, 'Pacific/Kiritimati');
      const store = createStore(tzPool);
      const room = await store.directRoom('alex', 'sam');
      const { message } = await store.insertMessage({ roomId: room.id, userId: 'alex', body: 'Evening', clientId: 'tz1' });
      await store.setReaction(message.id, 'sam', '🥃');
      await store.editMessage(message.id, 'Evening all', { keepPreview: true, seenBody: 'Evening' });
      const read = await store.markRead(room.id, 'sam');
      assert.equal(read.counted, true);
      const off = async (q) => Math.abs(Number(await sql(q)) - Date.now() / 1000);
      const epoch = (col) => `extract(epoch from ${col})`;
      assert.ok((await off(`SELECT ${epoch('"lastReadAt"')} FROM "ChatRoomMember" WHERE "roomId" = '${room.id}' AND "userId" = 'sam'`)) < 120, 'lastReadAt');
      assert.ok((await off(`SELECT ${epoch('"createdAt"')} FROM "ChatMessage" WHERE "id" = '${message.id}'`)) < 120, 'message createdAt');
      assert.ok((await off(`SELECT ${epoch('"editedAt"')} FROM "ChatMessage" WHERE "id" = '${message.id}'`)) < 120, 'message editedAt');
      assert.ok((await off(`SELECT ${epoch('"editedAt"')} FROM "ChatMessageEdit" WHERE "messageId" = '${message.id}'`)) < 120, 'edit editedAt');
      assert.ok((await off(`SELECT ${epoch('"createdAt"')} FROM "ChatReaction" WHERE "messageId" = '${message.id}'`)) < 120, 'reaction createdAt');
      assert.ok((await off(`SELECT ${epoch('"lastMessageAt"')} FROM "ChatRoom" WHERE "id" = '${room.id}'`)) < 120, 'room lastMessageAt');
      // Memberships: their createdAt is the "since" unread counts compare with messages.
      assert.ok(
        (await off(`SELECT ${epoch('"createdAt"')} FROM "ChatRoomMember" WHERE "roomId" = '${room.id}' AND "userId" = 'alex'`)) < 120,
        'DM member createdAt'
      );
      const group = await store.createGroup({ creatorId: 'alex', title: 'Pre-drinks', userIds: ['sam'] });
      assert.ok((await off(`SELECT ${epoch('max("createdAt")')} FROM "ChatRoomMember" WHERE "roomId" = '${group.id}'`)) < 120, 'group member createdAt');
      assert.ok((await off(`SELECT ${epoch('min("createdAt")')} FROM "ChatRoomMember" WHERE "roomId" = '${group.id}'`)) < 120, 'group member createdAt');
      await store.communityRoom();
      await store.setMuted('community', 'sam', true);
      assert.ok(
        (await off(`SELECT ${epoch('"createdAt"')} FROM "ChatRoomMember" WHERE "roomId" = 'community' AND "userId" = 'sam'`)) < 120,
        'mute row createdAt'
      );
    } finally {
      await tzPool.end();
    }
  }
);

test('reactions: one failed lookup doesn’t stop the reactions queued behind it', async () => {
  const errors = [];
  const { connect, say, store } = await setup({ log: { error: (...a) => errors.push(a.join(' ')) } });
  const alex = await connect('alex');
  const sam = await connect('sam');
  await say(alex, { type: 'dm', userId: 'sam' });
  const roomId = alex.last('joined').roomId;
  await say(sam, { type: 'join', roomId });
  await say(sam, { type: 'send', roomId, clientId: 'q1', body: 'Evening' });
  const messageId = sam.last('sent').message.id;

  const real = store.reactionRows.bind(store);
  let calls = 0;
  let release;
  const held = new Promise((resolve) => (release = resolve));
  store.reactionRows = async (...args) => {
    calls += 1;
    if (calls === 1) {
      await held;
      throw new Error('lookup failed');
    }
    return real(...args);
  };
  const first = say(alex, { type: 'react', messageId, emoji: '🥃' });
  await new Promise((r) => setTimeout(r, 50));
  const second = say(sam, { type: 'react', messageId, emoji: '❤️' });
  await new Promise((r) => setTimeout(r, 50));
  release();
  await Promise.all([first, second]);
  assert.equal(alex.last('reaction')?.reactions.total, 2, 'the second reaction still reaches everyone');
  assert.equal(errors.length, 1, 'the failure is logged once');
});
