// Members who haven't come in to the new app or website yet (no welcome story
// finished, no chat read) can't be messaged or added to groups, and aren't in
// the community chat's member list or its mentions.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setup, sql } from './setup.js';

const away = (id) => sql(`UPDATE "User" SET "whatsNewSeenAt" = NULL WHERE "id" = '${id}'`);
const ids = (members) => members.map((m) => m.id).sort();

test('nobody can start a DM with someone who isn’t on the app yet', async () => {
  const { connect, say } = await setup();
  await away('sam');
  const alex = await connect('alex');
  await say(alex, { type: 'dm', userId: 'sam' });
  assert.equal(alex.last('joined'), undefined);
  assert.equal(alex.last('error').code, 'not_on_app');
  assert.match(alex.last('error').message, /^Sam .*isn’t on the new app or website yet/);
  assert.equal(await sql(`SELECT count(*) FROM "ChatRoom" WHERE "kind" = 'DIRECT'`), '0');
  // Once they've come in, it works.
  await sql(`UPDATE "User" SET "whatsNewSeenAt" = now() WHERE "id" = 'sam'`);
  await say(alex, { type: 'dm', userId: 'sam' });
  assert.equal(alex.last('joined').kind, 'DIRECT');
});

test('the community chat lists only members who are on the app', async () => {
  const { connect, say } = await setup();
  await away('sam');
  const alex = await connect('alex');
  await say(alex, { type: 'group_members', roomId: 'community' });
  assert.deepEqual(ids(alex.last('group_members').members), ['admin', 'alex', 'outsider']);
});

test('a night’s chat still lists everyone going', async () => {
  const { connect, say } = await setup();
  await away('sam');
  const alex = await connect('alex');
  await say(alex, { type: 'join', eventId: 'ev1' });
  await say(alex, { type: 'group_members', roomId: alex.last('joined').roomId });
  assert.deepEqual(ids(alex.last('group_members').members), ['alex', 'sam']);
});

test('they can’t be mentioned in the community chat, but can in a night’s', async () => {
  const { connect, say, store } = await setup();
  await away('sam');
  const alex = await connect('alex');
  await say(alex, { type: 'join', roomId: 'community' });
  assert.deepEqual(await store.mentionPeople('community', 'alex', 'sam'), []);
  assert.equal((await store.mentionable('community', 'alex', ['sam', 'outsider'])).has('sam'), false);
  await say(alex, { type: 'join', eventId: 'ev1' });
  const night = alex.last('joined').roomId;
  assert.deepEqual(ids(await store.mentionPeople(night, 'alex', 'sam')), ['sam']);
});

test('they can’t be added to a group', async () => {
  const { connect, say } = await setup();
  await away('sam');
  const alex = await connect('alex');
  await say(alex, { type: 'create_group', title: 'Pre-drinks', userIds: ['sam'] });
  assert.equal(alex.last('error').code, 'not_on_app');
  assert.equal(await sql(`SELECT count(*) FROM "ChatRoom" WHERE "kind" = 'GROUP'`), '0');
  await say(alex, { type: 'create_group', title: 'Pre-drinks', userIds: ['sam', 'outsider'] });
  const roomId = alex.last('joined').roomId;
  await say(alex, { type: 'group_members', roomId });
  assert.deepEqual(ids(alex.last('group_members').members), ['alex', 'outsider']);
  await say(alex, { type: 'add_members', roomId, userIds: ['sam'] });
  assert.equal(alex.last('members_added'), undefined);
  assert.equal(alex.last('error').code, 'not_on_app');
});

test('opening a chat counts as being on the app, story or not', async () => {
  const { connect, say } = await setup();
  await away('sam');
  const sam = await connect('sam');
  await say(sam, { type: 'join', roomId: 'community' });
  assert.equal(sam.last('joined').canPost, true); // nothing is closed to them
  await say(sam, { type: 'read', roomId: 'community' });
  const alex = await connect('alex');
  await say(alex, { type: 'dm', userId: 'sam' });
  assert.equal(alex.last('joined').kind, 'DIRECT');
});
