// Someone who's told us they're under 18 is blocked while an admin checks, and
// hidden from other members until then (the website's lib/under18.js): in who's
// in a chat, mentions, reactions and read receipts. Nobody can message them. It all
// comes back if they're unblocked.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setup, sql } from './setup.js';

const block = (id = 'sam') => sql(`UPDATE "User" SET "under18At" = now(), "sessionVersion" = "sessionVersion" + 1 WHERE "id" = '${id}'`);
const unblock = (id = 'sam') => sql(`UPDATE "User" SET "under18At" = NULL WHERE "id" = '${id}'`);
const ids = (members) => members.map((m) => m.id).sort();
const listed = async (say, conn, roomId) => {
  await say(conn, { type: 'group_members', roomId });
  return ids(conn.last('group_members').members);
};

test('nobody can start a DM with them, and it doesn’t say why', async () => {
  const { connect, say } = await setup();
  await block();
  const alex = await connect('alex');
  await say(alex, { type: 'dm', userId: 'sam' });
  assert.equal(alex.last('joined'), undefined);
  assert.deepEqual([alex.last('error').code, alex.last('error').message], ['not_found', 'Member not found.']);
  assert.equal(await sql(`SELECT count(*) FROM "ChatRoom" WHERE "kind" = 'DIRECT'`), '0');
  await unblock();
  await say(alex, { type: 'dm', userId: 'sam' });
  assert.equal(alex.last('joined').kind, 'DIRECT');
});

test('nor write in a DM they already have, though it’s still there to read', async () => {
  const { connect, say } = await setup();
  const alex = await connect('alex');
  await say(alex, { type: 'dm', userId: 'sam' });
  const { roomId } = alex.last('joined');
  await say(alex, { type: 'send', roomId, body: 'Evening', clientId: 'a1' });
  await block();
  // One they had open, then opened again.
  await say(alex, { type: 'send', roomId, body: 'Are you coming?', clientId: 'a2' });
  assert.equal(alex.last('error').code, 'forbidden');
  await say(alex, { type: 'join', roomId });
  assert.deepEqual([alex.last('joined').canPost, alex.last('joined').messages.map((m) => m.body)], [false, ['Evening']]);
  await unblock();
  await say(alex, { type: 'send', roomId, body: 'Are you coming?', clientId: 'a3' });
  assert.equal(await sql(`SELECT count(*) FROM "ChatMessage" WHERE "roomId" = '${roomId}'`), '2');
});

test('they aren’t listed in any chat: the community, a night or a group', async () => {
  const { connect, say } = await setup();
  const alex = await connect('alex');
  await say(alex, { type: 'create_group', title: 'Pre-drinks', userIds: ['sam', 'outsider'] });
  const group = alex.last('joined').roomId;
  await say(alex, { type: 'join', eventId: 'ev1' });
  const night = alex.last('joined').roomId;
  await block();
  assert.deepEqual(await listed(say, alex, 'community'), ['admin', 'alex', 'outsider']);
  assert.deepEqual(await listed(say, alex, night), ['alex']);
  assert.deepEqual(await listed(say, alex, group), ['alex', 'outsider']);
  await unblock();
  assert.deepEqual(await listed(say, alex, night), ['alex', 'sam']);
  assert.deepEqual(await listed(say, alex, group), ['alex', 'outsider', 'sam']);
});

test('they can’t be added to a group', async () => {
  const { connect, say } = await setup();
  await block();
  const alex = await connect('alex');
  await say(alex, { type: 'create_group', title: 'Pre-drinks', userIds: ['sam', 'outsider'] });
  assert.equal(await sql(`SELECT string_agg("userId", ',' ORDER BY "userId") FROM "ChatRoomMember"`), 'alex,outsider');
});

test('they can’t be mentioned anywhere', async () => {
  const { connect, say, store } = await setup();
  const alex = await connect('alex');
  await say(alex, { type: 'create_group', title: 'Pre-drinks', userIds: ['sam'] });
  const group = alex.last('joined').roomId;
  await say(alex, { type: 'join', eventId: 'ev1' });
  const night = alex.last('joined').roomId;
  await say(alex, { type: 'join', roomId: 'community' });
  for (const roomId of ['community', night, group]) {
    assert.deepEqual(ids(await store.mentionPeople(roomId, 'alex', 'sam')), ['sam'], roomId);
    await block();
    assert.deepEqual(await store.mentionPeople(roomId, 'alex', 'sam'), [], roomId);
    assert.equal((await store.mentionable(roomId, 'alex', ['sam'])).size, 0, roomId);
    await unblock();
  }
});

test('their reactions and what they’ve read don’t show, to anyone', async () => {
  const { hub, connect, say, store } = await setup();
  const [alex, sam] = [await connect('alex'), await connect('sam')];
  await say(alex, { type: 'join', eventId: 'ev1' });
  const { roomId } = alex.last('joined');
  await say(alex, { type: 'send', roomId, body: 'See you there', clientId: 'a1' });
  const messageId = alex.last('sent').message.id;
  await say(sam, { type: 'join', roomId });
  await say(sam, { type: 'read', roomId });
  await say(sam, { type: 'react', messageId, emoji: '👍' });
  const seen = async () => {
    await say(alex, { type: 'join', roomId });
    const { messages, readStates, audience } = alex.last('joined');
    await say(alex, { type: 'message_info', messageId });
    await say(alex, { type: 'reactions', messageId });
    const info = alex.last('message_info');
    return [messages.at(-1).reactions.total, readStates.length, audience, info.readBy.length, info.reactions.length, alex.last('reactions').people.length, (await store.reactionRows(messageId, ['alex'])).length, info.notYet.length];
  };
  assert.deepEqual(await seen(), [1, 1, 1, 1, 1, 1, 1, 0]);
  await block();
  assert.deepEqual(await seen(), [0, 0, 0, 0, 0, 0, 0, 0]);
  // Whoever has the chat open is told straight away.
  await hub.onUserChanged({ userId: 'sam' });
  assert.deepEqual([alex.last('read_state').userId, alex.last('read_state').at], ['sam', null]);
  await unblock();
  assert.deepEqual(await seen(), [1, 1, 1, 1, 1, 1, 1, 0]);
});

test('a group isn’t left with only them as its admin', async () => {
  const { connect, say } = await setup();
  const alex = await connect('alex');
  await say(alex, { type: 'create_group', title: 'Pre-drinks', userIds: ['sam', 'outsider'] });
  const { roomId } = alex.last('joined');
  await say(alex, { type: 'set_admin', roomId, userId: 'sam', isAdmin: true });
  await block();
  // The only admin anyone can see.
  await say(alex, { type: 'set_admin', roomId, userId: 'alex', isAdmin: false });
  assert.equal(alex.last('error')?.message, 'A group needs at least one admin.');
  await unblock();
  assert.equal(await sql(`SELECT string_agg("userId", ',' ORDER BY "userId") FROM "ChatRoomMember" WHERE "roomId" = '${roomId}' AND "isAdmin"`), 'alex,sam');
});

test('it works before the website’s column is there', async () => {
  const { connect, say } = await setup();
  await sql('ALTER TABLE "User" RENAME COLUMN "under18At" TO "under18At_not_yet"');
  try {
    const alex = await connect('alex');
    assert.deepEqual(await listed(say, alex, 'community'), ['admin', 'alex', 'outsider', 'sam']);
    await say(alex, { type: 'dm', userId: 'sam' });
    assert.equal(alex.last('joined').canPost, true);
  } finally {
    await sql('ALTER TABLE "User" RENAME COLUMN "under18At_not_yet" TO "under18At"');
  }
});
