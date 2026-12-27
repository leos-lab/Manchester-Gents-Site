import { test } from 'node:test';
import assert from 'node:assert/strict';
import { signChatToken, verifyChatToken } from '../src/token.js';
import { SECRET, sql, fakeConn, setup } from './setup.js';

test('tokens: valid, tampered and expired', () => {
  const t = signChatToken({ sub: 'u', sv: '1' }, SECRET, 60);
  assert.equal(verifyChatToken(t, SECRET).sub, 'u');
  assert.equal(verifyChatToken(t + 'x', SECRET), null);
  assert.equal(verifyChatToken(t, 'other'), null);
  assert.equal(verifyChatToken(signChatToken({ sub: 'u' }, SECRET, -5), SECRET), null);
});

test('auth takes chat tokens only, not the app sign-in token', async () => {
  const { hub } = await setup();
  const c = fakeConn();
  hub.attach(c);
  await hub.handle(c, JSON.stringify({ type: 'auth', token: signChatToken({ sub: 'alex', sv: '7', kind: 'app' }, SECRET, 60) }));
  assert.equal(c.last('error').code, 'bad_token');
});

test('auth rejects an old session version', async () => {
  const { connect } = await setup();
  assert.equal((await connect('alex', '6')).last('error').code, 'bad_token');
});

test('event chat: RSVPed members only, offline members get a push, unread counts', async () => {
  const { connect, say, pushes } = await setup();
  const alex = await connect('alex');
  assert.equal(alex.last('ready').user.name, 'Alex');
  const outsider = await connect('outsider');

  await say(outsider, { type: 'join', eventId: 'ev1' });
  assert.equal(outsider.last('error').code, 'forbidden');

  await say(alex, { type: 'join', eventId: 'ev1' });
  const joined = alex.last('joined');
  assert.equal(joined.kind, 'EVENT');
  assert.equal(joined.title, 'Lodge Social: January');
  const roomId = joined.roomId;

  await say(alex, { type: 'send', roomId, clientId: 'c1', body: 'Evening all' });
  assert.equal(alex.last('sent').message.sender.name, 'Alex');
  await say(alex, { type: 'send', roomId, clientId: 'c1', body: 'Evening all' }); // retry
  assert.equal(pushes.length, 1, 'retry is not duplicated');
  assert.deepEqual(pushes[0].targets.map((t) => t.userId), ['sam']);
  assert.equal(pushes[0].msg.body, 'Alex: Evening all');

  const sam = await connect('sam');
  await say(sam, { type: 'join', roomId });
  assert.equal(sam.last('joined').messages.length, 1);
  await say(alex, { type: 'send', roomId, clientId: 'c2', body: 'See you there' });
  assert.equal(sam.last('message').message.body, 'See you there');
  assert.equal(pushes.length, 1, 'no push to someone already in the room');

  const eventRoom = () => sam.last('rooms').rooms.find((r) => r.id === roomId);
  await say(sam, { type: 'rooms' });
  assert.equal(eventRoom().unread, 2);
  await say(sam, { type: 'read', roomId });
  await say(sam, { type: 'rooms' });
  assert.equal(eventRoom().unread, 0);
});

test('DMs: anyone can message anyone, private from admins, block stops it', async () => {
  const { connect, say, pushes } = await setup();
  const alex = await connect('alex');
  const admin = await connect('admin');

  // Olly hasn't been to an event with Alex; DMs are open to all members.
  await say(alex, { type: 'dm', userId: 'outsider' });
  const dm = alex.last('joined');
  assert.equal(dm.kind, 'DIRECT');
  assert.equal(dm.otherUserId, 'outsider');
  await say(alex, { type: 'send', roomId: dm.roomId, clientId: 'd1', body: 'Fancy a pint before the social?' });
  assert.equal(pushes.at(-1).msg.title, 'Alex');
  assert.equal(pushes.at(-1).msg.body, 'Fancy a pint before the social?');
  assert.deepEqual(pushes.at(-1).targets.map((t) => t.userId), ['outsider']);

  // Same pair -> same room, from either side.
  const olly = await connect('outsider');
  await say(olly, { type: 'dm', userId: 'alex' });
  assert.equal(olly.last('joined').roomId, dm.roomId);
  await say(olly, { type: 'rooms' });
  const listed = olly.last('rooms').rooms.find((r) => r.kind === 'DIRECT');
  assert.equal(listed.title, 'Alex');
  assert.equal(listed.unread, 1);

  // Admins can't read other people's DMs.
  await say(admin, { type: 'join', roomId: dm.roomId });
  assert.equal(admin.last('error').code, 'forbidden');

  // Can't DM yourself.
  await say(alex, { type: 'dm', userId: 'alex' });
  assert.equal(alex.last('error').code, 'not_found');

  // Olly blocks Alex: neither can post in the DM any more.
  await say(olly, { type: 'block', userId: 'alex' });
  await say(alex, { type: 'send', roomId: dm.roomId, clientId: 'd2', body: 'hello?' });
  assert.equal(alex.last('error').code, 'forbidden');
  await say(olly, { type: 'send', roomId: dm.roomId, clientId: 'd3', body: 'hi' });
  assert.equal(olly.last('error').code, 'forbidden');
});

test('moderation: report, block hides messages, admin delete, RSVP cancel removes access', async () => {
  const { hub, connect, say, store } = await setup();
  const alex = await connect('alex');
  const sam = await connect('sam');
  for (const c of [alex, sam]) await say(c, { type: 'join', eventId: 'ev1' });
  const roomId = alex.last('joined').roomId;

  await say(alex, { type: 'send', roomId, clientId: 'x1', body: 'rude' });
  const msgId = alex.last('sent').message.id;
  await say(sam, { type: 'report', messageId: msgId, reason: 'rude' });
  assert.equal(await sql(`SELECT count(*) FROM "ChatReport"`), '1');

  await say(sam, { type: 'block', userId: 'alex' });
  const before = sam.inbox.length;
  await say(alex, { type: 'send', roomId, clientId: 'x2', body: 'hello?' });
  assert.equal(sam.inbox.length, before, 'blocked sender is hidden in group chats');

  const admin = await connect('admin');
  await say(admin, { type: 'delete', messageId: msgId });
  assert.equal(alex.last('deleted').messageId, msgId);
  assert.equal((await store.history(roomId)).find((m) => m.id === msgId).body, null);

  await sql(`DELETE FROM "EventSignup" WHERE "id" = 's1'`);
  await hub.onMembershipChange({ eventId: 'ev1', userId: 'alex', op: 'DELETE' });
  assert.equal(alex.last('removed').roomId, roomId);
  await say(alex, { type: 'send', roomId, clientId: 'x3', body: 'still here?' });
  assert.equal(alex.last('error').code, 'forbidden');
});

test('announcements: admin only, event chats only, reach muted members', async () => {
  const { connect, say, pushes } = await setup();
  const sam = await connect('sam');
  await say(sam, { type: 'join', eventId: 'ev1' });
  const roomId = sam.last('joined').roomId;
  await say(sam, { type: 'mute', roomId, muted: true });
  await say(sam, { type: 'leave', roomId });

  const alex = await connect('alex');
  await say(alex, { type: 'announce', roomId, body: 'nope' });
  assert.equal(alex.last('error').code, 'forbidden');
  await say(alex, { type: 'send', roomId, clientId: 'n1', body: 'normal message' });
  assert.equal(pushes.length, 0, 'muted member gets no push for normal messages');

  const admin = await connect('admin');
  await say(admin, { type: 'announce', roomId, clientId: 'a1', body: 'Doors at 7pm' });
  assert.equal(admin.last('sent').message.kind, 'ANNOUNCEMENT');
  assert.deepEqual(pushes.at(-1).targets.map((t) => t.userId).sort(), ['sam']);
  assert.equal(pushes.at(-1).msg.title, '📣 Lodge Social: January');
});

test('website moderation: deleted message broadcast live, ban applies to open connections', async () => {
  const { hub, connect, say } = await setup();
  const alex = await connect('alex');
  const sam = await connect('sam');
  for (const c of [alex, sam]) await say(c, { type: 'join', eventId: 'ev1' });
  const roomId = alex.last('joined').roomId;
  await say(alex, { type: 'send', roomId, clientId: 'm1', body: 'not nice' });
  const messageId = alex.last('sent').message.id;

  hub.onMessageDeleted({ roomId, messageId });
  assert.equal(sam.last('deleted').messageId, messageId);

  await sql(`UPDATE "User" SET "chatBannedAt" = now() WHERE "id" = 'alex'`);
  await hub.onUserChanged({ userId: 'alex' });
  await say(alex, { type: 'send', roomId, clientId: 'm2', body: 'hello?' });
  assert.equal(alex.last('error').code, 'forbidden');

  await sql(`UPDATE "User" SET "chatBannedAt" = NULL WHERE "id" = 'alex'`);
  await hub.onUserChanged({ userId: 'alex' });
  await say(alex, { type: 'send', roomId, clientId: 'm3', body: 'sorry all' });
  assert.equal(alex.last('sent').message.body, 'sorry all');
});

test('reports alert admins without quoting the message, or the note', async () => {
  const { connect, say, pushes } = await setup();
  await sql(`INSERT INTO "PushToken" ("id","userId","token","platform","updatedAt") VALUES ('p3','admin','ExponentPushToken[leo]','ios',now())`);
  const alex = await connect('alex');
  const sam = await connect('sam');
  for (const c of [alex, sam]) await say(c, { type: 'join', eventId: 'ev1' });
  const roomId = alex.last('joined').roomId;
  await say(alex, { type: 'send', roomId, clientId: 'r1', body: 'something private' });
  await say(sam, { type: 'report', messageId: alex.last('sent').message.id, reason: 'Harassment or bullying: rude about my hat' });
  await new Promise((r) => setImmediate(r));
  const alert = pushes.at(-1);
  assert.deepEqual(alert.targets.map((t) => t.userId), ['admin']);
  assert.equal(alert.msg.title, 'New report', 'as the website’s own say');
  assert.equal(alert.msg.urgent, true, 'a priority notification');
  assert.equal(alert.msg.body, 'Someone reported a chat message: Harassment or bullying. They added a note.');
  assert.doesNotMatch(JSON.stringify(alert.msg), /something private|my hat/);
  assert.equal(alert.msg.data.path, '/admin/reports');
  assert.equal(alert.msg.data.webPath, '/admin/chat-reports', 'the website’s page for it, for browsers');
  assert.equal(await sql(`SELECT "title" || ' / ' || "body" FROM "Notification" WHERE "userId" = 'admin' AND "path" = '/admin/reports'`), `${alert.msg.title} / ${alert.msg.body}`, 'and so does the saved copy');
  assert.match(await sql(`SELECT "reason" FROM "ChatReport"`), /my hat/, 'it’s kept for the reports page');
});

test('a reported photo, and a reason that isn’t on the list', async () => {
  const { say, sam, messageId, pushes } = await photoInNightChat();
  await sql(`INSERT INTO "PushToken" ("id","userId","token","platform","updatedAt") VALUES ('p3','admin','ExponentPushToken[leo]','ios',now())`);
  const alerted = async (reason) => {
    await say(sam, { type: 'report', messageId, reason });
    await new Promise((r) => setImmediate(r));
    return pushes.at(-1).msg.body;
  };
  assert.equal(await alerted('Someone’s privacy: that’s me'), 'Someone reported a photo in a chat: Someone’s privacy. They added a note.');
  for (const reason of ['Reported from app', 'that’s me by the door', undefined]) assert.equal(await alerted(reason), 'Someone reported a photo in a chat.');
});

test('the club is emailed about a report by the website, told only which one', async () => {
  const { connect, say, hub } = await setup();
  const asked = [];
  hub.emailReport = async (which) => asked.push(which);
  const alex = await connect('alex');
  const sam = await connect('sam');
  for (const c of [alex, sam]) await say(c, { type: 'join', eventId: 'ev1' });
  await say(alex, { type: 'send', roomId: alex.last('joined').roomId, clientId: 'e1', body: 'something private' });
  const messageId = alex.last('sent').message.id;
  await say(sam, { type: 'report', messageId, reason: 'rude' });
  assert.deepEqual(asked, [{ messageId, reporterId: 'sam' }]);
  await sql(`UPDATE "User" SET "isTest" = true WHERE "id" = 'sam'`);
  await say(sam, { type: 'report', messageId, reason: 'again' });
  assert.equal(asked.length, 1, 'not for the test accounts');
});

test('reports from test accounts are kept but alert nobody', async () => {
  const { connect, say, pushes } = await setup();
  await sql(`UPDATE "User" SET "isTest" = true WHERE "id" = 'sam'`);
  const alex = await connect('alex');
  const sam = await connect('sam');
  for (const c of [alex, sam]) await say(c, { type: 'join', eventId: 'ev1' });
  const roomId = alex.last('joined').roomId;
  await say(alex, { type: 'send', roomId, clientId: 't1', body: 'hello' });
  const before = pushes.length;
  await say(sam, { type: 'report', messageId: alex.last('sent').message.id, reason: 'test' });
  await new Promise((r) => setImmediate(r));
  assert.equal(sam.last('ok')?.type, 'ok');
  assert.equal(pushes.length, before);
  assert.equal(await sql(`SELECT count(*) FROM "ChatReport"`), '1');
  assert.equal(await sql(`SELECT count(*) FROM "Notification" WHERE "path" = '/admin/reports'`), '0');
});

test('chat list: a deleted message leaves no time behind', async () => {
  const { connect, say } = await setup();
  const alex = await connect('alex');
  const sam = await connect('sam');
  for (const c of [alex, sam]) await say(c, { type: 'join', eventId: 'ev1' });
  const roomId = alex.last('joined').roomId;
  await sql(`INSERT INTO "ChatMessage" ("id","roomId","userId","body","createdAt") VALUES ('old','${roomId}','alex','first','2026-01-01 10:00')`);
  await say(alex, { type: 'send', roomId, clientId: 'd1', body: 'oops' });
  const sent = alex.last('sent').message;
  await say(alex, { type: 'delete', messageId: sent.id });
  await say(sam, { type: 'rooms' });
  const room = sam.last('rooms').rooms.find((r) => r.id === roomId);
  assert.equal(room.lastBody, 'first');
  assert.equal(new Date(room.lastMessageAt).toISOString(), new Date('2026-01-01T10:00:00Z').toISOString());
});

test('community chat: every member, listed first, no push except announcements', async () => {
  const { connect, say, pushes, hub } = await setup();
  const outsider = await connect('outsider');
  await say(outsider, { type: 'rooms' });
  assert.equal(outsider.last('rooms').rooms[0].kind, 'COMMUNITY');
  await say(outsider, { type: 'join', roomId: 'community' });
  assert.equal(outsider.last('joined').title, 'Community');
  const alex = await connect('alex');
  await say(alex, { type: 'join', roomId: 'community' });
  await say(alex, { type: 'send', roomId: 'community', clientId: 'c1', body: 'Anyone for a pint?' });
  assert.equal(outsider.last('message').message.body, 'Anyone for a pint?');
  assert.equal(pushes.length, 0, 'ordinary community messages do not push');

  // An announcement posted by the website arrives live.
  await sql(`INSERT INTO "ChatMessage" ("id","roomId","userId","kind","body") VALUES ('ann1','community','admin','ANNOUNCEMENT','Doors at 7')`);
  await hub.onMessageCreated({ roomId: 'community', messageId: 'ann1' });
  assert.equal(outsider.last('message').message.kind, 'ANNOUNCEMENT');
});

test('locations in DMs; photos only in night and community chats', async () => {
  const { connect, say } = await setup();
  const alex = await connect('alex');
  await say(alex, { type: 'dm', userId: 'sam' });
  const roomId = alex.last('joined').roomId;
  await say(alex, { type: 'send', roomId, clientId: 'l1', location: { latitude: 53.4794, longitude: -2.2453, name: 'The Lodge' } });
  const sent = alex.last('sent').message;
  assert.equal(sent.kind, 'LOCATION');
  assert.deepEqual(sent.location, { latitude: 53.4794, longitude: -2.2453, name: 'The Lodge' });
  await say(alex, { type: 'send', roomId, clientId: 'l2', location: { latitude: 999, longitude: 0 } });
  assert.equal(alex.last('error').code, 'empty');
  await say(alex, { type: 'send', roomId, clientId: 'p1', imageUrl: 'pinstripe:abc123' });
  assert.equal(alex.last('error').code, 'photos_off');
  assert.equal(await sql(`SELECT count(*) FROM "ChatMessage" WHERE "imageUrl" IS NOT NULL`), '0', 'nothing is kept');
  await say(alex, { type: 'join', roomId: 'community' });
  await say(alex, { type: 'send', roomId: 'community', clientId: 'p1', imageUrl: 'pinstripe:abc123' });
  assert.equal(alex.last('sent').message.kind, 'IMAGE');
  await say(alex, { type: 'send', roomId, clientId: 'p2', imageUrl: 'javascript:alert(1)' });
  assert.equal(alex.last('error').code, 'empty');
  // Only uploaded photos: no images (or tracking pixels) from other sites.
  await say(alex, { type: 'send', roomId, clientId: 'p3', imageUrl: 'https://tracker.example/pixel.gif' });
  assert.equal(alex.last('error').code, 'empty');
});

test('event chats are listed before anyone posts and close 48h after the event', async () => {
  const { connect, say } = await setup();
  const sam = await connect('sam');
  await say(sam, { type: 'rooms' });
  assert.ok(sam.last('rooms').rooms.some((r) => r.kind === 'EVENT' && r.eventId === 'ev1' && !r.closed));

  await sql(`INSERT INTO "Event" ("id","slug","title","startTime","endTime","updatedAt") VALUES ('old','old','Old social', now() - interval '4 days', now() - interval '3 days', now());
             INSERT INTO "EventSignup" ("id","userId","eventId") VALUES ('s9','sam','old')`);
  await say(sam, { type: 'join', eventId: 'old' });
  const joined = sam.last('joined');
  assert.equal(joined.closed, true);
  assert.equal(joined.canPost, false);
  await say(sam, { type: 'send', roomId: joined.roomId, clientId: 'x', body: 'still here?' });
  assert.equal(sam.last('error').code, 'forbidden');
});

test('a password reset signs out only that member', async () => {
  const { connect, hub } = await setup();
  await sql(`UPDATE "User" SET "sessionVersion" = 1 WHERE "id" = 'alex'`);
  assert.equal((await connect('alex')).last('error').code, 'bad_token', 'old token rejected');
  assert.ok((await connect('sam')).last('ready'), 'other members unaffected');
  const c = fakeConn();
  hub.attach(c);
  await hub.handle(c, JSON.stringify({ type: 'auth', token: signChatToken({ sub: 'alex', sv: '7', uv: 1, kind: 'chat' }, SECRET, 60) }));
  assert.ok(c.last('ready'), 'new token after the reset works');
});

test('group chats: create with members and an event, private, add and leave', async () => {
  const { connect, say } = await setup();
  const alex = await connect('alex');
  const sam = await connect('sam');
  const admin = await connect('admin');

  await say(alex, { type: 'create_group', title: 'Pre-drinks', userIds: ['sam'], eventId: 'ev1' });
  const joined = alex.last('joined');
  assert.equal(joined.kind, 'GROUP');
  assert.equal(joined.title, 'Pre-drinks');
  assert.equal(joined.regarding.title, 'Lodge Social: January');
  assert.equal(joined.messages.at(-1).kind, 'SYSTEM');
  const roomId = joined.roomId;

  await say(sam, { type: 'rooms' });
  assert.ok(sam.last('rooms').rooms.some((r) => r.id === roomId && r.kind === 'GROUP' && r.regarding?.id === 'ev1'));
  await say(admin, { type: 'join', roomId });
  assert.equal(admin.last('error').code, 'forbidden', 'groups are private, admins included');
  await say(sam, { type: 'send', roomId, clientId: 'gp1', body: 'Look', imageUrl: 'pinstripe:abc123' });
  assert.equal(sam.last('error').code, 'photos_off', 'no photos in private groups');

  await say(sam, { type: 'join', roomId });
  await say(alex, { type: 'add_members', roomId, userIds: ['outsider'] });
  assert.deepEqual(alex.last('members_added').added, ['outsider']);
  assert.match(sam.last('message').message.body, /added Olly/);

  await say(sam, { type: 'leave_group', roomId });
  await say(sam, { type: 'send', roomId, clientId: 'g1', body: 'still here?' });
  assert.equal(sam.last('error').code, 'forbidden');
  await say(alex, { type: 'group_members', roomId });
  assert.deepEqual(alex.last('group_members').members.map((m) => m.id).sort(), ['alex', 'outsider']);
});

test('group admins: creator is admin, can promote, remove and rename; others cannot', async () => {
  const { connect, say } = await setup();
  const alex = await connect('alex');
  const sam = await connect('sam');
  await say(alex, { type: 'create_group', title: 'Tailors', userIds: ['sam', 'outsider'] });
  const joined = alex.last('joined');
  assert.equal(joined.canManage, true);
  const roomId = joined.roomId;

  await say(sam, { type: 'join', roomId });
  assert.equal(sam.last('joined').canManage, false);
  await say(sam, { type: 'remove_member', roomId, userId: 'outsider' });
  assert.equal(sam.last('error').code, 'forbidden');

  await say(alex, { type: 'set_admin', roomId, userId: 'sam', isAdmin: true });
  await say(alex, { type: 'group_members', roomId });
  assert.deepEqual(alex.last('group_members').members.filter((m) => m.isAdmin).map((m) => m.id).sort(), ['alex', 'sam']);
  await say(sam, { type: 'rename_group', roomId, title: 'Bespoke' });
  assert.equal(alex.last('room_updated').title, 'Bespoke');
  await say(sam, { type: 'remove_member', roomId, userId: 'outsider' });
  await say(alex, { type: 'set_admin', roomId, userId: 'sam', isAdmin: false });
  await say(alex, { type: 'set_admin', roomId, userId: 'alex', isAdmin: false });
  assert.equal(alex.last('error').code, 'bad_request', 'the last admin stays');

  // Community chat: site admins manage it.
  const admin = await connect('admin');
  await say(admin, { type: 'join', roomId: 'community' });
  assert.equal(admin.last('joined').canManage, true);
  await say(alex, { type: 'join', roomId: 'community' });
  assert.equal(alex.last('joined').canManage, false);
});

test('member lists for event and community chats', async () => {
  const { connect, say } = await setup();
  const alex = await connect('alex');
  await say(alex, { type: 'join', eventId: 'ev1' });
  const roomId = alex.last('joined').roomId;
  await say(alex, { type: 'group_members', roomId });
  assert.deepEqual(alex.last('group_members').members.map((m) => m.id).sort(), ['alex', 'sam']);
  await say(alex, { type: 'group_members', roomId: 'community' });
  const everyone = alex.last('group_members').members;
  assert.equal(everyone[0].id, 'admin', 'site admins listed first');
  assert.equal(everyone[0].isAdmin, true);
  assert.equal(everyone.length, 4);
  await say(alex, { type: 'dm', userId: 'sam' });
  await say(alex, { type: 'group_members', roomId: alex.last('joined').roomId });
  assert.equal(alex.last('error').code, 'forbidden');
});

test('unread counts: no system lines, nothing from blocked members, nothing from before you joined', async () => {
  const { connect, say } = await setup();
  const alex = await connect('alex');
  const sam = await connect('sam');
  await say(alex, { type: 'join', eventId: 'ev1' });
  const roomId = alex.last('joined').roomId;
  await say(alex, { type: 'send', roomId, clientId: 'u1', body: 'Before Olly signed up' });
  await sql(`INSERT INTO "EventSignup" ("id","userId","eventId","createdAt") VALUES ('s3','outsider','ev1', now() + interval '1 second')`);
  await sql(`UPDATE "ChatMessage" SET "createdAt" = now() - interval '1 minute'`);
  const olly = await connect('outsider');
  await say(olly, { type: 'rooms' });
  assert.equal(olly.last('rooms').rooms.find((r) => r.id === roomId).unread, 0, 'a new member does not inherit the backlog');

  await say(sam, { type: 'block', userId: 'alex' });
  await say(alex, { type: 'send', roomId, clientId: 'u2', body: 'Sam has blocked me' });
  await sql(`INSERT INTO "ChatMessage" ("id","roomId","userId","kind","body") VALUES ('sys1','${roomId}','outsider','SYSTEM','Olly joined')`);
  await say(olly, { type: 'join', roomId });
  await say(olly, { type: 'send', roomId, clientId: 'u3', body: 'Evening, all' });
  await say(sam, { type: 'rooms' });
  assert.equal(sam.last('rooms').rooms.find((r) => r.id === roomId).unread, 1, 'only Olly’s message counts for Sam');
});

test('leaving a group closes it on your other phones; typing skips people who blocked you', async () => {
  const { connect, say } = await setup();
  const alex = await connect('alex');
  const sam = await connect('sam');
  const samsOtherPhone = await connect('sam');
  await say(alex, { type: 'create_group', title: 'Pre-drinks', userIds: ['sam'] });
  const roomId = alex.last('joined').roomId;
  for (const c of [sam, samsOtherPhone]) await say(c, { type: 'join', roomId });

  await say(sam, { type: 'block', userId: 'alex' });
  const before = sam.inbox.filter((m) => m.type === 'typing').length;
  await say(alex, { type: 'typing', roomId });
  assert.equal(sam.inbox.filter((m) => m.type === 'typing').length, before, 'no typing from a blocked member');

  await say(sam, { type: 'leave_group', roomId });
  assert.deepEqual(samsOtherPhone.last('removed'), { type: 'removed', roomId, reason: 'left' });
});

test('typing skips people the typer has blocked too', async () => {
  const { connect, say } = await setup();
  const alex = await connect('alex');
  const sam = await connect('sam');
  await say(alex, { type: 'create_group', title: 'Pre-drinks', userIds: ['sam'] });
  const roomId = alex.last('joined').roomId;
  await say(sam, { type: 'join', roomId });

  await say(alex, { type: 'block', userId: 'sam' });
  const before = sam.inbox.filter((m) => m.type === 'typing').length;
  await say(alex, { type: 'typing', roomId });
  assert.equal(sam.inbox.filter((m) => m.type === 'typing').length, before, 'no typing to someone the typer blocked');
});

test('read-only requests have their own budget: a burst of message_info does not stop the next send', async () => {
  const { connect, say } = await setup();
  const alex = await connect('alex');
  const sam = await connect('sam');
  await say(alex, { type: 'dm', userId: 'sam' });
  const roomId = alex.last('joined').roomId;
  await say(sam, { type: 'join', roomId });
  await say(alex, { type: 'send', roomId, clientId: 'b0', body: 'First' });
  const messageId = alex.last('sent').message.id;

  for (let i = 0; i < 20; i++) await say(alex, { type: i % 2 ? 'reactions' : 'message_info', messageId, ref: `i${i}` });
  assert.equal(alex.inbox.filter((m) => m.type === 'error' && m.code === 'rate_limited').length, 0, '20 looks fit the read-only budget');
  await say(alex, { type: 'send', roomId, clientId: 'b1', body: 'Second' });
  assert.equal(alex.last('sent')?.message.body, 'Second', 'the send budget is untouched');

  // The read-only budget still has a limit of its own.
  for (let i = 0; i < 15; i++) await say(alex, { type: 'message_info', messageId });
  assert.equal(alex.last('error')?.code, 'rate_limited');
});

// --- Reported photos (HeldPhoto) ---

const LOCK = 'Someone may be under 18';
async function photoInNightChat() {
  const all = await setup();
  const { connect, say } = all;
  const [alex, sam] = [await connect('alex'), await connect('sam')];
  for (const c of [alex, sam]) await say(c, { type: 'join', eventId: 'ev1' });
  const roomId = alex.last('joined').roomId;
  await say(alex, { type: 'send', roomId, clientId: 'ph1', imageUrl: 'pinstripe:ph1', body: 'look' });
  const messageId = alex.last('sent').message.id;
  return { ...all, alex, sam, roomId, messageId };
}
const held = async (columns) => (await sql(`SELECT ${columns} FROM "HeldPhoto"`)).trim();

test('a reported photo goes for everyone at once, and can’t be sent again', async () => {
  const { say, store, alex, sam, roomId, messageId } = await photoInNightChat();
  await say(sam, { type: 'report', messageId, reason: 'Spam or scam' });
  assert.equal(sam.last('ok')?.type, 'ok');
  for (const c of [alex, sam]) assert.equal(c.last('deleted').messageId, messageId);
  const now = (await store.history(roomId)).find((m) => m.id === messageId);
  assert.equal(now.deleted, true);
  assert.equal(now.imageUrl, null);
  assert.equal(await held(`"senderId" || '/' || "reporterId" || '/' || ("lockedAt" IS NULL) || '/' || ("senderEmail" IS NULL)`), 'alex/sam/true/true');
  assert.equal(await sql(`SELECT count(*) FROM "User" WHERE "chatBannedAt" IS NOT NULL`), '0', 'an ordinary report bans nobody');
  await say(alex, { type: 'send', roomId, clientId: 'ph2', imageUrl: 'pinstripe:ph1' });
  assert.equal(alex.last('error').code, 'photo_held');
});

test('nor can the copy that’s kept of a reported picture', async () => {
  const { say, alex, roomId } = await photoInNightChat();
  const send = async (clientId) => {
    await say(alex, { type: 'send', roomId, clientId, imageUrl: 'pinstripe:copy1' });
    return alex.last('error')?.code;
  };
  await sql(`INSERT INTO "HeldPhoto" ("id","kind","imageUrl","keptRef","place","senderName","reporterName") VALUES ('h2','GALLERY','gallery:g1','pinstripe:copy1','The photos','x','y')`);
  assert.equal(await send('ph3'), 'photo_held');
  await sql(`UPDATE "HeldPhoto" SET "releasedAt" = now() WHERE "id" = 'h2'`);
  await send('ph4');
  assert.equal(alex.last('sent').message.imageUrl, 'pinstripe:copy1');
});

test('under 18: the photo is locked, its sender can’t post, and admins are told not to look', async () => {
  const { say, pushes, alex, sam, roomId, messageId } = await photoInNightChat();
  await sql(`INSERT INTO "PushToken" ("id","userId","token","platform","updatedAt") VALUES ('p9','admin','ExponentPushToken[leo]','ios',now())`);
  await say(sam, { type: 'report', messageId, reason: `${LOCK}: looks about 15` });
  await new Promise((r) => setImmediate(r));
  assert.equal(alex.last('deleted').messageId, messageId);
  assert.equal(await held(`("lockedAt" IS NOT NULL) || '/' || "senderName" || '/' || ("senderEmail" IS NOT NULL) || '/' || "caption"`), `true/${await held('"senderName"')}/true/look`);
  await say(alex, { type: 'send', roomId, clientId: 'after', body: 'hello' });
  assert.equal(await sql(`SELECT count(*) FROM "ChatMessage" WHERE "clientId" = 'after'`), '0', 'they can’t post any more');
  assert.equal(pushes.at(-1).msg.title, 'Urgent: a photo has been locked');
  assert.doesNotMatch(pushes.at(-1).msg.body, /looks about 15/);
});

test('a photo an admin put back stays through another report, but not one that locks it', async () => {
  const { say, store, sam, roomId, messageId } = await photoInNightChat();
  await say(sam, { type: 'report', messageId, reason: 'Spam or scam' });
  await sql(`UPDATE "HeldPhoto" SET "releasedAt" = now()`);
  await sql(`UPDATE "ChatMessage" SET "deletedAt" = NULL WHERE "id" = '${messageId}'`);
  const shown = async () => !(await store.history(roomId)).find((m) => m.id === messageId).deleted;
  await say(sam, { type: 'report', messageId, reason: 'Hate or abuse' });
  assert.equal(await shown(), true);
  await say(sam, { type: 'report', messageId, reason: LOCK });
  assert.equal(await shown(), false);
  assert.equal(await held(`("lockedAt" IS NOT NULL) || '/' || ("releasedAt" IS NULL) || '/' || "reason"`), `true/true/${LOCK}`);
  // An ordinary report later doesn't undo it.
  await say(sam, { type: 'report', messageId, reason: 'Something else' });
  assert.equal(await held(`("lockedAt" IS NOT NULL) || '/' || "reason"`), `true/${LOCK}`);
});

// It was locked by mistake, and an admin put it back (lib/undoLock.js).
const undone = async (messageId) => {
  await sql(`UPDATE "HeldPhoto" SET "lockedAt" = NULL, "stoppedAt" = NULL, "releasedAt" = now(), "unchecked" = true, "heldAt" = '2026-12-01'`);
  await sql(`UPDATE "ChatMessage" SET "deletedAt" = NULL WHERE "id" = '${messageId}'`);
  await sql(`UPDATE "User" SET "chatBannedAt" = NULL WHERE "id" = 'alex'`);
};

test('a photo put back after a mistake is hidden again by any report, as nobody has looked at it', async () => {
  const { say, store, alex, sam, roomId, messageId } = await photoInNightChat();
  const shown = async () => !(await store.history(roomId)).find((m) => m.id === messageId).deleted;
  await say(sam, { type: 'report', messageId, reason: LOCK });
  await undone(messageId);
  assert.equal(await shown(), true);
  alex.inbox.length = 0;
  await say(sam, { type: 'report', messageId, reason: 'Hate or abuse: the badge' });
  assert.equal(await shown(), false);
  assert.equal(alex.last('deleted')?.messageId, messageId, 'at once, for everyone who has the chat open');
  assert.equal(await held(`("lockedAt" IS NULL) || '/' || ("releasedAt" IS NULL) || '/' || "unchecked" || '/' || ("heldAt" > '2026-12-02') || '/' || "reason"`), 'true/true/true/true/Hate or abuse: the badge');
  assert.equal(await store.isPhotoHeld('pinstripe:ph1'), true, 'it can’t be sent again');
  assert.equal(await sql(`SELECT count(*) FROM "User" WHERE "chatBannedAt" IS NOT NULL`), '0', 'it isn’t a lock: nobody is stopped from posting');
  assert.equal(await reportNow().then((now) => now.split('/')[0]), 'OPEN');

  // Once an admin has decided about it and put it back, it's like any other.
  await sql(`UPDATE "HeldPhoto" SET "releasedAt" = now(), "unchecked" = false`);
  await sql(`UPDATE "ChatMessage" SET "deletedAt" = NULL WHERE "id" = '${messageId}'`);
  await say(sam, { type: 'report', messageId, reason: SEXUAL });
  assert.equal(await shown(), true);
});

test('one that came back at the very moment it was reported for something else goes again too', async () => {
  const { store, say, sam, roomId, messageId } = await photoInNightChat();
  await say(sam, { type: 'report', messageId, reason: LOCK });
  await undone(messageId);
  assert.deepEqual(await store.hideAgain(messageId), { hidden: [], banned: null }, 'not while it’s back');
  await sql(`UPDATE "HeldPhoto" SET "releasedAt" = NULL`);
  assert.deepEqual(await store.hideAgain(messageId), { hidden: [{ id: messageId, roomId }], banned: null });

  // It's one statement that hides it, and this looks once more after that.
  await undone(messageId);
  const again = [];
  const hideAgain = async (id) => again.push(id) && { hidden: [], banned: null };
  assert.deepEqual(await store.holdPhoto.call({ hideAgain }, messageId, 'sam', 'Spam or scam'), { hidden: [{ id: messageId, roomId }], held: true, banned: null });
  assert.deepEqual(again, [messageId]);
});

// What the website goes by to put a photo back that was locked by mistake
// (lib/undoLock.js).
const stopped = () => held(`COALESCE("stoppedAt" = (SELECT "chatBannedAt" FROM "User" WHERE "id" = 'alex'), false)`);

test('a lock says whether it’s what stopped its sender from posting', async () => {
  const { say, sam, messageId } = await photoInNightChat();
  await say(sam, { type: 'report', messageId, reason: 'Spam or scam' });
  assert.equal(await held(`"stoppedAt" IS NULL`), 'true', 'only a lock stops anyone');
  await say(sam, { type: 'report', messageId, reason: LOCK });
  assert.equal(await stopped(), 'true');
  // An admin lets them post, and then someone says it again.
  await sql(`UPDATE "User" SET "chatBannedAt" = NULL WHERE "id" = 'alex'`);
  await say(sam, { type: 'report', messageId, reason: LOCK });
  assert.equal(await stopped(), 'true', 'it stopped them this time too');
});

test('an admin has let them post: only someone saying under 18 stops them again', async () => {
  const { say, sam, messageId } = await photoInNightChat();
  await say(sam, { type: 'report', messageId, reason: LOCK });
  await sql(`UPDATE "User" SET "chatBannedAt" = NULL WHERE "id" = 'alex'`);
  await say(sam, { type: 'report', messageId, reason: 'Spam or scam' });
  assert.equal((await sql(`SELECT "chatBannedAt" IS NULL FROM "User" WHERE "id" = 'alex'`)).trim(), 'true');
  assert.equal(await held(`"lockedAt" IS NOT NULL`), 'true', 'and it’s still locked');
});

test('someone an admin had stopped before wasn’t stopped by the lock', async () => {
  const { say, sam, messageId } = await photoInNightChat();
  await sql(`UPDATE "User" SET "chatBannedAt" = '2026-12-01' WHERE "id" = 'alex'`);
  await say(sam, { type: 'report', messageId, reason: LOCK });
  assert.equal(await stopped(), 'false');
  assert.equal(await held(`"stoppedAt" IS NOT NULL`), 'true', 'and that’s known, not a lock from before this was noted');
  // Nor does one that’s said again change that.
  const before = await held(`"stoppedAt"::text`);
  await say(sam, { type: 'report', messageId, reason: LOCK });
  assert.equal(await held(`"stoppedAt"::text`), before);
});

test('a locked photo is down to the member who said under 18, not whoever reported it first', async () => {
  const { connect, say, alex, sam, roomId, messageId } = await photoInNightChat();
  const admin = await connect('admin');
  await say(admin, { type: 'join', roomId });
  await say(admin, { type: 'report', messageId, reason: 'Spam or scam' });
  assert.equal(await held(`"reporterId"`), 'admin');
  await say(sam, { type: 'report', messageId, reason: LOCK });
  assert.equal(await held(`"reporterId" || '/' || ("reporterName" = (SELECT TRIM(CONCAT_WS(' ', "firstName", "lastName")) FROM "User" WHERE "id" = 'sam')) || '/' || "reason"`), `sam/true/${LOCK}`);
  assert.ok(alex);
});

test('a photo that’s locked already: saying so again is noted, for someone who’s just putting it back', async () => {
  const { say, sam, messageId } = await photoInNightChat();
  await say(sam, { type: 'report', messageId, reason: LOCK });
  await sql(`UPDATE "HeldPhoto" SET "triedAt" = '2026-12-01'`);
  await say(sam, { type: 'report', messageId, reason: 'Hate or abuse' });
  assert.equal(await held(`"triedAt" = '2026-12-01'`), 'true');
  await say(sam, { type: 'report', messageId, reason: LOCK });
  assert.equal(await held(`"triedAt" > '2026-12-02'`), 'true');
});

test('a photo that came back at the very moment it was locked again goes again', async () => {
  const { store, sam, say, roomId, messageId } = await photoInNightChat();
  await say(sam, { type: 'report', messageId, reason: LOCK });
  // The one statement that locks it can't see what another has only just put
  // back. So it looks again: here it finds the photo locked, but showing.
  await sql(`UPDATE "ChatMessage" SET "deletedAt" = NULL WHERE "id" = '${messageId}'`);
  await sql(`UPDATE "User" SET "chatBannedAt" = NULL WHERE "id" = 'alex'`);
  await sql(`UPDATE "HeldPhoto" SET "hiddenIds" = '{}'`);
  const found = await store.hideAgain(messageId, { lock: true });
  assert.deepEqual(found, { hidden: [{ id: messageId, roomId }], banned: 'alex' });
  assert.equal(await held(`"hiddenIds" = ARRAY['${messageId}']`), 'true', 'so it can come back once more');
  assert.equal(await stopped(), 'true');
  assert.deepEqual(await store.hideAgain(messageId, { lock: true }), { hidden: [], banned: null }, 'only once');
  await sql(`UPDATE "HeldPhoto" SET "lockedAt" = NULL, "releasedAt" = now()`);
  await sql(`UPDATE "ChatMessage" SET "deletedAt" = NULL WHERE "id" = '${messageId}'`);
  assert.deepEqual(await store.hideAgain(messageId, { lock: true }), { hidden: [], banned: null }, 'only one that’s hidden');
});

test('a message its sender deletes while its photo is hidden isn’t one to put back', async () => {
  const { say, alex, sam, messageId } = await photoInNightChat();
  await say(sam, { type: 'report', messageId, reason: LOCK });
  assert.equal(await held(`"hiddenIds" = ARRAY['${messageId}']`), 'true');
  await say(alex, { type: 'delete', messageId });
  assert.equal(await held(`"hiddenIds" = '{}'`), 'true');
});

const SEXUAL = 'Sexual or explicit content';
test('what a member picked before is kept when they report a photo again', async () => {
  const { say, sam, messageId } = await photoInNightChat();
  const now = () => sql(`SELECT "reason" FROM "ChatReport"`);
  await say(sam, { type: 'report', messageId, reason: 'Hate or abuse: the badge' });
  await say(sam, { type: 'report', messageId, reason: LOCK });
  assert.equal(await now(), `${LOCK}. Reported before that: Hate or abuse: the badge`);
  await say(sam, { type: 'report', messageId, reason: `${LOCK}: looks 15` });
  assert.equal(await now(), `${LOCK}: looks 15. Reported before that: Hate or abuse: the badge`);
  // Dealt with, and then something new: only the new one.
  await sql(CLOSE);
  await sql(`UPDATE "ChatMessage" SET "deletedAt" = NULL`);
  await say(sam, { type: 'report', messageId, reason: 'Spam or scam' });
  assert.equal(await now(), 'Spam or scam');
});

test('that a member once picked "Sexual or explicit content" is always kept', async () => {
  const { say, sam, messageId } = await photoInNightChat();
  const now = () => sql(`SELECT "reason" FROM "ChatReport"`);
  await say(sam, { type: 'report', messageId, reason: `${SEXUAL}: and more` });
  assert.equal(await now(), `${SEXUAL}: and more`);
  await sql(CLOSE);
  await sql(`UPDATE "ChatMessage" SET "deletedAt" = NULL`);
  await say(sam, { type: 'report', messageId, reason: 'Spam or scam' });
  assert.equal(await now(), `Spam or scam. Reported before that: ${SEXUAL}`);
  await say(sam, { type: 'report', messageId, reason: LOCK });
  assert.equal(await now(), `${LOCK}. Reported before that: Spam or scam. Reported before that: ${SEXUAL}`);
});

test('it’s kept with the photo too, as a report goes with its chat', async () => {
  const { say, sam, messageId } = await photoInNightChat();
  const said = () => held('"saidSexual"');
  await say(sam, { type: 'report', messageId, reason: 'Spam or scam' });
  assert.equal(await said(), 'false');
  await say(sam, { type: 'report', messageId, reason: `${SEXUAL}: and more` });
  assert.equal(await said(), 'true');
  await say(sam, { type: 'report', messageId, reason: LOCK });
  assert.equal(await said(), 'true', 'whatever they say next');
  await sql(`DELETE FROM "ChatMessage" WHERE "id" = '${messageId}'`);
  assert.equal(await sql('SELECT count(*) FROM "ChatReport"'), '0');
  assert.equal(await said(), 'true');
});

test('a photo that’s reported as sexual first', async () => {
  const { say, sam, messageId } = await photoInNightChat();
  await say(sam, { type: 'report', messageId, reason: SEXUAL });
  assert.equal(await held('"saidSexual"'), 'true');
});

test('a report from before photos were held says it’s sexual: that’s kept with the photo as well', async () => {
  const { say, sam, messageId } = await photoInNightChat();
  await sql(`INSERT INTO "ChatReport" ("id", "messageId", "reporterId", "reason", "status") VALUES ('old1', '${messageId}', 'admin', '${SEXUAL}: a note', 'ACTIONED')`);
  await say(sam, { type: 'report', messageId, reason: LOCK });
  assert.equal(await held('"saidSexual"'), 'true');
});

test('someone who said under 18 says something else: both are kept, under 18 first', async () => {
  const { connect, say, sam, roomId, messageId } = await photoInNightChat();
  const admin = await connect('admin');
  await say(admin, { type: 'join', roomId });
  await say(admin, { type: 'report', messageId, reason: LOCK });
  const now = () => sql(`SELECT "status" || '/' || "reason" FROM "ChatReport" WHERE "reporterId" = 'sam'`);
  const PRIVACY = 'Someone’s privacy: that’s me';
  for (const [reason, all] of [
    [`${LOCK}: looks 15`, `${LOCK}: looks 15`],
    [PRIVACY, `${LOCK}: looks 15. Reported after that: ${PRIVACY}`],
    [SEXUAL, `${LOCK}: looks 15. Reported after that: ${PRIVACY}. Reported after that: ${SEXUAL}`],
    // Under 18 is what they've said last: the email about it goes by that.
    [`${LOCK}: 14, even`, `${LOCK}: 14, even. Reported before that: ${PRIVACY}. Reported before that: ${SEXUAL}`],
    // Only once.
    ['Someone’s privacy', `${LOCK}: 14, even. Reported before that: ${PRIVACY}. Reported before that: ${SEXUAL}`]
  ]) {
    await say(sam, { type: 'report', messageId, reason });
    assert.equal(await now(), `OPEN/${all}`);
  }
});

test('a report that was dealt with opens again once the photo is locked, until the authorities know', async () => {
  const { connect, say, sam, roomId, messageId } = await photoInNightChat();
  const now = () => sql(`SELECT "status" || '/' || "reason" FROM "ChatReport" WHERE "reporterId" = 'sam'`);
  await say(sam, { type: 'report', messageId, reason: 'Someone’s privacy' });
  await sql(CLOSE);
  const admin = await connect('admin');
  await say(admin, { type: 'join', roomId });
  await say(admin, { type: 'report', messageId, reason: LOCK });
  await say(sam, { type: 'report', messageId, reason: 'Someone’s privacy: please' });
  assert.equal(await now(), 'OPEN/Someone’s privacy: please');
  await sql(CLOSE);
  await sql(`UPDATE "HeldPhoto" SET "reportedAt" = now(), "reference" = 'IWF1'`);
  await say(sam, { type: 'report', messageId, reason: 'Someone’s privacy: please' });
  assert.match(await now(), /^DISMISSED/);
});

test('the record outlasts both accounts and the message', async () => {
  const { say, sam, messageId } = await photoInNightChat();
  await say(sam, { type: 'report', messageId, reason: LOCK });
  await sql(`DELETE FROM "User" WHERE "id" IN ('alex','sam')`);
  await sql(`DELETE FROM "ChatMessage" WHERE "id" = '${messageId}'`);
  assert.equal(await sql(`SELECT count(*) FROM "ChatReport"`), '0');
  assert.equal(await held(`"senderId" || '/' || "messageId"`), `alex/${messageId}`);
});

test('reporting text hides nothing, and reports are limited', async () => {
  const { connect, say, store } = await setup();
  const [alex, sam] = [await connect('alex'), await connect('sam')];
  for (const c of [alex, sam]) await say(c, { type: 'join', eventId: 'ev1' });
  const roomId = alex.last('joined').roomId;
  await say(alex, { type: 'send', roomId, clientId: 'tx', body: 'rude' });
  const messageId = alex.last('sent').message.id;
  for (let i = 0; i < 5; i++) await say(sam, { type: 'report', messageId, reason: LOCK });
  assert.equal(sam.last('error'), undefined);
  await say(sam, { type: 'report', messageId, reason: LOCK });
  assert.equal(sam.last('error').code, 'rate_limited');
  assert.equal((await store.history(roomId)).find((m) => m.id === messageId).body, 'rude');
  assert.equal(await sql(`SELECT count(*) FROM "HeldPhoto"`), '0');
});

// Closed an hour before its 24 hours were up, long ago.
const CLOSE = `UPDATE "ChatReport" SET "status" = 'DISMISSED', "resolvedAt" = now(), "remindedHours" = 1, "createdAt" = '2026-01-01', "bodyAtReport" = 'before'`;
const reportNow = () => sql(`SELECT "status" || '/' || ("resolvedAt" IS NULL) || '/' || ("remindedHours" IS NULL) || '/' || ("createdAt" > '2026-01-02') || '/' || "reason" FROM "ChatReport"`);

test('reporting a message again after it was closed opens it again, with a new 24 hours', async () => {
  const { connect, say } = await setup();
  const [alex, sam] = [await connect('alex'), await connect('sam')];
  for (const c of [alex, sam]) await say(c, { type: 'join', eventId: 'ev1' });
  await say(alex, { type: 'send', roomId: alex.last('joined').roomId, clientId: 'again', body: 'rude' });
  const messageId = alex.last('sent').message.id;
  await say(sam, { type: 'report', messageId, reason: 'Spam or scam' });
  await sql(CLOSE);
  await say(sam, { type: 'report', messageId, reason: 'Hate or abuse' });
  assert.equal(await reportNow(), 'OPEN/true/true/true/Hate or abuse');
  assert.equal(await sql(`SELECT "bodyAtReport" FROM "ChatReport"`), 'rude', 'the words as they are this time');

  // Still open: its 24 hours and reminders carry on.
  await sql(`UPDATE "ChatReport" SET "remindedHours" = 12, "createdAt" = '2026-01-01'`);
  await say(sam, { type: 'report', messageId, reason: 'Something else' });
  assert.equal(await reportNow(), 'OPEN/true/false/false/Something else');

  // Removed by an admin: nothing left to look at.
  await sql(CLOSE);
  await sql(`UPDATE "ChatMessage" SET "deletedAt" = now() WHERE "id" = '${messageId}'`);
  await say(sam, { type: 'report', messageId, reason: LOCK });
  assert.match(await reportNow(), /^DISMISSED\/false\/false\/false\//);
});

test('a removed photo reported again opens again only for under 18, and only until the authorities know', async () => {
  const { say, sam, messageId } = await photoInNightChat();
  await say(sam, { type: 'report', messageId, reason: 'Spam or scam' });
  await sql(CLOSE);
  await say(sam, { type: 'report', messageId, reason: 'Hate or abuse' });
  assert.match(await reportNow(), /^DISMISSED/);
  await say(sam, { type: 'report', messageId, reason: LOCK });
  assert.equal(await reportNow(), `OPEN/true/true/true/${LOCK}`);
  await sql(`UPDATE "HeldPhoto" SET "reportedAt" = now(), "reference" = 'IWF1'`);
  await sql(CLOSE);
  await say(sam, { type: 'report', messageId, reason: LOCK });
  assert.match(await reportNow(), /^DISMISSED/);
});

test('a member’s reports stay when their account goes, without saying who made them', async () => {
  const { connect, say } = await setup();
  const [alex, sam] = [await connect('alex'), await connect('sam')];
  for (const c of [alex, sam]) await say(c, { type: 'join', eventId: 'ev1' });
  await say(alex, { type: 'send', roomId: alex.last('joined').roomId, clientId: 'kept', body: 'rude' });
  await say(sam, { type: 'report', messageId: alex.last('sent').message.id, reason: 'Hate or abuse' });
  await sql(`INSERT INTO "ContentReport" ("id", "kind", "targetId", "reporterId", "reason") VALUES ('cr1', 'MEMBER', 'alex', 'sam', 'Rude')`);
  await sql(`DELETE FROM "User" WHERE "id" = 'sam'`);
  for (const [table, reason] of [['ChatReport', 'Hate or abuse'], ['ContentReport', 'Rude']]) {
    assert.equal(await sql(`SELECT "status" || '/' || ("reporterId" IS NULL) || '/' || "reason" FROM "${table}"`), `OPEN/true/${reason}`, table);
  }
});
