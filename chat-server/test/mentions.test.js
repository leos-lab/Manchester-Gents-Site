import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CONFIRM_EMAILS, pool, setup, sql } from './setup.js';
import { createStore } from '../src/store.js';
import { ChatHub } from '../src/hub.js';
import { MAX_MENTIONS, foldName, keptMentions, pickCandidates, readMentions } from '../src/mentions.js';

const at = (body, words, userId, from = 0) => ({ userId, offset: body.indexOf(words, from), length: words.length });

// A group of Alex (its admin), Sam and Olly. Alex and Sam have it open; Olly
// is connected with it closed.
async function group() {
  const ctx = await setup();
  const alex = await ctx.connect('alex');
  const sam = await ctx.connect('sam');
  const olly = await ctx.connect('outsider');
  await ctx.say(alex, { type: 'create_group', title: 'Pre-drinks', userIds: ['sam', 'outsider'] });
  const roomId = alex.last('joined').roomId;
  await ctx.say(sam, { type: 'join', roomId });
  let n = 0;
  const send = (c, body, mentions, extra = {}) => ctx.say(c, { type: 'send', roomId, clientId: `mn${n++}`, body, mentions, ...extra });
  const listed = async (c, id = roomId) => {
    await ctx.say(c, { type: 'rooms' });
    return c.last('rooms').rooms.find((r) => r.id === id);
  };
  return { ...ctx, alex, sam, olly, roomId, send, listed };
}

const users = (push) => push.targets.map((t) => t.userId);

// Pure rules

test('readMentions keeps well-formed slices, in order, and drops the rest', () => {
  const body = 'Evening @Sam and @Olly 🥃';
  const good = [at(body, '@Sam', 'sam'), at(body, '@Olly', 'olly')];
  assert.deepEqual(readMentions([good[1], good[0]], body), good, 'sorted by where they are');
  for (const bad of [undefined, null, 'x', {}, 7]) assert.deepEqual(readMentions(bad, body), []);
  const dropped = [
    null,
    { userId: 'sam' },
    { userId: 5, offset: 8, length: 4 },
    { userId: '', offset: 8, length: 4 },
    { userId: 'sam', offset: 8.5, length: 4 },
    { userId: 'sam', offset: '8', length: 4 },
    { userId: 'sam', offset: -1, length: 4 },
    { userId: 'sam', offset: 7, length: 5 }, // doesn't start with "@"
    { userId: 'sam', offset: 8, length: 1 }, // only the "@"
    { userId: 'sam', offset: 8, length: 0 },
    { userId: 'sam', offset: 8, length: 500 },
    { userId: 'sam', offset: 9e15, length: 4 }
  ];
  assert.deepEqual(readMentions([...dropped, good[0]], body), [good[0]]);
  assert.deepEqual(readMentions([good[0], { userId: 'olly', offset: 8, length: 4 }], body), [good[0]], 'two people can’t share the same words');
  assert.deepEqual(readMentions([good[0]], null), []);
});

test('readMentions counts UTF-16 units, never cuts an emoji, and follows trimming', () => {
  const body = '👨‍👩‍👧 @Sam🥃';
  const m = at(body, '@Sam', 'sam');
  assert.equal(m.offset, 9);
  assert.deepEqual(readMentions([m], body), [m]);
  assert.deepEqual(readMentions([{ ...m, length: 5 }], body), [], 'half of 🥃');
  assert.deepEqual(readMentions([{ ...m, length: 6 }], body), [{ ...m, length: 6 }]);
  assert.deepEqual(readMentions([{ ...m, offset: m.offset + 3 }], body, 3), [m], 'three spaces trimmed off the front');
});

test('keptMentions: an old build’s edit keeps the ones still in place', () => {
  const body = 'Hi @Sam and @Olly';
  const mentions = [at(body, '@Sam', 'sam'), at(body, '@Olly', 'olly')];
  assert.deepEqual(keptMentions(mentions, body, `${body}!`), mentions);
  assert.deepEqual(keptMentions(mentions, body, 'Hi @Sam or @Olly'), [mentions[0]]);
  assert.deepEqual(keptMentions(null, body, body), []);
});

test('candidates match the shown name and handle: words, accents, hyphens', () => {
  const people = [
    { id: '1', name: 'Sam Jones', handle: 'zed' },
    { id: '2', name: 'José Álvarez', handle: 'pepe' },
    { id: '3', name: 'Jean-Luc', handle: null },
    { id: '4', name: 'Bertie', handle: 'jam_man' }
  ];
  const ids = (q) => pickCandidates(people, q).map((p) => p.id);
  assert.deepEqual(ids('j'), ['3', '2', '1', '4'], 'first names, then other words, then handles');
  assert.deepEqual(ids('jose al'), ['2']);
  assert.deepEqual(ids('ÁLV'), ['2']);
  assert.deepEqual(ids('jean l'), ['3']);
  assert.deepEqual(ids('am'), [], 'not the middle of a word');
  assert.equal(ids('').length, 4);
  assert.equal(foldName('Zoë-Ann  B'), 'zoe ann b');
});

// Sending

test('a mention is stored and sent to everyone, in history too; old clients send none', async () => {
  const { alex, sam, say, roomId, send } = await group();
  const body = '🥃 @Sam, pint?';
  const m = at(body, '@Sam', 'sam');
  await send(alex, body, [m]);
  assert.deepEqual(alex.last('sent').message.mentions, [m]);
  assert.deepEqual(sam.last('message').message.mentions, [m]);
  await send(alex, 'No mentions field');
  assert.deepEqual(sam.last('message').message.mentions, []);
  assert.equal(await sql(`SELECT count(*) FROM "ChatMessage" WHERE "mentions" IS NULL AND "body" = 'No mentions field'`), '1', 'null, not an empty list');
  await say(sam, { type: 'history', roomId });
  assert.deepEqual(sam.last('history').messages.find((x) => x.body === body).mentions, [m]);
});

test('offsets are over the body as stored: spaces trimmed off the front move them', async () => {
  const { alex, send } = await group();
  const raw = '\n  @Sam hello  ';
  await send(alex, raw, [at(raw, '@Sam', 'sam')]);
  const { body, mentions } = alex.last('sent').message;
  assert.equal(body, '@Sam hello');
  assert.deepEqual(mentions, [{ userId: 'sam', offset: 0, length: 4 }]);
});

test('two people with the same name: each mention keeps its own person', async () => {
  const { alex, send } = await group();
  await sql(`UPDATE "User" SET "firstName" = 'Sam' WHERE "id" = 'outsider'`);
  const body = '@Sam and @Sam';
  const both = [at(body, '@Sam', 'outsider'), at(body, '@Sam', 'sam', 4)];
  await send(alex, body, both);
  assert.deepEqual(alex.last('sent').message.mentions, both);
});

test('the server drops mentions of people who can’t read the chat, yourself, and anyone blocked either way', async () => {
  const { alex, sam, olly, say, pushes, send } = await group();
  const body = '@Leo @Alex @Sam @Nobody @Olly';
  const all = [at(body, '@Leo', 'admin'), at(body, '@Alex', 'alex'), at(body, '@Sam', 'sam'), at(body, '@Nobody', 'nope'), at(body, '@Olly', 'outsider')];
  await send(alex, body, all);
  assert.deepEqual(alex.last('sent').message.mentions.map((m) => m.userId), ['sam', 'outsider'], 'the site admin isn’t in the group');
  assert.equal(alex.last('error'), undefined, 'quietly');
  assert.ok(pushes.every((p) => !users(p).includes('admin')));

  await say(alex, { type: 'block', userId: 'sam' });
  await say(olly, { type: 'block', userId: 'alex' });
  pushes.length = 0;
  const before = olly.inbox.length;
  await send(alex, body, all);
  assert.deepEqual(alex.last('sent').message.mentions, []);
  assert.deepEqual(pushes.flatMap(users).filter((id) => id === 'outsider'), [], 'no push through a block');
  assert.equal(olly.inbox.length, before, 'and no sign of it at all');
  assert.ok(sam);
});

test('an event chat: someone not going can’t be mentioned; a site admin can; nor can anyone in a DM', async () => {
  const { connect, say } = await setup();
  const alex = await connect('alex');
  await say(alex, { type: 'join', eventId: 'ev1' });
  const roomId = alex.last('joined').roomId;
  const body = '@Olly @Sam @Leo';
  const all = [at(body, '@Olly', 'outsider'), at(body, '@Sam', 'sam'), at(body, '@Leo', 'admin')];
  await say(alex, { type: 'send', roomId, clientId: 'e1', body, mentions: all });
  assert.deepEqual(alex.last('sent').message.mentions.map((m) => m.userId), ['sam', 'admin']);

  await say(alex, { type: 'dm', userId: 'sam' });
  await say(alex, { type: 'send', roomId: alex.last('joined').roomId, clientId: 'e2', body, mentions: all });
  assert.deepEqual(alex.last('sent').message.mentions, []);
});

test('one message carries at most so many mentions', async () => {
  const { alex, send } = await group();
  const body = '@Sam '.repeat(MAX_MENTIONS + 5).trim();
  await send(alex, body, Array.from({ length: MAX_MENTIONS + 5 }, (_, i) => ({ userId: 'sam', offset: i * 5, length: 4 })));
  assert.equal(alex.last('sent').message.mentions.length, MAX_MENTIONS);
});

// Edits, deletes, quotes

test('an edit brings its mentions again and never pushes; an old build’s edit keeps what it didn’t move', async () => {
  const { alex, sam, olly, say, pushes, send } = await group();
  await send(alex, 'Hi @Sam', [{ userId: 'sam', offset: 3, length: 4 }]);
  const messageId = alex.last('sent').message.id;
  pushes.length = 0;

  const body = 'Evening @Olly and @Sam';
  const both = [at(body, '@Olly', 'outsider'), at(body, '@Sam', 'sam')];
  await say(alex, { type: 'edit', messageId, body, mentions: [...both, { userId: 'admin', offset: 0, length: 3 }] });
  assert.deepEqual(alex.last('edited').message.mentions, both);
  assert.deepEqual(sam.last('edited').message.mentions, both);
  assert.equal(pushes.length, 0, 'no push for a mention an edit adds');
  assert.ok(olly.last('rooms_changed'), 'but the chat list follows');

  await say(alex, { type: 'edit', messageId, body: `${body}!` });
  assert.deepEqual(sam.last('edited').message.mentions, both, 'no mentions field: an old build');
  await say(alex, { type: 'edit', messageId, body: 'Evening all', mentions: [] });
  assert.deepEqual(sam.last('edited').message.mentions, []);
});

test('the same words with a different mention is still an edit', async () => {
  const { alex, sam, say, send } = await group();
  await send(alex, 'Hi @Sam');
  const messageId = alex.last('sent').message.id;
  const mentions = [{ userId: 'sam', offset: 3, length: 4 }];
  await say(alex, { type: 'edit', messageId, body: 'Hi @Sam', mentions });
  assert.deepEqual(sam.last('edited').message.mentions, mentions);
  const { inbox } = sam;
  const count = inbox.length;
  await say(alex, { type: 'edit', messageId, body: 'Hi @Sam', mentions });
  assert.equal(inbox.length, count, 'the same again: nobody hears');
});

test('a reply quotes the plain words; a deleted message has no mentions', async () => {
  const { alex, sam, say, send, store, roomId } = await group();
  await send(alex, 'Hi @Sam', [{ userId: 'sam', offset: 3, length: 4 }]);
  const messageId = alex.last('sent').message.id;
  await send(sam, 'Hello', undefined, { replyToId: messageId });
  assert.equal(alex.last('message').message.replyTo.text, 'Hi @Sam');
  await say(alex, { type: 'delete', messageId });
  assert.deepEqual((await store.history(roomId)).find((m) => m.id === messageId).mentions, []);
});

// Pushes

test('a mention gets through mute; everyone gets one push at most', async () => {
  const { alex, sam, olly, say, pushes, roomId, send } = await group();
  await sql(`INSERT INTO "PushToken" ("id","userId","token","platform","updatedAt") VALUES ('p3','outsider','ExponentPushToken[olly2]','ios',now())`);
  await say(sam, { type: 'leave', roomId });
  await say(olly, { type: 'mute', roomId, muted: true });

  await send(alex, 'Anyone about?');
  assert.deepEqual(pushes.map(users), [['sam']], 'muted: nothing');
  pushes.length = 0;

  await send(alex, '@Olly @Olly you about?', [
    { userId: 'outsider', offset: 0, length: 5 },
    { userId: 'outsider', offset: 6, length: 5 }
  ]);
  assert.equal(pushes.length, 2);
  const [mention, rest] = pushes;
  assert.equal(mention.msg.title, 'Alex mentioned you in Pre-drinks');
  assert.equal(mention.msg.body, '@Olly @Olly you about?');
  assert.deepEqual(mention.targets.map((t) => t.token).sort(), ['ExponentPushToken[olly2]', 'ExponentPushToken[olly]'], 'each phone once');
  assert.equal(rest.msg.title, 'Pre-drinks');
  assert.deepEqual(users(rest), ['sam'], 'the usual push leaves out who was mentioned');

  // Sent again after a lost reply: no second push.
  pushes.length = 0;
  const again = { type: 'send', roomId, clientId: 'dup', body: '@Olly', mentions: [{ userId: 'outsider', offset: 0, length: 5 }] };
  await say(alex, again);
  await say(alex, again);
  assert.equal(pushes.filter((p) => users(p).includes('outsider')).length, 1);
});

test('no mention push to someone with the chat open now', async () => {
  const { alex, pushes, send } = await group();
  await send(alex, '@Sam', [{ userId: 'sam', offset: 0, length: 4 }]);
  assert.ok(!pushes.flatMap(users).includes('sam'));
});

test('the community chat pushes to those mentioned only; an announcement that mentions you is one push', async () => {
  const { connect, say, pushes } = await setup();
  const admin = await connect('admin');
  await say(admin, { type: 'join', roomId: 'community' });
  const mentions = [{ userId: 'outsider', offset: 0, length: 5 }];
  await say(admin, { type: 'send', roomId: 'community', clientId: 'c1', body: '@Olly welcome', mentions });
  assert.deepEqual(pushes.map((p) => [p.msg.title, users(p)]), [['Leo L mentioned you in the community chat', ['outsider']]]);
  pushes.length = 0;
  await say(admin, { type: 'announce', roomId: 'community', clientId: 'c2', body: '@Olly is hosting', mentions });
  assert.deepEqual(pushes.map((p) => [p.msg.title, users(p)]), [
    ['Leo L mentioned you in the community chat', ['outsider']],
    ['📣 Community', ['sam']]
  ]);
});

// The chat list

test('unreadMentions: counted while muted, gone once read, never deleted messages', async () => {
  const { alex, sam, olly, say, roomId, send, listed } = await group();
  await say(olly, { type: 'mute', roomId, muted: true });
  const inChat = sam.inbox.filter((m) => m.type === 'rooms_changed').length;
  await send(alex, '@Sam', [{ userId: 'sam', offset: 0, length: 4 }]);
  assert.equal(sam.inbox.filter((m) => m.type === 'rooms_changed').length, inChat, 'the chat is open: the message is enough');
  await say(olly, { type: 'read', roomId });
  const mention = [{ userId: 'outsider', offset: 0, length: 5 }];
  await send(alex, '@Olly one', mention);
  assert.ok(olly.last('rooms_changed'), 'the list hears at once, with the chat closed');
  const first = alex.last('sent').message.id;
  await send(alex, '@Olly two', mention);
  await send(alex, 'nothing to see');
  let room = await listed(olly);
  assert.equal(room.unreadMentions, 2);
  assert.equal(room.unread, 3);
  assert.equal((await listed(alex)).unreadMentions, 0);

  await say(alex, { type: 'delete', messageId: first });
  assert.equal((await listed(olly)).unreadMentions, 1);
  await say(olly, { type: 'read', roomId });
  room = await listed(olly);
  assert.deepEqual([room.unreadMentions, room.unread], [0, 0]);

  // An edit of something already read doesn't bring it back.
  await say(alex, { type: 'edit', messageId: alex.last('sent').message.id, body: '@Olly look', mentions: mention });
  assert.equal((await listed(olly)).unreadMentions, 0);
});

test('unreadMentions: not from someone you’ve since blocked; a site admin not going still sees theirs', async () => {
  const { alex, olly, say, send, listed, connect } = await group();
  await send(alex, '@Olly', [{ userId: 'outsider', offset: 0, length: 5 }]);
  await say(olly, { type: 'block', userId: 'alex' });
  assert.equal((await listed(olly)).unreadMentions, 0);

  await say(alex, { type: 'join', eventId: 'ev1' });
  const night = alex.last('joined').roomId;
  await say(alex, { type: 'send', roomId: night, clientId: 'n1', body: '@Leo help', mentions: [{ userId: 'admin', offset: 0, length: 4 }] });
  const admin = await connect('admin');
  assert.equal((await listed(admin, night)).unreadMentions, 1);
  await say(admin, { type: 'read', roomId: night });
  assert.equal((await listed(admin, night)).unreadMentions, 0);
});

// The picker

test('mention_candidates: people who can read the chat, as members see them', async () => {
  const { alex, say, roomId } = await group();
  await sql(`UPDATE "User" SET "instagramHandle" = 'noinsta_olly12ab' WHERE "id" = 'outsider'`);
  await say(alex, { type: 'mention_candidates', roomId, q: '', ref: 'p1' });
  assert.deepEqual(alex.last('mention_candidates'), {
    type: 'mention_candidates',
    roomId,
    q: '',
    people: [
      { id: 'outsider', name: 'Olly', handle: null, photoUrl: null },
      { id: 'sam', name: 'Sam', handle: 'sam', photoUrl: null }
    ],
    ref: 'p1'
  });

  await say(alex, { type: 'join', eventId: 'ev1' });
  await say(alex, { type: 'mention_candidates', roomId: alex.last('joined').roomId, q: '' });
  assert.deepEqual(alex.last('mention_candidates').people.map((p) => p.id), ['admin', 'sam'], 'not someone who isn’t going');
});

test('mention_candidates: a hidden surname is never matched, and placeholders never listed', async () => {
  const { sam, say } = await group();
  const ask = async (q) => {
    await say(sam, { type: 'mention_candidates', roomId: 'community', q });
    return sam.last('mention_candidates').people.map((p) => p.id);
  };
  await say(sam, { type: 'join', roomId: 'community' });
  assert.deepEqual(await ask('al'), ['alex']);
  assert.deepEqual(await ask('smith'), [], 'Alex keeps his surname private');
  await sql(`UPDATE "User" SET "isPlaceholder" = true WHERE "id" = 'alex'`);
  assert.deepEqual(await ask('al'), []);
});

test('someone who hasn’t confirmed their email can’t open chat: not offered, not mentioned, no push', async () => {
  const { connect, say, pushes } = await setup();
  const alex = await connect('alex');
  await say(alex, { type: 'join', roomId: 'community' });
  await sql(`ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "emailVerifiedAt" TIMESTAMP(3)`);
  await sql(`UPDATE "User" SET "emailVerifiedAt" = CASE WHEN "id" = 'outsider' THEN NULL ELSE now() END`);
  await say(alex, { type: 'mention_candidates', roomId: 'community', q: '' });
  assert.deepEqual(alex.last('mention_candidates').people.map((p) => p.id), ['admin', 'sam']);
  await say(alex, { type: 'send', roomId: 'community', clientId: 'uc', body: '@Olly', mentions: [{ userId: 'outsider', offset: 0, length: 5 }] });
  assert.deepEqual(alex.last('sent').message.mentions, []);
  assert.equal(pushes.length, 0);
});

test('mention_candidates: at most 8, nobody blocked either way, and only in a chat you can read', async () => {
  const { alex, sam, olly, say, roomId, connect } = await group();
  await sql(`INSERT INTO "User" ("id","email","passwordHash","instagramHandle","firstName","updatedAt")
             SELECT 'x' || n, 'x' || n || '@x', 'x', 'x' || n, 'Xavier ' || n, now() FROM generate_series(1, 12) n; ${CONFIRM_EMAILS}`);
  await say(alex, { type: 'join', roomId: 'community' });
  await say(alex, { type: 'mention_candidates', roomId: 'community', q: 'xav' });
  assert.equal(alex.last('mention_candidates').people.length, 8);

  await say(alex, { type: 'block', userId: 'sam' });
  for (const c of [alex, sam]) {
    await say(c, { type: 'mention_candidates', roomId, q: '' });
    assert.deepEqual(c.last('mention_candidates').people.map((p) => p.id), ['outsider']);
  }

  const admin = await connect('admin');
  await say(admin, { type: 'mention_candidates', roomId, q: '' });
  assert.equal(admin.last('error').code, 'forbidden');
  await say(admin, { type: 'mention_candidates', roomId: 'nope', q: '' });
  assert.equal(admin.last('error').code, 'forbidden');
  await say(olly, { type: 'dm', userId: 'sam' });
  await say(olly, { type: 'mention_candidates', roomId: olly.last('joined').roomId, q: '' });
  assert.equal(olly.last('error').code, 'forbidden', 'not in DMs');
  assert.equal(admin.last('mention_candidates'), undefined);
});

test('mention_candidates has its own budget: typing a name never stops the send', async () => {
  const { alex, say, roomId, send } = await group();
  for (let i = 0; i < 35; i++) await say(alex, { type: 'mention_candidates', roomId, q: 's' });
  assert.equal(alex.last('error').code, 'rate_limited');
  await send(alex, 'Still here');
  assert.equal(alex.last('sent').message.body, 'Still here');
  await say(alex, { type: 'reactions', messageId: alex.last('sent').message.id });
  assert.ok(alex.last('reactions'));
});

// Mute

test('mute and unmute reach the member’s other phones and browsers, and nobody else', async () => {
  const { alex, sam, say, connect, roomId, listed } = await group();
  const laptop = await connect('sam');
  await say(sam, { type: 'mute', roomId, muted: true, ref: 'm' });
  assert.deepEqual(sam.last('muted'), { type: 'muted', roomId, muted: true, ref: 'm' });
  assert.equal(sam.inbox.filter((m) => m.type === 'muted').length, 1, 'the one that asked gets only its answer');
  assert.deepEqual(laptop.last('muted'), { type: 'muted', roomId, muted: true });
  assert.ok(laptop.last('rooms_changed'), 'an older build reloads its list');
  assert.equal((await listed(laptop)).muted, true);
  assert.equal(alex.last('muted'), undefined);

  await say(laptop, { type: 'mute', roomId, muted: false });
  assert.deepEqual(sam.last('muted'), { type: 'muted', roomId, muted: false });
  assert.equal((await listed(sam)).muted, false);
});

// Before the migration

test('without the mentions column everything works, only plain; it’s used once it’s there', async () => {
  const { alex, sam, say, roomId, pushes, connect } = await group();
  await say(sam, { type: 'leave', roomId });
  await sql(`ALTER TABLE "ChatMessage" DROP COLUMN "mentions"`);
  try {
    const store = createStore(pool);
    const old = new ChatHub({ store, secret: 'test-secret', sendPush: async (targets, msg) => pushes.push({ targets, msg }), log: { error: (...a) => assert.fail(a.join(' ')) } });
    old.attach(alex);
    alex.state.user = await store.getUser('alex');
    alex.state.blocked = new Set();
    const ask = (msg) => old.handle(alex, msg);
    const mentions = [{ userId: 'sam', offset: 0, length: 4 }];
    await ask({ type: 'join', roomId });
    await ask({ type: 'send', roomId, clientId: 'old1', body: '@Sam hi', mentions });
    assert.deepEqual(alex.last('sent').message.mentions, []);
    assert.deepEqual(pushes.at(-1).msg.title, 'Pre-drinks', 'the usual push');
    await ask({ type: 'edit', messageId: alex.last('sent').message.id, body: '@Sam hi!', mentions });
    assert.equal(alex.last('edited').message.body, '@Sam hi!');
    await ask({ type: 'rooms' });
    assert.equal(alex.last('rooms').rooms.find((r) => r.id === roomId).unreadMentions, 0);
    await ask({ type: 'delete', messageId: alex.last('sent').message.id });
    assert.ok(!alex.last('error'));
  } finally {
    await sql(`ALTER TABLE "ChatMessage" ADD COLUMN IF NOT EXISTS "mentions" JSONB`);
  }
  assert.equal(await createStore(pool).hasMentions(), true);
  assert.ok(connect);
});
