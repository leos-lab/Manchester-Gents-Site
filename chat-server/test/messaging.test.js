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
  await say(alex, { type: 'send', roomId, clientId: 'p1', body: 'Look at this', imageUrl: 'pinstripe:abc123' });
  const photoId = alex.last('sent').message.id;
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

  await say(alex, { type: 'send', roomId, clientId: 'p1', body: 'Look at this', imageUrl: 'pinstripe:abc123' });
  const photoId = alex.last('sent').message.id;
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
  const { alex, sam, connect, say, roomId, messageId } = await dmWithAlexMessage();
  const samElsewhere = await connect('sam'); // on the chat list, not in the chat
  const olly = await connect('outsider');
  const changes = (c) => c.inbox.filter((m) => m.type === 'rooms_changed').length;

  await say(alex, { type: 'edit', messageId, body: 'Evening, all' });
  assert.equal(changes(samElsewhere), 1);
  assert.equal(changes(alex), 1);
  assert.equal(changes(olly), 0, 'not to people outside the chat');

  await say(sam, { type: 'send', roomId, clientId: 's1', body: 'Hello' });
  await say(alex, { type: 'edit', messageId, body: 'Evening, everyone' });
  assert.equal(changes(samElsewhere), 1, 'not the latest message any more');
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
