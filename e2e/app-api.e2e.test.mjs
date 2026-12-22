// End-to-end: what the MCR Gents app does, against a running site and its
// chat server (dev by default). Two test members, A and B, from the e2e env
// file. Run `node e2e/setup.mjs` once first. See e2e/README.md.
//
//   npm run test:e2e
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { loadSettings, api, login, connectChat, clientId } from './lib.mjs';

const s = loadSettings();
const skip = !s.ready && `test members not set in ${s.file}`;
const ctx = {};

before(async () => {
  if (skip) return;
  ctx.a = await login(s.baseUrl, s.a.email, s.a.password);
  ctx.b = await login(s.baseUrl, s.b.handle, s.b.password); // B signs in with the Instagram handle
  ctx.A = api(s.baseUrl, ctx.a.token);
  ctx.B = api(s.baseUrl, ctx.b.token);
  const { json } = await ctx.A('GET', '/api/v1/events?scope=upcoming');
  ctx.event = json.events.find((e) => e.slug === s.eventSlug);
  assert.ok(ctx.event, `test event "${s.eventSlug}" not found: run node e2e/setup.mjs`);
  // Start clean even if a previous run stopped half way.
  await ctx.A('DELETE', `/api/v1/events/${ctx.event.id}/rsvp`);
  await ctx.B('DELETE', `/api/v1/events/${ctx.event.id}/rsvp`);
});

after(async () => {
  ctx.chatA?.close();
  ctx.chatB?.close();
  if (skip || !ctx.event) return;
  await ctx.A('DELETE', `/api/v1/events/${ctx.event.id}/rsvp`);
  await ctx.B('DELETE', `/api/v1/events/${ctx.event.id}/rsvp`);
});

test('sign-in: wrong password and no token are refused', { skip }, async () => {
  const bad = await api(s.baseUrl)('POST', '/api/v1/auth/login', { identifier: s.a.email, password: 'wrong-password' });
  assert.equal(bad.status, 401);
  const anon = await api(s.baseUrl)('GET', '/api/v1/me');
  assert.equal(anon.status, 401);
  const junk = await api(s.baseUrl, 'not-a-token')('GET', '/api/v1/me');
  assert.equal(junk.status, 401);
});

test('sign-in returns a token, the member and the chat address', { skip }, async () => {
  assert.ok(ctx.a.token);
  assert.equal(ctx.a.user.instagramHandle, s.a.handle);
  assert.equal(ctx.a.user.isAdmin, false);
  assert.match(ctx.a.chatUrl || '', /^wss?:\/\//, 'login must return chatUrl (CHAT_SERVER_URL on the site)');
});

test('the site is wired to its own environment (dev → chat-dev, uat → chat-uat)', { skip }, async () => {
  const host = new URL(s.baseUrl).hostname;
  const stage = host.startsWith('dev.') || host.includes('-dev.') ? 'dev' : host.startsWith('uat.') || host.includes('-uat.') ? 'uat' : null;
  if (!stage) return;
  assert.ok(new URL(ctx.a.chatUrl).hostname.startsWith(`chat-${stage}.`), `${host} returned chat server ${ctx.a.chatUrl}`);
});

test('me: read and update own profile', { skip }, async () => {
  const me = await ctx.A('GET', '/api/v1/me');
  assert.equal(me.status, 200);
  assert.equal(me.json.me.email, s.a.email);
  const bio = `Automated test account. Run ${new Date().toISOString()}`;
  const patched = await ctx.A('PATCH', '/api/v1/me', { bio });
  assert.equal(patched.status, 200);
  const again = await ctx.A('GET', '/api/v1/me');
  assert.equal(again.json.me.bio, bio);
});

test('content and notifications load', { skip }, async () => {
  const content = await ctx.A('GET', '/api/v1/content');
  assert.equal(content.status, 200);
  const notes = await ctx.A('GET', '/api/v1/notifications');
  assert.equal(notes.status, 200);
  assert.ok(Array.isArray(notes.json.notifications));
  assert.equal(typeof notes.json.unread, 'number');
});

test('events: upcoming and past lists', { skip }, async () => {
  const up = await ctx.A('GET', '/api/v1/events?scope=upcoming');
  assert.equal(up.status, 200);
  assert.ok(up.json.events.every((e) => new Date(e.startTime) >= new Date(Date.now() - 60_000)));
  const past = await ctx.A('GET', '/api/v1/events?scope=past');
  assert.equal(past.status, 200);
  assert.ok(past.json.events.every((e) => new Date(e.startTime) < new Date()));
});

test('event detail hides who is going until you RSVP', { skip }, async () => {
  const { status, json } = await ctx.B('GET', `/api/v1/events/${ctx.event.id}`);
  assert.equal(status, 200);
  assert.equal(json.event.myRsvp, null);
  assert.deepEqual(json.event.attendees, []);
  assert.equal(json.event.canChat, false);
});

test('chat: no access to an event chat before RSVPing', { skip }, async () => {
  ctx.chatB = await connectChat(ctx.b.chatUrl, ctx.b.chatToken);
  const reply = await ctx.chatB.request({ type: 'join', eventId: ctx.event.id });
  assert.equal(reply.type, 'error');
  assert.equal(reply.code, 'forbidden');
});

test('RSVP: both members go; attendees and chat open up', { skip }, async () => {
  const ra = await ctx.A('POST', `/api/v1/events/${ctx.event.id}/rsvp`, {});
  assert.equal(ra.status, 200, ra.json?.error);
  assert.equal(ra.json.rsvp.status, 'CONFIRMED');
  const rb = await ctx.B('POST', `/api/v1/events/${ctx.event.id}/rsvp`, { specialRequests: 'E2E: none' });
  assert.equal(rb.status, 200, rb.json?.error);

  const { json } = await ctx.A('GET', `/api/v1/events/${ctx.event.id}`);
  assert.equal(json.event.myRsvp.status, 'CONFIRMED');
  assert.equal(json.event.canChat, true);
  const ids = json.event.attendees.map((m) => m.id);
  assert.ok(ids.includes(ctx.a.user.id) && ids.includes(ctx.b.user.id));
  for (const m of json.event.attendees) {
    assert.equal(m.email, undefined, 'attendee list must not expose email');
    assert.equal(m.profilePhotoUrl, undefined, 'attendee list must not expose the private photo');
  }
  const list = await ctx.A('GET', '/api/v1/events?scope=upcoming');
  assert.equal(list.json.events.find((e) => e.id === ctx.event.id).myRsvp, 'CONFIRMED');
});

test('event chat: live message, typing, no duplicate on retry, history, read', { skip }, async () => {
  ctx.chatA = await connectChat(ctx.a.chatUrl, ctx.a.chatToken);
  const ja = await ctx.chatA.request({ type: 'join', eventId: ctx.event.id });
  assert.equal(ja.type, 'joined', ja.message);
  assert.equal(ja.canPost, true);
  ctx.roomId = ja.roomId;
  const jb = await ctx.chatB.request({ type: 'join', roomId: ctx.roomId });
  assert.equal(jb.type, 'joined', jb.message);

  ctx.chatA.ws.send(JSON.stringify({ type: 'typing', roomId: ctx.roomId }));
  await ctx.chatB.waitFor((m) => m.type === 'typing' && m.user?.id === ctx.a.user.id, 5000, 'typing from A');

  const cid = clientId();
  const body = `E2E hello ${cid}`;
  const sent = await ctx.chatA.request({ type: 'send', roomId: ctx.roomId, clientId: cid, body });
  assert.equal(sent.type, 'sent', sent.message);
  const got = await ctx.chatB.waitFor((m) => m.type === 'message' && m.message?.body === body, 8000, 'A’s message at B');
  assert.equal(got.message.id, sent.message.id);

  // The app resends with the same clientId after a dropped connection.
  const again = await ctx.chatA.request({ type: 'send', roomId: ctx.roomId, clientId: cid, body });
  assert.equal(again.message.id, sent.message.id, 'a retry must not create a second message');
  await new Promise((r) => setTimeout(r, 800));
  assert.equal(ctx.chatB.inbox.filter((m) => m.type === 'message' && m.message?.body === body).length, 1);

  const rejoin = await ctx.chatB.request({ type: 'join', roomId: ctx.roomId });
  assert.ok(
    rejoin.messages.some((m) => m.id === sent.message.id),
    'message is in the history'
  );
  const read = await ctx.chatB.request({ type: 'read', roomId: ctx.roomId });
  assert.equal(read.type, 'read');

  const rooms = await ctx.chatB.request({ type: 'rooms' });
  const room = rooms.rooms.find((r) => r.id === ctx.roomId || r.roomId === ctx.roomId);
  assert.ok(room, 'event chat is in B’s room list');
});

test('event chat: delete own message reaches the other member', { skip }, async () => {
  const cid = clientId();
  const sent = await ctx.chatB.request({ type: 'send', roomId: ctx.roomId, clientId: cid, body: `E2E delete me ${cid}` });
  await ctx.chatA.waitFor((m) => m.type === 'message' && m.message?.id === sent.message.id);
  const del = await ctx.chatB.request({ type: 'delete', messageId: sent.message.id });
  assert.equal(del.type, 'ok', del.message);
  await ctx.chatA.waitFor((m) => m.type === 'deleted' && m.messageId === sent.message.id, 5000, 'delete at A');
});

test('event chat: mute reaches the member’s other device; a mention still shows in their list', { skip }, async () => {
  const other = await connectChat(ctx.b.chatUrl, ctx.b.chatToken);
  try {
    const muted = await ctx.chatB.request({ type: 'mute', roomId: ctx.roomId, muted: true });
    assert.equal(muted.muted, true, muted.message);
    await other.waitFor((m) => m.type === 'muted' && m.roomId === ctx.roomId && m.muted === true, 5000, 'the mute on B’s other device');

    const picker = await ctx.chatA.request({ type: 'mention_candidates', roomId: ctx.roomId, q: s.b.handle.replace(/^@/, '') });
    assert.equal(picker.type, 'mention_candidates', picker.message);
    const person = picker.people.find((p) => p.id === ctx.b.user.id);
    assert.ok(person, 'A can mention B');
    assert.deepEqual(Object.keys(person).sort(), ['handle', 'id', 'name', 'photoUrl']);

    await ctx.chatB.request({ type: 'leave', roomId: ctx.roomId });
    const words = `@${person.name}`;
    const mentions = [{ userId: person.id, offset: 3, length: words.length }];
    const sent = await ctx.chatA.request({
      type: 'send',
      roomId: ctx.roomId,
      clientId: clientId(),
      body: `Hi ${words}`,
      mentions: [...mentions, { userId: person.id, offset: 0, length: 2 }]
    });
    assert.deepEqual(sent.message?.mentions, mentions, 'the one that doesn’t start with “@” is dropped');
    const waiting = async () => (await other.request({ type: 'rooms' })).rooms.find((r) => r.id === ctx.roomId);
    assert.equal((await waiting()).unreadMentions, 1);
    await other.request({ type: 'read', roomId: ctx.roomId });
    assert.equal((await waiting()).unreadMentions, 0);
  } finally {
    await ctx.chatB.request({ type: 'mute', roomId: ctx.roomId, muted: false });
    await ctx.chatB.request({ type: 'join', roomId: ctx.roomId });
    other.ws.close();
  }
});

test('event chat: search finds a message, and history opens around it', { skip }, async () => {
  const word = `cloakroom${clientId()}`;
  const say = async (body) => {
    const reply = await ctx.chatA.request({ type: 'send', roomId: ctx.roomId, clientId: clientId(), body });
    assert.equal(reply.type, 'sent', reply.message);
    return reply.message;
  };
  const first = await say(`The ${word} ticket is 100% lost`);
  const second = await say(`Found it: ${word.toUpperCase()}`);
  const third = await say('Thank you');

  const found = await ctx.chatB.request({ type: 'search', roomId: ctx.roomId, q: word });
  assert.equal(found.type, 'search', found.message);
  assert.deepEqual(found.results.map((m) => m.id), [second.id, first.id], 'newest first, any case');
  assert.equal(found.more, false);
  assert.equal(found.results[0].sender.id, ctx.a.user.id);
  const next = await ctx.chatB.request({ type: 'search', roomId: ctx.roomId, q: word, before: second.id });
  assert.deepEqual(next.results.map((m) => m.id), [first.id]);
  assert.deepEqual((await ctx.chatB.request({ type: 'search', roomId: ctx.roomId, q: `${word}%lost` })).results, [], '% is just a character');
  assert.equal((await ctx.chatB.request({ type: 'search', roomId: ctx.roomId, q: 'c' })).code, 'too_short');

  const around = await ctx.chatB.request({ type: 'history', roomId: ctx.roomId, around: first.id });
  const ids = around.messages.map((m) => m.id);
  const at = ids.indexOf(first.id);
  assert.deepEqual(ids.slice(at, at + 3), [first.id, second.id, third.id]);

  await ctx.chatA.request({ type: 'delete', messageId: second.id });
  const after = await ctx.chatB.request({ type: 'search', roomId: ctx.roomId, q: word });
  assert.deepEqual(after.results.map((m) => m.id), [first.id], 'a deleted message isn’t found');
});

test('members: search and profile without private fields', { skip }, async () => {
  const found = await ctx.A('GET', `/api/v1/members?q=${encodeURIComponent(s.b.handle)}`);
  assert.equal(found.status, 200);
  const hit = found.json.members.find((m) => m.id === ctx.b.user.id);
  assert.ok(hit, 'B is found by handle');
  const profile = await ctx.A('GET', `/api/v1/members/${ctx.b.user.id}`);
  assert.equal(profile.status, 200);
  const flat = JSON.stringify(profile.json);
  assert.ok(!flat.includes(s.b.email), 'profile must not expose email');
  assert.ok(!/phoneNumber|profilePhotoUrl|Consent/.test(flat), 'profile must not expose phone, private photo or consents');
});

test('DMs: open, send both ways, block stops posting, unblock', { skip }, async () => {
  const dm = await ctx.chatA.request({ type: 'dm', userId: ctx.b.user.id });
  assert.equal(dm.type, 'joined', dm.message);
  assert.equal(dm.kind, 'DIRECT');
  const dmRoom = dm.roomId;
  const jb = await ctx.chatB.request({ type: 'join', roomId: dmRoom });
  assert.equal(jb.type, 'joined', jb.message);

  const cid = clientId();
  await ctx.chatA.request({ type: 'send', roomId: dmRoom, clientId: cid, body: `E2E DM ${cid}` });
  await ctx.chatB.waitFor((m) => m.type === 'message' && m.message?.clientId === cid, 8000, 'DM at B');
  const cid2 = clientId();
  await ctx.chatB.request({ type: 'send', roomId: dmRoom, clientId: cid2, body: `E2E DM reply ${cid2}` });
  await ctx.chatA.waitFor((m) => m.type === 'message' && m.message?.clientId === cid2, 8000, 'DM reply at A');

  const block = await ctx.chatB.request({ type: 'block', userId: ctx.a.user.id });
  assert.equal(block.type, 'ok');
  const blocked = await ctx.chatA.request({ type: 'send', roomId: dmRoom, clientId: clientId(), body: 'E2E should be refused' });
  assert.equal(blocked.type, 'error', 'A must not post to B after B blocks A');

  // The website's list of your blocks has it, for B only.
  const listed = async (as) => (await as('GET', '/api/v1/me/blocks')).json.blocked;
  assert.ok((await listed(ctx.B)).includes(ctx.a.user.id), 'B’s blocks have A');
  assert.ok(!(await listed(ctx.A)).includes(ctx.b.user.id), 'A isn’t told');
  assert.equal((await api(s.baseUrl)('GET', '/api/v1/me/blocks')).status, 401);
  // Both blocked: each still sees their own block, so can undo it.
  const profile = async (as, id) => (await as('GET', `/api/v1/members/${id}`)).json.member;
  assert.deepEqual([(await profile(ctx.A, ctx.b.user.id)).blockedByMe, (await profile(ctx.A, ctx.b.user.id)).canMessage], [false, false]);
  assert.equal((await ctx.chatA.request({ type: 'block', userId: ctx.b.user.id })).type, 'ok');
  assert.equal((await profile(ctx.A, ctx.b.user.id)).blockedByMe, true);
  assert.equal((await profile(ctx.B, ctx.a.user.id)).blockedByMe, true);
  assert.equal((await ctx.chatA.request({ type: 'unblock', userId: ctx.b.user.id })).type, 'ok');

  const unblock = await ctx.chatB.request({ type: 'unblock', userId: ctx.a.user.id });
  assert.equal(unblock.type, 'ok');
  const ok = await ctx.chatA.request({ type: 'send', roomId: dmRoom, clientId: clientId(), body: 'E2E after unblock' });
  assert.equal(ok.type, 'sent', ok.message);
});

test('push tokens: register and remove', { skip }, async () => {
  const token = `ExponentPushToken[e2e-${Date.now()}]`;
  const bad = await ctx.B('POST', '/api/v1/push-tokens', { token: 'nope', platform: 'ios' });
  assert.equal(bad.status, 400);
  const add = await ctx.B('POST', '/api/v1/push-tokens', { token, platform: 'ios' });
  assert.equal(add.status, 200, add.json?.error);
  const del = await ctx.B('DELETE', '/api/v1/push-tokens', { token });
  assert.equal(del.status, 200);
  // Signed out: knowing the token is enough to remove it.
  const again = await ctx.B('POST', '/api/v1/push-tokens', { token, platform: 'ios' });
  assert.equal(again.status, 200, again.json?.error);
  const signedOut = await api(s.baseUrl, null)('DELETE', '/api/v1/push-tokens', { token });
  assert.equal(signedOut.status, 200, signedOut.json?.error);
  const badDelete = await api(s.baseUrl, null)('DELETE', '/api/v1/push-tokens', { token: 'nope' });
  assert.equal(badDelete.status, 400);
});

test('cancelling an RSVP takes you out of the event chat', { skip }, async () => {
  const removed = ctx.chatB.waitFor((m) => m.type === 'removed' && m.roomId === ctx.roomId, 8000, '“removed” at B');
  const cancel = await ctx.B('DELETE', `/api/v1/events/${ctx.event.id}/rsvp`);
  assert.equal(cancel.status, 200);
  assert.equal(cancel.json.rsvp, null);
  await removed;
  const refused = await ctx.chatB.request({ type: 'send', roomId: ctx.roomId, clientId: clientId(), body: 'E2E after cancel' });
  assert.equal(refused.type, 'error');
  const detail = await ctx.B('GET', `/api/v1/events/${ctx.event.id}`);
  assert.equal(detail.status, 200, JSON.stringify(detail.json));
  const { json } = detail;
  assert.equal(json.event.myRsvp, null);
  assert.equal(json.event.canChat, false);
});
