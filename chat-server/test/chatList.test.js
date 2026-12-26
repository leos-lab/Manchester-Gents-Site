// The chat list follows what happens in chats that aren't open: new chats,
// new and deleted messages, and your own from another device.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setup, sql } from './setup.js';

const news = (c) => c.inbox.filter((m) => m.type === 'rooms_changed').length;
const hush = (...conns) => conns.forEach((c) => (c.inbox.length = 0));
let n = 0;
const send = (ctx, c, roomId, body = 'Evening') => ctx.say(c, { type: 'send', roomId, clientId: `l${(n += 1)}`, body });

// Alex has their DM with Sam open; Sam is connected, looking at the list.
async function dm() {
  const ctx = await setup();
  const alex = await ctx.connect('alex');
  const alexLaptop = await ctx.connect('alex');
  const sam = await ctx.connect('sam');
  const olly = await ctx.connect('outsider');
  await ctx.say(alex, { type: 'dm', userId: 'sam' });
  return { ...ctx, alex, alexLaptop, sam, olly, roomId: alex.last('joined').roomId };
}

async function lastLine(ctx, c, roomId) {
  await ctx.say(c, { type: 'rooms' });
  const room = c.last('rooms').rooms.find((r) => r.id === roomId);
  return room && [room.lastSender?.name ?? null, room.lastBody];
}

test('a first message in a new chat reaches the other member’s list, and the sender’s other devices', async () => {
  const ctx = await dm();
  const { alex, alexLaptop, sam, olly, roomId } = ctx;
  assert.equal(await lastLine(ctx, sam, roomId), undefined, 'not listed before anyone has written');
  await send(ctx, alex, roomId, 'Pint?');
  assert.deepEqual([news(sam), news(alexLaptop)], [1, 1]);
  assert.deepEqual([news(alex), news(olly)], [0, 0], 'not where the chat is open, nor to anyone outside it');
  assert.deepEqual(await lastLine(ctx, sam, roomId), ['Alex', 'Pint?']);
});

test('messages in a row: told at once, then together', async () => {
  const ctx = await dm();
  const { alex, sam, roomId, passTime } = ctx;
  for (let i = 0; i < 5; i += 1) await send(ctx, alex, roomId, `${i}`);
  assert.equal(news(sam), 1);
  await passTime(2000);
  assert.equal(news(sam), 2, 'the other four in one');
  await passTime(2000);
  assert.equal(news(sam), 2, 'nothing more to tell');
  await send(ctx, alex, roomId);
  assert.equal(news(sam), 3, 'quiet since: at once again');
});

test('the community chat: everyone hears, but seldom', async () => {
  const ctx = await dm();
  const { alex, sam, olly, say, passTime } = ctx;
  await say(alex, { type: 'join', roomId: 'community' });
  for (let i = 0; i < 4; i += 1) await send(ctx, alex, 'community', `${i}`);
  // Within a few seconds of each other, so they don't all reload at once.
  await passTime(5000);
  assert.deepEqual([news(sam), news(olly), news(alex)], [1, 1, 0]);
  await passTime(4000);
  assert.equal(news(olly), 1);
  await passTime(1000);
  await passTime(5000);
  assert.equal(news(olly), 2);
});

test('the community chat: not everyone in the same moment, nor someone who has gone', async () => {
  const ctx = await dm();
  const { hub, alex, sam, olly, say } = ctx;
  const waits = [];
  hub.setTimer = (fn, ms) => waits.push({ fn, ms });
  await say(alex, { type: 'join', roomId: 'community' });
  await send(ctx, alex, 'community');
  const spread = waits.filter((w) => w.ms <= 5000);
  assert.equal(spread.length, 3, 'one for each connection without it open');
  assert.ok(new Set(spread.map((w) => w.ms)).size > 1);
  hub.detach(olly);
  spread.forEach((w) => w.fn());
  assert.deepEqual([news(sam), news(olly)], [1, 0]);
});

test('a new name or picture: only the people in the group hear, with it open or not', async () => {
  const ctx = await dm();
  const { hub, alex, sam, olly, say, passTime } = ctx;
  await say(alex, { type: 'create_group', title: 'Whisky', userIds: ['sam'] });
  const roomId = alex.last('ok')?.roomId ?? (await sql(`SELECT "id" FROM "ChatRoom" WHERE "title" = 'Whisky'`));
  await say(alex, { type: 'join', roomId });
  await passTime(2000);
  await passTime(2000);
  hush(alex, sam, olly);
  await say(alex, { type: 'rename_group', roomId, title: 'Gin' });
  await passTime(2000);
  assert.ok(news(alex) >= 1 && news(sam) >= 1);
  assert.equal(news(olly), 0);
  await passTime(2000);
  hush(alex, sam, olly);
  await hub.onRoomChanged({ roomId, photoUrl: 'https://example.com/a.jpg' });
  await passTime(2000);
  assert.deepEqual([news(alex), news(sam), news(olly)], [1, 1, 0]);
  await hub.onRoomChanged({ roomId: 'gone', photoUrl: null });
});

test('an announcement from the website: the lists that show the chat, even where its sender is blocked', async () => {
  const ctx = await dm();
  const { hub, sam, olly, say, passTime } = ctx;
  await say(sam, { type: 'join', roomId: 'community' });
  await say(olly, { type: 'block', userId: 'admin' });
  hush(sam, olly);
  await sql(`INSERT INTO "ChatMessage" ("id","roomId","userId","kind","body") VALUES ('ann2','community','admin','ANNOUNCEMENT','Doors at 7')`);
  await hub.onMessageCreated({ roomId: 'community', messageId: 'ann2' });
  await passTime(5000);
  assert.deepEqual([news(sam), news(olly)], [1, 1]);
});

test('someone who has blocked the sender hears nothing, and their list keeps to what they can see', async () => {
  const ctx = await dm();
  const { alex, sam, olly, say, passTime } = ctx;
  await say(alex, { type: 'join', roomId: 'community' });
  await say(sam, { type: 'join', roomId: 'community' });
  await send(ctx, sam, 'community', 'Evening all');
  await passTime(10_000);
  await say(olly, { type: 'block', userId: 'alex' });
  hush(olly);
  await send(ctx, alex, 'community', 'Anyone about?');
  await passTime(5000);
  assert.equal(news(olly), 0);
  assert.deepEqual(await lastLine(ctx, olly, 'community'), ['Sam', 'Evening all']);
  assert.deepEqual(await lastLine(ctx, sam, 'community'), ['Alex', 'Anyone about?']);
});

test('a deleted message leaves every list, the ones with the chat open too', async () => {
  const ctx = await dm();
  const { hub, alex, alexLaptop, sam, roomId, say, passTime } = ctx;
  await send(ctx, alex, roomId, 'First');
  await send(ctx, alex, roomId, 'Second');
  const messageId = alex.last('sent').message.id;
  await passTime(2000);
  await passTime(2000);
  hush(alex, alexLaptop, sam);
  await say(alex, { type: 'delete', messageId });
  assert.deepEqual([news(alex), news(alexLaptop), news(sam)], [1, 1, 1]);
  assert.deepEqual(await lastLine(ctx, sam, roomId), ['Alex', 'First']);

  // Removed by an admin on the website.
  await passTime(2000);
  hush(alex, alexLaptop, sam);
  const first = await sql(`SELECT "id" FROM "ChatMessage" WHERE "body" = 'First'`);
  await sql(`UPDATE "ChatMessage" SET "deletedAt" = now() WHERE "id" = '${first}'`);
  await hub.onMessageDeleted({ roomId, messageId: first });
  assert.deepEqual([news(alex), news(sam)], [1, 1]);
});

test('a mention is told once, not twice', async () => {
  const ctx = await dm();
  const { alex, sam, olly, say } = ctx;
  await say(alex, { type: 'join', roomId: 'community' });
  await say(alex, { type: 'send', roomId: 'community', clientId: 'm1', body: '@Sam hello', mentions: [{ userId: 'sam', offset: 0, length: 4 }] });
  await ctx.passTime(5000);
  assert.deepEqual([news(sam), news(olly)], [1, 1]);
});

test('a failed lookup never fails the send', async () => {
  const ctx = await dm();
  const { hub, alex, roomId } = ctx;
  hub.log = { error() {} };
  ctx.store.listedTo = async () => {
    throw new Error('database away');
  };
  await send(ctx, alex, roomId);
  assert.ok(alex.last('sent'));
  assert.equal(alex.last('error'), undefined);
});

test('a member’s profile photo goes: everyone connected hears whose, never its address', async () => {
  const { hub, alex, sam, olly } = await dm();
  hush(alex, sam, olly);
  hub.onAvatarGone({ userId: 'sam', photoUrl: 'https://example.com/a.jpg' });
  for (const c of [alex, sam, olly]) assert.deepEqual(c.inbox, [{ type: 'avatar_gone', userId: 'sam' }]);
});
