import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setup, sql } from './setup.js';
import { MAX_QUERY, SEARCH_PAGE, likePatterns, readQuery } from '../src/search.js';

// A group of Alex, Sam and Olly, which they all have open, made a year ago.
async function group() {
  const ctx = await setup();
  const alex = await ctx.connect('alex');
  const sam = await ctx.connect('sam');
  const olly = await ctx.connect('outsider');
  await ctx.say(alex, { type: 'create_group', title: 'Pre-drinks', userIds: ['sam', 'outsider'] });
  const roomId = alex.last('joined').roomId;
  await sql(`UPDATE "ChatRoomMember" SET "createdAt" = "createdAt" - interval '1 year' WHERE "roomId" = '${roomId}'`);
  for (const c of [sam, olly]) await ctx.say(c, { type: 'join', roomId });
  let n = 0;
  const send = async (c, body, extra = {}) => {
    await ctx.say(c, { type: 'send', roomId, clientId: `se${n++}`, body, ...extra });
    return c.last('sent').message;
  };
  const search = async (c, q, extra = {}) => {
    c.inbox.length = 0;
    await ctx.say(c, { type: 'search', roomId, q, ref: 9, ...extra });
    assert.equal(c.inbox.length, 1);
    return c.inbox[0];
  };
  const found = async (c, q, extra) => (await search(c, q, extra)).results.map((m) => m.body);
  return { ...ctx, alex, sam, olly, roomId, send, search, found };
}

// `count` messages from Sam, an hour ago, a second apart (or all at the same
// moment): "Line 1", "Line 2", …
const lines = (roomId, count, { step = '1 second', prefix = 'l' } = {}) =>
  sql(`INSERT INTO "ChatMessage" ("id", "roomId", "userId", "body", "createdAt")
       SELECT '${prefix}' || lpad(g::text, 4, '0'), '${roomId}', 'sam', 'Line ' || g, (now() AT TIME ZONE 'UTC') - interval '1 hour' + g * interval '${step}'
         FROM generate_series(1, ${count}) g`);

test('readQuery trims, composes and cuts; too short or not text is null', () => {
  for (const bad of [undefined, null, 5, {}, ['ab'], '', '  ', 'a', ' a ', '🥃', '\0\0a']) assert.equal(readQuery(bad), null);
  assert.equal(readQuery('  pint  '), 'pint');
  assert.equal(readQuery('🥃🥃'), '🥃🥃');
  assert.equal(readQuery('cafe\u0301'), 'café');
  assert.equal(readQuery('p\0int'), 'pint');
  assert.equal(readQuery('x'.repeat(50_000)).length, MAX_QUERY);
  assert.equal(readQuery(`a${' '.repeat(150)}b`), null);
});

test('likePatterns: wildcards are ordinary characters, apostrophes match either kind', () => {
  assert.deepEqual(likePatterns('50%_\\'), ['%50\\%\\_\\\\%']);
  assert.deepEqual(likePatterns("don't"), ["%don't%", '%don’t%']);
  assert.deepEqual(likePatterns('don’t'), ['%don’t%', "%don't%"]);
});

test('search finds words anywhere, in any case, newest first, and says who and when', async () => {
  const { alex, sam, send, search, found, roomId } = await group();
  await send(alex, 'Pint at The Lodge?');
  const second = await send(sam, 'Half PINT for me');
  await send(sam, 'Pinot instead');
  // A photo from before private groups went photo-free: still found.
  const photo = await send(sam, 'A pint of this');
  await sql(`UPDATE "ChatMessage" SET "kind" = 'IMAGE', "imageUrl" = 'pinstripe:abc' WHERE "id" = '${photo.id}'`);
  const reply = await search(alex, ' pint ');
  assert.equal(reply.type, 'search');
  assert.equal(reply.ref, 9);
  assert.equal(reply.roomId, roomId);
  assert.equal(reply.q, 'pint');
  assert.equal(reply.more, false);
  assert.deepEqual(reply.results.map((m) => m.body), ['A pint of this', 'Half PINT for me', 'Pint at The Lodge?']);
  assert.deepEqual(JSON.parse(JSON.stringify(reply.results[1])), {
    id: second.id,
    kind: 'TEXT',
    body: 'Half PINT for me',
    photo: false,
    createdAt: new Date(second.createdAt).toISOString(),
    sender: { id: 'sam', name: 'Sam', photoUrl: null }
  });
  assert.equal(reply.results[0].photo, true);
  assert.deepEqual(await found(alex, 'nothing like it'), []);
});

test('%, _ and \\ are only themselves, and quotes can’t break out', async () => {
  const { alex, send, found } = await group();
  for (const body of ['100% wool', '100 wool', 'snake_case', 'snakeXcase', 'back\\slash', "It's 'quoted'; DROP TABLE", 'It’s curly']) await send(alex, body);
  assert.deepEqual(await found(alex, '0%'), ['100% wool']);
  assert.deepEqual(await found(alex, '%%'), []);
  assert.deepEqual(await found(alex, '__'), []);
  assert.deepEqual(await found(alex, 'e_c'), ['snake_case']);
  assert.deepEqual(await found(alex, 'k\\s'), ['back\\slash']);
  assert.deepEqual(await found(alex, "'quoted'; DROP"), ["It's 'quoted'; DROP TABLE"]);
  assert.deepEqual(await found(alex, "it's"), ['It’s curly', "It's 'quoted'; DROP TABLE"]);
  assert.deepEqual(await found(alex, 'IT’S'), ['It’s curly', "It's 'quoted'; DROP TABLE"]);
});

test('search leaves out deleted messages, earlier versions of edited ones and “X created the group”', async () => {
  const { alex, say, send, found } = await group();
  const gone = await send(alex, 'secret plan');
  const edited = await send(alex, 'secret venue');
  await say(alex, { type: 'delete', messageId: gone.id });
  await say(alex, { type: 'edit', messageId: edited.id, body: 'The Lodge' });
  assert.deepEqual(await found(alex, 'secret'), []);
  assert.deepEqual(await found(alex, 'lodge'), ['The Lodge']);
  assert.deepEqual(await found(alex, 'created the group'), []);
});

test('search leaves out people you’ve blocked, live, and no counts or pages hint at them', async () => {
  const { alex, sam, olly, say, send, search, found } = await group();
  for (let i = 0; i < SEARCH_PAGE + 5; i += 1) await sql(`INSERT INTO "ChatMessage" ("id","roomId","userId","body","createdAt") SELECT 'b${i}', "id", 'sam', 'pint ${i}', now() AT TIME ZONE 'UTC' FROM "ChatRoom" WHERE "kind" = 'GROUP'`);
  await sql(`INSERT INTO "ChatMessage" ("id","roomId","userId","body","createdAt") SELECT 'mine', "id", 'alex', 'pint, mine', (now() AT TIME ZONE 'UTC') - interval '1 day' FROM "ChatRoom" WHERE "kind" = 'GROUP'`);
  assert.equal((await search(alex, 'pint')).more, true);
  await say(alex, { type: 'block', userId: 'sam' });
  const reply = await search(alex, 'pint');
  assert.deepEqual(reply.results.map((m) => m.id), ['mine']);
  assert.equal(reply.more, false);
  assert.equal((await search(sam, 'pint, mine')).results.length, 1, 'as in history, the person blocked still sees Alex’s');
  assert.equal((await search(olly, 'pint')).results.length, SEARCH_PAGE);
  await say(alex, { type: 'unblock', userId: 'sam' });
  await send(sam, 'pint again');
  assert.equal((await found(alex, 'pint'))[0], 'pint again');
});

test('search covers the whole chat, from before the member joined too', async () => {
  const { hub, alex, say, connect, search, roomId } = await group();
  const at = (table, id, when) => sql(`UPDATE "${table}" SET "createdAt" = '${when}' WHERE ${id}`);
  const put = (id, room, when) => sql(`INSERT INTO "ChatMessage" ("id","roomId","userId","body","createdAt") VALUES ('${id}','${room}','outsider','pint ${id}','${when}')`);
  const ids = async (c, room) => (await search(c, 'pint', { roomId: room })).results.map((m) => m.id);

  await at('ChatRoomMember', `"userId" = 'sam' AND "roomId" = '${roomId}'`, '2026-06-01');
  await put('g-before', roomId, '2026-05-31');
  await put('g-after', roomId, '2026-06-01');
  const sam = await connect('sam');
  assert.deepEqual(await ids(sam, roomId), ['g-after', 'g-before'], 'a group');

  await say(alex, { type: 'join', eventId: 'ev1' });
  const night = alex.last('joined').roomId;
  await at('User', `true`, '2026-04-01');
  await at('EventSignup', `"userId" = 'sam'`, '2026-07-01');
  await put('n-early', night, '2026-03-01');
  await put('n-before', night, '2026-06-30');
  await put('n-after', night, '2026-07-02');
  assert.deepEqual(await ids(sam, night), ['n-after', 'n-before', 'n-early'], 'a night');
  const admin = await connect('admin');
  assert.deepEqual(await ids(admin, night), ['n-after', 'n-before', 'n-early'], 'a site admin who isn’t going');

  await say(sam, { type: 'join', roomId: 'community' });
  await put('c-before', 'community', '2026-03-31');
  await put('c-after', 'community', '2026-04-02');
  assert.deepEqual(await ids(sam, 'community'), ['c-after', 'c-before'], 'the community chat');
  assert.ok(hub);
});

test('only in a chat you can read: the same answer as history gives', async () => {
  const { alex, sam, connect, say, send, search, roomId } = await group();
  await send(alex, 'pint');
  const admin = await connect('admin');
  for (const room of [roomId, 'nope', undefined, null, 7, {}]) {
    const reply = await search(admin, 'pint', { roomId: room });
    assert.equal(reply.code, 'forbidden', String(room));
  }
  await say(alex, { type: 'dm', userId: 'outsider' });
  const dm = alex.last('joined').roomId;
  await say(alex, { type: 'send', roomId: dm, clientId: 'dm1', body: 'pint, just us' });
  assert.equal((await search(sam, 'pint', { roomId: dm })).code, 'forbidden');
  assert.equal((await search(admin, 'pint', { roomId: dm })).code, 'forbidden');
  assert.equal((await search(alex, 'pint', { roomId: dm })).results.length, 1);
  await say(alex, { type: 'remove_member', roomId, userId: 'sam' });
  assert.equal((await search(sam, 'pint')).code, 'forbidden', 'removed from the group');
});

test('too short, too fast and someone else’s cursor are refused', async () => {
  const { alex, sam, say, send, search } = await group();
  assert.equal((await search(alex, 'a')).code, 'too_short');
  assert.equal((await search(alex, undefined)).code, 'too_short');
  await say(alex, { type: 'dm', userId: 'outsider' });
  await say(alex, { type: 'send', roomId: alex.last('joined').roomId, clientId: 'dm1', body: 'pint' });
  const elsewhere = alex.last('sent').message.id;
  assert.deepEqual((await search(sam, 'pint', { before: elsewhere })).code, 'not_found');
  assert.deepEqual((await search(sam, 'pint', { before: 'made-up' })).code, 'not_found', 'the same answer either way');
  let refused = 0;
  for (let i = 0; i < 31; i += 1) if ((await search(alex, 'pint')).code === 'rate_limited') refused += 1;
  assert.ok(refused >= 1);
  await send(alex, 'still able to send');
  assert.equal(alex.last('sent').message.body, 'still able to send');
});

test('a cursor the member couldn’t have been given is refused, as one that doesn’t exist; a deleted one still works', async () => {
  const { alex, sam, olly, say, send, search, roomId } = await group();
  const first = await send(olly, 'pint one');
  const hidden = await send(sam, 'pint two');
  const last = await send(olly, 'pint three');
  await sql(`INSERT INTO "ChatMessage" ("id","roomId","userId","body","createdAt") VALUES ('long-ago','${roomId}','outsider','pint zero','2020-01-01')`);
  const code = async (before) => (await search(alex, 'pint', { before })).code;
  assert.equal(await code(hidden.id), undefined);
  await say(alex, { type: 'block', userId: 'sam' });
  assert.equal(await code(hidden.id), 'not_found', 'from someone blocked');
  assert.equal(await code('long-ago'), undefined, 'from before they joined: fine');
  assert.deepEqual((await search(sam, 'pint', { before: hidden.id })).results.map((m) => m.id), [first.id, 'long-ago']);
  await say(olly, { type: 'delete', messageId: last.id });
  assert.deepEqual((await search(alex, 'pint', { before: last.id })).results.map((m) => m.id), [first.id, 'long-ago'], 'deleted since the page above');
});

test('history around has a limit of its own; scrolling and searching go on', async () => {
  const { alex, say, search, roomId } = await group();
  await lines(roomId, 60);
  const ask = async (extra) => {
    alex.inbox.length = 0;
    await say(alex, { type: 'history', roomId, ...extra });
    return alex.inbox[0];
  };
  for (let i = 0; i < 30; i += 1) assert.equal((await ask({ around: 'l0030' })).type, 'history');
  assert.equal((await ask({ around: 'l0030' })).code, 'rate_limited');
  const { createdAt } = (await ask({})).messages[0];
  for (let i = 0; i < 40; i += 1) assert.equal((await ask(i % 2 ? { before: createdAt } : { after: createdAt })).type, 'history');
  assert.equal((await search(alex, 'line 1')).type, 'search');
});

test('pages run on, newest first, with nothing missed or repeated, even sent in the same millisecond', async () => {
  const { alex, roomId, search } = await group();
  await lines(roomId, 40);
  await lines(roomId, 35, { step: '0 seconds', prefix: 'z' });
  const seen = [];
  let before;
  let pages = 0;
  for (let more = true; more; pages += 1) {
    const reply = await search(alex, 'line ', before ? { before } : {});
    assert.ok(reply.results.length <= SEARCH_PAGE);
    seen.push(...reply.results.map((m) => m.id));
    before = seen.at(-1);
    more = reply.more;
  }
  assert.equal(pages, 3);
  assert.equal(seen.length, 75);
  assert.equal(new Set(seen).size, 75);
  assert.equal(seen[0], 'l0040');
});

test('searching marks nothing read and tells nobody', async () => {
  const { alex, sam, olly, say, send, search, roomId } = await group();
  await say(sam, { type: 'leave', roomId });
  await send(alex, 'pint, unread');
  const unread = async () => {
    await say(sam, { type: 'rooms' });
    return sam.last('rooms').rooms.find((r) => r.id === roomId).unread;
  };
  const before = await unread();
  assert.ok(before > 0);
  olly.inbox.length = 0;
  const id = (await search(sam, 'pint')).results[0].id;
  await say(sam, { type: 'history', roomId, around: id });
  assert.equal(await unread(), before);
  assert.equal(olly.inbox.length, 0);
});

test('a connection’s searches run in turn; the server says it can search', async () => {
  const { hub, store, alex, say, roomId } = await group();
  assert.deepEqual(alex.inbox.find((m) => m.type === 'ready').features, ['search']);
  const real = store.searchMessages;
  let running = 0;
  let most = 0;
  store.searchMessages = async (...args) => {
    running += 1;
    most = Math.max(most, running);
    try {
      if (args[1] === 'broken') throw new Error('no');
      return await real.apply(store, args);
    } finally {
      running -= 1;
    }
  };
  hub.log = { error() {} };
  alex.inbox.length = 0;
  await Promise.all(['pi', 'broken', 'pin'].map((q, ref) => say(alex, { type: 'search', roomId, q, ref })));
  assert.equal(most, 1);
  assert.deepEqual(alex.inbox.map((m) => [m.ref, m.type]), [[0, 'search'], [1, 'error'], [2, 'search']]);
});

// History around a message, and on from there

test('history around a message, then both ways, covers the whole chat with no gap', async () => {
  const { alex, say, roomId } = await group();
  await sql(`DELETE FROM "ChatMessage" WHERE "roomId" = '${roomId}'`);
  await lines(roomId, 160);
  await lines(roomId, 70, { step: '0 seconds', prefix: 'z' }); // all at once, before the rest
  const all = (await sql(`SELECT string_agg("id", ',' ORDER BY "createdAt", "id" COLLATE "C") FROM "ChatMessage" WHERE "roomId" = '${roomId}'`)).split(',');
  const ask = async (extra) => {
    await say(alex, { type: 'history', roomId, ...extra });
    return JSON.parse(JSON.stringify(alex.last('history')));
  };
  const jump = await ask({ around: 'l0030' });
  assert.equal(jump.around, 'l0030');
  assert.equal(jump.messages.length, 51);
  assert.equal(jump.messages[25].id, 'l0030');
  assert.deepEqual([jump.hasOlder, jump.hasNewer], [true, true]);
  const list = jump.messages;
  for (let more = true; more; ) {
    const page = await ask({ before: list[0].createdAt, beforeId: list[0].id });
    list.unshift(...page.messages);
    more = page.hasOlder;
  }
  for (let more = true; more; ) {
    const page = await ask({ after: list.at(-1).createdAt, afterId: list.at(-1).id });
    list.push(...page.messages);
    more = page.hasNewer;
  }
  assert.deepEqual(list.map((m) => m.id), all);
  assert.deepEqual((await ask({ around: all[0] })).hasOlder, false);
  assert.deepEqual((await ask({ around: all.at(-1) })).hasNewer, false);
});

test('history around: only a message in this chat, from someone you haven’t blocked', async () => {
  const { alex, sam, connect, say, send, roomId } = await group();
  const mine = await send(sam, 'from Sam');
  const code = async (c, extra) => {
    c.inbox.length = 0;
    await say(c, { type: 'history', roomId, ...extra });
    return c.inbox[0].code;
  };
  await say(alex, { type: 'dm', userId: 'outsider' });
  await say(alex, { type: 'send', roomId: alex.last('joined').roomId, clientId: 'dm1', body: 'just us' });
  const elsewhere = alex.last('sent').message.id;
  assert.equal(await code(alex, { around: elsewhere }), 'not_found');
  assert.equal(await code(alex, { around: 'made-up' }), 'not_found');
  assert.equal(await code(await connect('admin'), { around: mine.id }), 'forbidden');
  assert.equal(await code(alex, { around: mine.id }), undefined);
  await say(alex, { type: 'block', userId: 'sam' });
  assert.equal(await code(alex, { around: mine.id }), 'not_found');
});

test('blocked people’s messages don’t shorten a page: older ones still load', async () => {
  const { alex, say, roomId } = await group();
  await lines(roomId, 60);
  await sql(`UPDATE "ChatMessage" SET "userId" = 'outsider' WHERE "id" LIKE 'l%' AND right("id", 1) IN ('1','2','3')`);
  await say(alex, { type: 'block', userId: 'outsider' });
  await say(alex, { type: 'join', roomId });
  const joined = alex.last('joined');
  assert.ok(joined.messages.every((m) => m.sender?.id !== 'outsider'));
  assert.equal(joined.hasOlder, false, '42 of theirs and the group line');
  assert.equal(joined.messages.length, 43);
  await say(alex, { type: 'history', roomId, before: new Date().toISOString() });
  assert.equal(alex.last('history').messages.length, 43, 'an old client’s request, the same');
  await lines(roomId, 40, { prefix: 'm' });
  await say(alex, { type: 'join', roomId });
  assert.equal(alex.last('joined').messages.length, 50);
  assert.equal(alex.last('joined').hasOlder, true);
});
