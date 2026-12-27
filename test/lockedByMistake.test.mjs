// A photo that was locked by mistake is put back, through the real routes: when
// that's offered, what the server checks again, what comes back and what
// doesn't, and what wins when two things happen at the same moment
// (lib/lockedByMistake.js, lib/undoLock.js).
import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { alerts, appToken, call, cookie, db, load, notices, reset } from './helpers/site.mjs';
import { photoService } from './helpers/photoService.mjs';
import { atOnce } from './helpers/atOnce.mjs';

const report = (await load('app/api/v1/reports/route.js')).POST;
const reportsPage = (await load('app/api/v1/admin/reports/route.js')).GET;
const act = (await load('app/api/v1/admin/content-reports/[reportId]/route.js')).POST;
const look = (await load('app/api/v1/admin/content-reports/[reportId]/photo/route.js')).GET;
const chatAct = (await load('app/api/admin/chat-reports/[reportId]/route.js')).POST;
const chatLook = (await load('app/api/admin/chat-reports/[reportId]/photo/route.js')).GET;
const heldPhoto = (await load('app/api/admin/held-photos/[id]/route.js')).POST;
const { finishHeldPictures } = await load('lib/heldPictures.js');
const { choseAnother, mayMatchLocked, stoppedFromPictures } = await load('lib/heldPhotos.js');
const { settled } = await load('lib/analytics/afterReply.js');
const { SEXUAL, UNDER_18, isUnder18 } = await load('lib/reportReasons.js');

Object.assign(process.env, { PINSTRIPE_MANAGEMENT_TOKEN: 'made-up', PINSTRIPE_API_URL: 'https://photos.example' });

const TOLD = 'Kit told me they reported the wrong photo.';
const PRIVACY = 'Someone’s privacy';
const PHOTO = 'cmgalleryphoto1';
const SENT = 'pinstripe:sent1';
const FACE = 'https://cdn.example/avatars/av1.jpg';
const PICTURE = 'https://cdn.example/avatars/pic1.jpg';
const LOCKED_AT = new Date('2026-12-24T20:00:00Z');
const BOTH = 'Everyone can see the photo again, and Sam can post in the chats again.';
const CHANGED = /^Something has changed/;

let service;
let kit;
let alfie;
let sam;
let boss;
const row = (table, id) => table.rows.find((each) => each.id === id);
const send = async (body, user = kit) => call(report, { body: { reason: UNDER_18, ...body }, token: await appToken(user) });
const asAdmin = async (handler, options) => call(handler, { token: await appToken(boss), ...options });
const lists = async () => (await asAdmin(reportsPage, { method: 'GET' })).json;
const locked = async (id) => (await lists()).locked.find((each) => !id || each.id === id);
const offered = async (id) => (await locked(id))?.mistake;
const deal = async (action, reportId) => asAdmin(act, { body: { action }, params: { reportId } });
const dealInChat = (action, reportId = 'c1') => call(chatAct, { body: { action }, params: { reportId } });
const save = (id, reference = 'IWF-1') => call(heldPhoto, { body: { action: 'reported', reference }, params: { id } });
const undo = async (id, more = {}) => call(heldPhoto, { body: { action: 'mistake', because: 'person', told: TOLD, seen: (await offered(id))?.seen || 'nothing', ...more }, params: { id } });
const held = () => db.heldPhoto.rows[0];
const quietly = async (t, work) => {
  t.mock.method(console, 'error', () => {});
  return work();
};

// ---- the scene ----

async function scene() {
  await settled();
  reset();
  service = photoService();
  globalThis.fetch = service.fetch;
  const member = (id, firstName, more) => db.user.create({ data: { id, firstName, lastName: 'Marlow', email: `${id}@example.com`, instagramHandle: id, emailVerifiedAt: new Date(), betaApprovedAt: new Date(), chatBannedAt: null, avatarUrl: null, avatarPhotoId: null, ...more } });
  kit = await member('kit', 'Kit');
  alfie = await member('alfie', 'Alfie');
  sam = await member('sam', 'Sam', { avatarUrl: FACE, avatarPhotoId: 'av1' });
  boss = await member('boss', 'Graham', { role: 'ADMIN' });
  cookie.admin = { user: { id: 'boss', name: 'Graham Marlow', role: 'ADMIN' } };
  service.addMember('av1', 'sam');
  service.addMember('pic1', 'room-g1');
  service.addMember('sent1', 'sam', { kind: 'chat' });
  service.addGallery(PHOTO);
  await db.chatRoom.create({ data: { id: 'g1', kind: 'GROUP', title: 'Lads', photoUrl: PICTURE, photoSetById: 'sam', photoSetAt: new Date('2026-12-20T09:00:00Z') } });
}
beforeEach(scene);

const sentPhoto = (id, more = {}) => db.chatMessage.create({ data: { id, roomId: 'all', userId: 'sam', kind: 'IMAGE', imageUrl: SENT, body: 'hi', deletedAt: LOCKED_AT, room: { kind: 'COMMUNITY' }, reports: [], ...more } });
const reportedInChat = async (id, message, reason, more = {}) => {
  message.reports.push({ reason });
  return db.chatReport.create({ data: { id, messageId: message.id, reason, message, reporterId: 'kit', ...more } });
};
// A chat photo that a member said this about, as the chat server leaves it
// (chat-server/src/store.js holdPhoto; hub.test.js has that part).
async function inChat({ stopped = true, ...more } = {}) {
  const message = await sentPhoto('m1');
  await reportedInChat('c1', message, UNDER_18);
  if (stopped) row(db.user, 'sam').chatBannedAt = LOCKED_AT;
  await db.heldPhoto.create({
    data: { id: 'h1', imageUrl: SENT, messageId: 'm1', hiddenIds: ['m1'], roomId: 'all', place: 'Community chat', senderId: 'sam', senderName: 'Sam Marlow', senderEmail: 'sam@example.com', reporterId: 'kit', reporterName: 'Kit Marlow', reason: UNDER_18, heldAt: LOCKED_AT, lockedAt: LOCKED_AT, stoppedAt: LOCKED_AT, triedAt: LOCKED_AT, ...more }
  });
  return 'h1';
}
const profile = async (reason = UNDER_18, user = kit) => {
  await send({ kind: 'member', targetId: 'sam', reason }, user);
  return held().id;
};
const group = async (reason = UNDER_18, user = kit) => {
  await send({ kind: 'room', targetId: 'g1', reason }, user);
  return held().id;
};
const gallery = async (reason = UNDER_18, user = kit) => {
  await send({ kind: 'photo', targetId: PHOTO, reason }, user);
  return held().id;
};
const KINDS = { chat: inChat, profile, group };

// Can anyone see it? Everywhere it could be: our pages, the chats, and the
// photo service, where a public picture opens for anyone with its address.
const showing = () => [
  ...db.chatMessage.rows.filter((m) => m.imageUrl === SENT && !m.deletedAt).map((m) => m.id),
  ...[row(db.user, 'sam').avatarUrl && 'profile', row(db.chatRoom, 'g1').photoUrl && 'group'].filter((each) => each && each !== { PROFILE: 'group', GROUP: 'profile', CHAT: null }[held().kind]).filter(() => held().kind !== 'CHAT'),
  ...(held().kind === 'CHAT' ? [] : [...service.members.values()].filter((p) => p.kind === 'avatar' && p.memberRef === (held().kind === 'PROFILE' ? 'sam' : 'room-g1')).map((p) => p.id))
];
const isLocked = (why) => {
  assert.ok(held().lockedAt && !held().releasedAt, `${why}: it’s locked`);
  assert.deepEqual(showing(), [], `${why}: nobody can see it`);
  assert.ok(row(db.user, 'sam').chatBannedAt, `${why}: and they’re still stopped`);
};

// ---- what's offered ----

test('a member said it: either answer, and what happens then', async () => {
  for (const [kind, lock] of Object.entries(KINDS)) {
    await scene();
    const mistake = await offered(await lock());
    assert.equal(mistake.can, true, kind);
    assert.deepEqual(mistake.answers.map(({ key, label, hint }) => [key, label, hint ?? null]), [
      ['person', 'The person in the photo has told us they were 18 or over', 'Don’t ask them. Only use this if they’ve contacted you.'],
      ['reporter', 'The person who reported it has told us it was a mistake', null]
    ]);
    assert.equal(mistake.after, BOTH);
  }
});

test('two members said it: it’s down to both of them', async () => {
  await profile();
  await profile(UNDER_18, alfie);
  assert.equal((await offered()).answers[1].label, 'Everyone who reported it has told us it was a mistake');
});

test('one member said it twice: it’s down to one', async () => {
  await inChat();
  await reportedInChat('c2', await sentPhoto('m2'), UNDER_18);
  assert.equal((await offered()).answers[1].label, 'The person who reported it has told us it was a mistake');
  row(db.chatReport, 'c2').reporterId = 'alfie';
  assert.equal((await offered()).answers[1].label, 'Everyone who reported it has told us it was a mistake');
});

test('everything that was said about a chat photo is there to read', async () => {
  await inChat();
  const message = row(db.chatMessage, 'm1');
  await reportedInChat('c2', message, 'Spam or scam: again', { reporterId: 'alfie', reporter: alfie });
  await reportedInChat('c3', message, UNDER_18, { reporterId: 'boss', reporter: boss });
  row(db.chatReport, 'c1').reporter = kit;
  assert.deepEqual((await locked()).others, [{ reporter: 'Alfie Marlow', reason: 'Spam or scam: again' }, { reporter: 'Graham Marlow', reason: UNDER_18 }]);
});

test('an admin locked it, from a report about something else: only the person in it can say, and the server checks', async () => {
  await profile(PRIVACY);
  await deal('lock', db.contentReport.rows[0].id);
  assert.deepEqual((await offered()).answers.map((each) => each.key), ['person']);
  assert.equal((await undo(held().id, { because: 'reporter' })).status, 409);
  isLocked('refused');

  await scene();
  await reportedInChat('c1', await sentPhoto('m1', { deletedAt: null }), 'Spam or scam');
  await dealInChat('lock');
  assert.deepEqual((await offered()).answers.map((each) => each.key), ['person']);
  assert.equal((await undo(held().id, { because: 'reporter' })).status, 409);
  isLocked('refused in a chat too');
});

test('a gallery photo can’t be put back yet, whether or not there’s a copy', async () => {
  const id = await gallery();
  assert.deepEqual(await offered(), { can: false, why: 'There’s no copy of this one, so it can’t be put back from here.' });
  assert.equal([...service.members.values()].filter((p) => p.memberRef === 'held-photos').length, 0, 'and none is made');
  assert.equal((await undo(id)).status, 409);
  assert.ok(held().lockedAt && service.gallery.get(PHOTO).status === 'deleted');

  await scene();
  await gallery('Spam or scam');
  await gallery(UNDER_18, alfie);
  assert.ok(held().keptRef && held().lockedAt, 'copied before it was locked');
  assert.deepEqual(await offered(), { can: false, why: 'This one can’t be put back from here.' });
  assert.equal((await locked()).kept, true, 'the photo service still has it, so nothing says it’s lost');
  assert.equal((await undo(held().id)).status, 409);
  assert.ok(held().lockedAt && service.gallery.get(PHOTO).status === 'deleted');
});

const refused = async (name) => {
  const why = 'This one can’t be put back, because a report about it says “Sexual or explicit content”.';
  assert.deepEqual(await offered(), { can: false, why }, name);
  const res = await undo(held().id);
  assert.deepEqual([res.status, res.json.error], [409, why], name);
  isLocked(name);
};
test('never if a report about it says it’s sexual, open or closed', async () => {
  await profile(`${SEXUAL}: a note`);
  await profile(UNDER_18, alfie);
  await refused('open');
  db.contentReport.rows[0].status = 'DISMISSED';
  await refused('closed');

  await scene();
  await profile(SEXUAL);
  await profile(UNDER_18);
  assert.equal(db.contentReport.rows.length, 1);
  await refused('the same member said both');

  await scene();
  await inChat();
  await reportedInChat('c2', row(db.chatMessage, 'm1'), SEXUAL, { status: 'DISMISSED', reporterId: 'alfie' });
  await refused('about the chat message');

  await scene();
  await inChat();
  await reportedInChat('c2', await sentPhoto('m2'), SEXUAL, { reporterId: 'alfie' });
  await refused('about the same photo in another chat');

  await scene();
  await sentPhoto('m1', { imageUrl: 'pinstripe:av1' }).then((message) => reportedInChat('c1', message, SEXUAL));
  await profile();
  await refused('about their profile photo, which they’d sent in a chat');
});

test('a report about an older photo of theirs doesn’t count', async () => {
  await profile(SEXUAL);
  await choseAnother('PROFILE', 'sam');
  service.addMember('av2', 'sam');
  Object.assign(row(db.user, 'sam'), { avatarUrl: 'https://cdn.example/avatars/av2.jpg', avatarPhotoId: 'av2' });
  await send({ kind: 'member', targetId: 'sam', picture: 'https://cdn.example/avatars/av2.jpg' }, alfie);
  const [, second] = db.heldPhoto.rows;
  assert.ok(second.lockedAt);
  assert.equal((await offered(second.id)).can, true);
});

test('put back after a report that says it’s sexual, then locked: that report still counts, whoever says what since', async () => {
  await profile(SEXUAL);
  await deal('dismiss', db.contentReport.rows[0].id);
  await profile(UNDER_18);
  assert.ok(held().lockedAt);
  assert.equal((await offered()).can, false);
});

test('they pick sexual once it’s locked: that counts, whoever they are, and whether or not they still see the photo', async () => {
  for (const [kind, seen] of [['profile', FACE], ['group', PICTURE]]) {
    for (const picture of [seen, undefined]) {
      for (const user of ['kit', 'alfie']) {
        await scene();
        await KINDS[kind]();
        const who = row(db.user, user);
        const say = (reason) => send({ kind: kind === 'profile' ? 'member' : 'room', targetId: kind === 'profile' ? 'sam' : 'g1', picture, reason }, who);
        const name = `${kind}, ${picture ? 'seen' : 'not seen'}, ${user}`;
        alerts.length = 0;
        const res = await say(`${SEXUAL}: a note`);
        assert.deepEqual([res.status, res.json.hidden], [200, true], name);
        assert.equal(alerts.length, 1, `${name}: the team hears of it`);
        await refused(name);
        assert.match(JSON.stringify(await locked()), /Sexual or explicit content: a note/, `${name}: and can read it`);
        assert.equal((await say(SEXUAL)).status, 409, `${name}: once`);
        assert.ok(db.contentReport.rows.some((r) => isUnder18(r.reason)), `${name}: and that someone may be under 18 still counts`);
      }
    }
  }
});

test('they pick sexual while it’s hidden for something else, or after that was dealt with: it still counts once it’s locked', async () => {
  await profile(PRIVACY);
  assert.equal((await send({ kind: 'member', targetId: 'sam', picture: FACE, reason: SEXUAL })).status, 200);
  await profile(UNDER_18, alfie);
  await refused('hidden');

  await scene();
  await profile(PRIVACY);
  await deal('dismiss', db.contentReport.rows[0].id);
  await profile(UNDER_18, alfie);
  assert.equal((await send({ kind: 'member', targetId: 'sam', picture: FACE, reason: SEXUAL })).status, 200);
  await refused('dealt with');
});

test('they report it again once another member has locked it: that’s a report of its own, and what they said before stays', async () => {
  const SAID = [`${UNDER_18}: she’s my niece, she’s 15`, `${SEXUAL}: a note`, `${PRIVACY}: again`];
  for (const [kind, lock, body] of [['profile', profile, { kind: 'member', targetId: 'sam', picture: FACE }], ['group', group, { kind: 'room', targetId: 'g1', picture: PICTURE }], ['gallery', gallery, { kind: 'photo', targetId: PHOTO }]]) {
    for (const end of kind === 'gallery' ? ['resolve'] : ['dismiss', 'resolve']) {
      for (const reason of SAID) {
        const name = `${kind}, ${end}, ${reason}`;
        await scene();
        await lock(`${PRIVACY}: that’s me`);
        const [first] = db.contentReport.rows;
        await deal(end, first.id);
        Object.assign(first, { createdAt: LOCKED_AT, remindedHours: 20 });
        const was = { ...first };
        await send({ ...body, reason: UNDER_18 }, alfie);
        Object.assign(held(), { removedAt: null });
        assert.ok(held().lockedAt, name);
        alerts.length = 0;
        const res = await send({ ...body, reason });
        assert.deepEqual([res.status, res.json.hidden, alerts.length], [200, true, 1], name);
        assert.deepEqual({ ...first }, was, `${name}: that one was dealt with, and says what it said`);
        const [theirs, ...more] = db.contentReport.rows.filter((r) => r.status === 'OPEN' && (r.reporterId || r.againById) === 'kit');
        assert.deepEqual([theirs.reason, theirs.heldPhotoId, theirs.remindedHours, more.length], [reason, held().id, null, 0], name);
        assert.ok(theirs.createdAt > LOCKED_AT, `${name}: with a deadline of its own`);
        assert.equal((await send({ ...body, reason })).status, 409, `${name}: once`);
        if (kind === 'gallery') continue;
        const mistake = await offered();
        if (reason.startsWith(UNDER_18)) assert.equal(mistake.answers[1].label, 'Everyone who reported it has told us it was a mistake', name);
        else if (reason.startsWith(SEXUAL)) assert.equal(mistake.can, false, name);
        else assert.match(mistake.after, /^It stays hidden until the other report about it is dealt with\./, name);
      }
    }
  }
});

test('a report that says it’s sexual comes once there’s a copy: the copy stays, hidden, and nothing tidies it away', async () => {
  const about = { profile: { kind: 'member', targetId: 'sam', picture: FACE }, group: { kind: 'room', targetId: 'g1', picture: PICTURE }, gallery: { kind: 'photo', targetId: PHOTO } };
  for (const [kind, hide] of Object.entries({ profile, group, gallery })) {
    for (const user of ['kit', 'alfie']) {
      const name = `${kind}, ${user}`;
      await scene();
      // A gallery photo only has one if it was hidden for something else first.
      if (kind === 'gallery') await hide('Spam or scam');
      await hide();
      const { keptRef } = held();
      const copy = () => service.members.get(keptRef.replace('pinstripe:', ''));
      assert.ok(held().lockedAt && copy(), `${name}: there’s a copy`);
      assert.equal((await send({ ...about[kind], reason: SEXUAL }, row(db.user, user))).status, 200, name);
      const { can, why } = await offered();
      assert.deepEqual([can, why], [false, kind === 'gallery' ? 'This one can’t be put back from here.' : 'This one can’t be put back, because a report about it says “Sexual or explicit content”.'], name);
      assert.equal((await undo(held().id)).status, 409, name);
      await finishHeldPictures(new Date(Date.now() + 10 * 60_000));
      await finishHeldPictures(new Date(Date.now() + 90 * 24 * 60 * 60_000));
      assert.ok(held().lockedAt && !held().releasedAt, `${name}: still locked`);
      assert.equal(held().keptRef, keptRef, name);
      assert.deepEqual([copy()?.memberRef, copy()?.kind], ['held-photos', 'private'], `${name}: still there, and private`);
      if (kind === 'gallery') assert.equal(service.gallery.get(PHOTO).status, 'deleted', name);
      else assert.deepEqual(showing(), [], name);
    }
  }
});

test('they said under 18 first and something else since: they can still say it was a mistake', async () => {
  const about = { profile: { kind: 'member', targetId: 'sam', picture: FACE }, group: { kind: 'room', targetId: 'g1', picture: PICTURE } };
  const label = async () => (await offered()).answers[1]?.label;
  for (const [kind, lock] of Object.entries(KINDS)) {
    await scene();
    await lock();
    // In a chat, as the chat server writes it (store.report; hub.test.js has that part).
    const both = `${UNDER_18}. Reported after that: ${PRIVACY}`;
    const say = async (user, id) => {
      if (kind !== 'chat') return assert.equal((await send({ ...about[kind], reason: PRIVACY }, user)).status, 200, kind);
      if (id === 'c1') row(db.chatReport, id).reason = both;
      else await reportedInChat(id, row(db.chatMessage, 'm1'), both, { reporterId: user.id });
    };
    await say(kit, 'c1');
    assert.equal(await label(), 'The person who reported it has told us it was a mistake', kind);
    // Someone who wasn't the first to say it: only their report says so.
    if (kind !== 'chat') await lock(UNDER_18, alfie);
    await say(alfie, 'c2');
    assert.equal(await label(), 'Everyone who reported it has told us it was a mistake', kind);
    const res = await undo(held().id, { because: 'reporter' });
    assert.equal(res.status, 200, kind);
    assert.match(res.json.said, /^It stays hidden until the other report about it is dealt with\./, kind);
    assert.equal(db.undoneLock.rows[0].because, 'REPORTER', kind);
    assert.deepEqual((kind === 'chat' ? db.chatReport : db.contentReport).rows.map((r) => [r.status, r.reason]), [['OPEN', PRIVACY], ['OPEN', PRIVACY]], `${kind}: what else they said is still to be dealt with`);
  }
});

test('they say something else about it once it’s locked: that’s kept with what they’d said, and is still to be dealt with', async () => {
  const say = (reason) => send({ kind: 'member', targetId: 'sam', picture: FACE, reason });
  await profile(`${UNDER_18}: looks 16`);
  const [report] = db.contentReport.rows;
  const { createdAt } = report;
  alerts.length = 0;
  assert.equal((await say(`${PRIVACY}: that’s me, take it down`)).status, 200);
  assert.deepEqual([db.contentReport.rows.length, report.createdAt, report.reason, alerts.length], [1, createdAt, `${UNDER_18}: looks 16. Reported after that: ${PRIVACY}: that’s me, take it down`, 1]);
  assert.equal((await say(PRIVACY)).status, 409, 'once');
  assert.equal((await say(UNDER_18)).status, 409);
  assert.match((await undo(held().id)).json.said, /^It stays hidden until the other report about it is dealt with\./);
  assert.deepEqual([report.status, report.reason, showing()], ['OPEN', `${PRIVACY}: that’s me, take it down`, []]);

  // The same for a gallery photo, and for one that says it's sexual.
  await scene();
  await gallery();
  const [still] = db.contentReport.rows;
  alerts.length = 0;
  assert.equal((await gallery(SEXUAL)) && still.reason, `${UNDER_18}. Reported after that: ${SEXUAL}`);
  assert.deepEqual([db.contentReport.rows.length, alerts.length], [1, 1]);

  // Not once the authorities have been told.
  for (const body of [{ kind: 'photo', targetId: PHOTO }, { kind: 'member', targetId: 'sam', picture: FACE }]) {
    await scene();
    await send(body);
    assert.equal((await send({ ...body, reason: PRIVACY })).status, 200, body.kind);
    assert.equal(db.contentReport.rows[0].reason, `${UNDER_18}. Reported after that: ${PRIVACY}`, body.kind);
    await save(held().id);
    alerts.length = 0;
    for (const reason of [PRIVACY, SEXUAL]) assert.equal((await send({ ...body, reason })).status, 409, body.kind);
    assert.deepEqual([db.contentReport.rows.length, db.contentReport.rows[0].status, alerts.length], [1, 'ACTIONED', 0], body.kind);
  }
});

test('under 18 about an earlier photo, and then something else about the one that’s there: that’s still to be dealt with after a mistake', async () => {
  for (const before of ['changed', 'none']) {
    await scene();
    const newer = 'https://cdn.example/avatars/av2.jpg';
    if (before === 'none') Object.assign(row(db.user, 'sam'), { avatarUrl: null, avatarPhotoId: null });
    const add = () => {
      service.addMember('av2', 'sam');
      Object.assign(row(db.user, 'sam'), { avatarUrl: newer, avatarPhotoId: 'av2' });
    };
    service.members.delete('av1');
    if (before === 'changed') add();
    await send({ kind: 'member', targetId: 'sam', picture: before === 'changed' ? FACE : undefined });
    if (before === 'none') add();
    assert.equal((await send({ kind: 'member', targetId: 'sam', picture: newer, reason: `${PRIVACY}: that’s me` })).status, 200, before);
    await send({ kind: 'member', targetId: 'sam', picture: newer }, alfie);
    assert.match((await undo(held().id)).json.said, /^It stays hidden until the other report about it is dealt with\./, before);
    assert.deepEqual(showing(), [], before);
    assert.ok(db.contentReport.rows.some((r) => r.status === 'OPEN' && r.reason === `${PRIVACY}: that’s me`), before);
  }
});

test('what everyone who said it said is kept with the record of the lock, whatever they report next', async () => {
  await profile(PRIVACY);
  await profile(`${UNDER_18}: a friend told me`, alfie);
  await profile(`${UNDER_18}: she’s 15`);
  await undo(held().id);
  const kept = () => db.undoneLock.rows.at(-1).reports.map(({ reporterId, name, reason, at }) => [reporterId, name, reason, at instanceof Date || !Number.isNaN(Date.parse(at))]);
  assert.deepEqual(kept().sort(), [
    ['alfie', 'Alfie Marlow', `${UNDER_18}: a friend told me`, true],
    ['kit', 'Kit Marlow', `${UNDER_18}: she’s 15. Reported before that: ${PRIVACY}`, true]
  ]);

  await scene();
  await inChat();
  await reportedInChat('c2', row(db.chatMessage, 'm1'), `${UNDER_18}: and so did I`, { reporterId: 'alfie' });
  await undo('h1');
  assert.deepEqual(kept().map(([id, , reason]) => [id, reason]).sort(), [['alfie', `${UNDER_18}: and so did I`], ['kit', UNDER_18]]);

  // One who had reported them for something else before.
  await scene();
  await send({ kind: 'member', targetId: 'sam', reason: 'Spam or scam' });
  await profile();
  await undo(held().id);
  assert.deepEqual(kept().map(([id, name]) => [id, name]), [['kit', 'Kit Marlow']]);

  // And the reports themselves aren't used for anything else.
  await scene();
  await profile(`${UNDER_18}: she’s 15`);
  await undo(held().id);
  const [first] = db.contentReport.rows;
  assert.equal((await send({ kind: 'member', targetId: 'sam', reason: 'Spam or scam' })).status, 200);
  assert.deepEqual([first.reason, first.status, db.contentReport.rows.length], [`${UNDER_18}: she’s 15`, 'DISMISSED', 2]);
});

test('someone who reported it has left: they’re still counted, and only once', async () => {
  const labels = async () => (await offered()).answers[1].label;
  const leave = (id) => {
    for (const r of [...db.chatReport.rows, ...db.contentReport.rows]) if (r.reporterId === id) r.reporterId = null;
  };
  for (const report of [() => profile(), () => inChat()]) {
    await scene();
    await report();
    leave('kit');
    assert.equal(await labels(), 'The person who reported it has told us it was a mistake');
  }
  await scene();
  await profile();
  await profile(UNDER_18, alfie);
  for (const id of ['alfie', 'kit']) {
    leave(id);
    assert.equal(await labels(), 'Everyone who reported it has told us it was a mistake', id);
  }
});

test('the first who said it did so in a chat that’s gone: it’s still down to everyone', async () => {
  await inChat();
  await reportedInChat('c2', await sentPhoto('m2'), UNDER_18, { reporterId: 'alfie' });
  db.chatReport.rows.splice(0, 1);
  assert.equal((await offered()).answers[1].label, 'Everyone who reported it has told us it was a mistake');
});

test('a chat’s reports go with it, but that one was sexual is kept with the photo', async () => {
  await inChat({ saidSexual: true });
  db.chatReport.rows.length = 0;
  db.chatMessage.rows.length = 0;
  await refused('the night was deleted');
});

test('an admin locks a chat photo that was once reported as sexual: that’s kept with it', async () => {
  for (const before of ['nothing', 'put back']) {
    await scene();
    const message = await sentPhoto('m1', { deletedAt: null });
    if (before === 'put back') await db.heldPhoto.create({ data: { id: 'h1', imageUrl: SENT, messageId: 'm1', roomId: 'all', place: 'x', senderId: 'sam', senderName: 'Sam', reporterName: 'Kit', reason: SEXUAL, heldAt: LOCKED_AT, releasedAt: LOCKED_AT, saidSexual: false } });
    await reportedInChat('c0', message, `${SEXUAL}: a note`, { status: 'DISMISSED' });
    await reportedInChat('c1', message, 'Spam or scam', { reporterId: 'alfie' });
    assert.equal((await dealInChat('lock')).status, 200);
    db.chatReport.rows.length = 0;
    await refused(before);
  }
  await scene();
  await reportedInChat('c1', await sentPhoto('m1', { deletedAt: null }), 'Spam or scam');
  await dealInChat('lock');
  assert.equal((await offered()).can, true, 'nobody said so');
});

test('no copy of a profile photo, or nowhere to put it: it can’t be put back from here', async () => {
  service.lost.add('av1');
  await profile();
  assert.equal(held().keptRef, null);
  assert.deepEqual(await offered(), { can: false, why: 'This one can’t be put back from here.' });
  assert.equal((await undo(held().id)).status, 409);

  await scene();
  await profile();
  db.user.rows.splice(db.user.rows.indexOf(row(db.user, 'sam')), 1);
  assert.deepEqual(await offered(), { can: false, why: 'Their account has gone, so there’s nowhere to put it back.' });
  await scene();
  await group();
  db.chatRoom.rows.length = 0;
  assert.deepEqual(await offered(), { can: false, why: 'That chat has gone, so there’s nowhere to put it back.' });
});

test('a chat photo goes with its sender’s account: there’s nothing to put back', async () => {
  const why = 'Their account has gone, so there’s nowhere to put it back.';
  await inChat();
  const { seen } = await offered();
  db.user.rows.splice(db.user.rows.indexOf(row(db.user, 'sam')), 1);
  assert.deepEqual(await offered(), { can: false, why });
  const res = await undo('h1', { seen });
  assert.deepEqual([res.status, res.json.error], [409, why]);
  assert.ok(held().lockedAt && row(db.chatMessage, 'm1').deletedAt);
});

test('not while it’s still being taken down', async (t) => {
  service.down = true;
  await quietly(t, profile);
  assert.ok(held().lockedAt && !held().hiddenAt);
  assert.equal(await offered(), null);
  assert.equal((await undo(held().id)).status, 409);
});

// ---- what the server checks ----

test('it needs an answer and what they said', async () => {
  const id = await profile();
  for (const missing of [{ because: undefined }, { because: 'Archie knows them' }, { told: undefined }, { told: '  \n ' }, { told: 'x'.repeat(1001) }, { seen: undefined }]) {
    assert.equal((await undo(id, missing)).status, 400, JSON.stringify(missing).slice(0, 60));
  }
  isLocked('nothing was changed');
  assert.equal(db.undoneLock.rows.length, 0);
});

test('only admins', async () => {
  const id = await inChat();
  const seen = (await offered(id)).seen;
  cookie.admin = null;
  assert.equal((await undo(id, { seen })).status, 401);
  isLocked('refused');
});

test('an admin can’t put back one they added themselves: another admin has to, and the server checks', async () => {
  const OWN = 'You added this one, so another admin has to do this.';
  const asSam = async () => {
    row(db.user, 'sam').role = 'ADMIN';
    cookie.admin = { user: { id: 'sam', name: 'Sam Marlow', role: 'ADMIN' } };
    return (await call(reportsPage, { method: 'GET', token: await appToken(sam) })).json.locked[0].mistake;
  };
  for (const [kind, lock] of Object.entries(KINDS)) {
    await scene();
    const id = await lock();
    const { seen } = await offered(id); // what another admin's page shows
    assert.deepEqual(await asSam(), { can: false, why: OWN }, kind);
    const before = service.members.size;
    for (const because of ['person', 'reporter']) {
      const res = await undo(id, { because, seen });
      assert.deepEqual([res.status, res.json.error], [409, OWN], `${kind}, ${because}`);
    }
    isLocked(kind);
    assert.deepEqual([db.undoneLock.rows.length, service.members.size], [0, before], `${kind}: nothing was begun`);
    cookie.admin = { user: { id: 'boss', name: 'Graham Marlow', role: 'ADMIN' } };
    assert.equal((await undo(id)).json.said, BOTH, `${kind}: another admin can`);
  }

  // What nobody can do is still said as it is to anyone.
  await scene();
  await group();
  await group('Sexual or explicit content', alfie);
  assert.equal((await asSam()).why, `This one can’t be put back, because a report about it says “${SEXUAL}”.`);
  await scene();
  const id = await group();
  await save(id);
  assert.equal(await asSam(), null, 'nor is there anything to ask once a reference is saved');
  // Nobody knows who added this one, so any admin may.
  await scene();
  row(db.chatRoom, 'g1').photoSetById = null;
  await group();
  assert.equal((await asSam()).can, true);
});

test('once a reference is saved, the question goes and the server refuses, however old the page is', async () => {
  for (const [kind, lock] of Object.entries(KINDS)) {
    await scene();
    const id = await lock();
    const { seen } = await offered(id);
    assert.equal((await save(id)).status, 200);
    assert.equal(await offered(id), null, kind);
    for (const because of ['person', 'reporter']) {
      const res = await undo(id, { because, seen });
      assert.deepEqual([res.status, res.json.error], [409, 'This photo has been reported to the authorities, so it stays locked.'], kind);
    }
    isLocked(kind);
    assert.deepEqual([held().reference, db.undoneLock.rows.length], ['IWF-1', 0]);
  }
});

test('a page from before something changed is asked to look again', async () => {
  const id = await profile();
  const { seen } = await offered(id);
  // From a page that's still showing it.
  await send({ kind: 'member', targetId: 'sam', reason: PRIVACY, picture: FACE }, alfie);
  let res = await undo(id, { seen });
  assert.deepEqual([res.status, CHANGED.test(res.json.error)], [409, true], 'another report');
  Object.assign(held(), { triedAt: LOCKED_AT }); // that was a while ago
  const { seen: now } = await offered(id);
  await profile(); // the same member says it again
  res = await undo(id, { seen: now });
  assert.deepEqual([res.status, CHANGED.test(res.json.error)], [409, true], 'said again');
  isLocked('refused twice');
});

test('one that isn’t locked: nothing to do', async () => {
  await profile(PRIVACY);
  assert.equal((await undo(held().id)).status, 409);
  assert.equal((await undo('nobody')).status, 404);
  assert.equal((await save(held().id)).status, 404, 'nor to save a reference for');
  assert.equal(held().reference, undefined);
});

// ---- putting it back ----

test('a chat photo comes back, and its sender can post', async () => {
  const id = await inChat({ hiddenIds: ['m1', 'm2'] });
  await sentPhoto('m2', { roomId: 'g1' });
  notices.length = 0;
  const res = await undo(id, { because: 'reporter' });
  assert.deepEqual([res.status, res.json], [200, { ok: true, said: BOTH }]);
  assert.deepEqual(showing(), ['m1', 'm2']);
  assert.ok(held().releasedAt && !held().lockedAt && !held().senderEmail);
  assert.equal(row(db.user, 'sam').chatBannedAt, null);
  assert.equal(await stoppedFromPictures('sam'), false);
  assert.deepEqual(notices, [
    { type: 'message_created', roomId: 'all', messageId: 'm1' },
    { type: 'message_created', roomId: 'g1', messageId: 'm2' },
    { type: 'user_changed', userId: 'sam' }
  ]);
  assert.equal((await lists()).locked.length, 0);
});

test('a profile photo and a group picture: the same picture, where it was', async () => {
  for (const [kind, lock, memberRef, shown] of [['profile', profile, 'sam', () => row(db.user, 'sam').avatarUrl], ['group', group, 'room-g1', () => row(db.chatRoom, 'g1').photoUrl]]) {
    await scene();
    const id = await lock();
    assert.equal(await mayMatchLocked('sam', LOCKED_AT), kind === 'profile');
    const res = await undo(id);
    assert.deepEqual([res.status, res.json], [200, { ok: true, said: BOTH }], kind);
    const back = [...service.members.values()].filter((p) => p.memberRef === memberRef && p.kind !== 'chat');
    assert.deepEqual(back.map((p) => [p.kind, p.bytes]), [['avatar', `bytes of ${kind === 'profile' ? 'av1' : 'pic1'}`]]);
    assert.equal(shown(), `https://cdn.example/avatars/${back[0].id}.jpg`);
    assert.ok(held().releasedAt && !held().lockedAt && !held().keptRef && !held().returningAt);
    assert.equal([...service.members.values()].some((p) => p.memberRef === 'held-photos'), false, 'the private copy has gone');
    assert.equal(row(db.user, 'sam').chatBannedAt, null);
    assert.equal(await stoppedFromPictures('sam'), false);
    assert.equal(await mayMatchLocked('sam', LOCKED_AT), false, 'their reference photo shows again');
  }
});

test('who, when, why and what they were told is kept, with what’s known of the lock', async () => {
  const id = await inChat();
  const before = Date.now();
  await undo(id, { because: 'reporter', told: `  ${TOLD} ` });
  const [{ undoneAt, ...kept }] = db.undoneLock.rows;
  assert.ok(undoneAt >= before && undoneAt <= Date.now());
  delete kept.id;
  delete kept.createdAt;
  assert.deepEqual(kept, {
    heldPhotoId: 'h1',
    kind: 'CHAT',
    place: 'Community chat',
    senderId: 'sam',
    senderName: 'Sam Marlow',
    lockedAt: LOCKED_AT,
    stoppedAt: LOCKED_AT,
    reason: UNDER_18,
    reporterId: 'kit',
    reporterName: 'Kit Marlow',
    undoneById: 'boss',
    undoneByName: 'Graham Marlow',
    because: 'REPORTER',
    reports: [{ reporterId: 'kit', name: 'Kit Marlow', reason: UNDER_18, at: row(db.chatReport, 'c1').createdAt }],
    told: TOLD,
    putBack: true
  });
});

test('the reports that said it are closed, everyone’s', async () => {
  const id = await profile();
  await profile(UNDER_18, alfie);
  await undo(id);
  const { undoneAt } = db.undoneLock.rows[0];
  assert.deepEqual(db.contentReport.rows.map((r) => [r.status, r.resolvedAt]), [['DISMISSED', undoneAt], ['DISMISSED', undoneAt]]);
  await scene();
  await undo(await inChat());
  assert.equal(db.chatReport.rows[0].status, 'DISMISSED');
});

test('nothing on the way shows the photo or leads to it', async () => {
  for (const [kind, lock] of Object.entries(KINDS)) {
    await scene();
    const id = await lock();
    const listed = JSON.stringify((await lists()).locked);
    const asked = service.asked.length;
    const mistake = JSON.stringify(await offered(id));
    assert.equal(service.asked.length, asked);
    assert.doesNotMatch(listed + mistake, /https?:|pinstripe:|cdn\.|avatars/, kind);
    assert.doesNotMatch(mistake, /av1|pic1|sent1|kept\d/, `${kind}: nor its reference, in the question`);
    assert.doesNotMatch(JSON.stringify((await undo(id)).json), /https?:|pinstripe:|cdn\.|avatars/, kind);
  }
});

test('it was locked once: an admin still can’t open it, whatever other report there is', async () => {
  await profile(PRIVACY);
  await deal('lock', db.contentReport.rows[0].id);
  await undo(held().id);
  const res = await look(new Request('https://x/'), { params: Promise.resolve({ reportId: db.contentReport.rows[0].id }) });
  assert.equal(res.status, 403);
  const [other] = (await lists()).contentReports;
  assert.deepEqual(other.picture, { hidden: true, ready: true, canPutBack: true, canLook: false }, 'nor is that offered');

  await scene();
  await reportedInChat('c1', await sentPhoto('m1', { deletedAt: null }), 'Spam or scam');
  const offered = async () => (await lists()).items.map((item) => item.message.canLook);
  assert.deepEqual(await offered(), [true]);
  await dealInChat('lock');
  await undo(held().id);
  assert.deepEqual(await offered(), [false], 'nor is that');
  assert.equal((await chatLook(new Request('https://x/'), { params: Promise.resolve({ reportId: 'c1' }) })).status, 403);

  // It's back, and then someone reports it for something else.
  await scene();
  await inChat();
  await undo('h1');
  await reportedInChat('c2', row(db.chatMessage, 'm1'), 'Spam or scam', { reporterId: 'alfie' });
  assert.deepEqual(await offered(), [false], 'nor once it’s back');
  assert.equal((await chatLook(new Request('https://x/'), { params: Promise.resolve({ reportId: 'c2' }) })).status, 403);
});

test('the photo service can’t be reached: it stays locked, and can be tried again from the same page', async (t) => {
  const id = await profile();
  const { seen } = await offered(id);
  service.down = true;
  const res = await quietly(t, () => undo(id, { seen }));
  assert.deepEqual([res.status, res.json.error], [502, 'We couldn’t put it back just now, so it’s still locked. Try again in a few minutes.']);
  isLocked('it failed');
  assert.deepEqual([db.undoneLock.rows.length, db.contentReport.rows[0].status], [0, 'OPEN']);
  service.down = false;
  assert.equal((await undo(id, { seen })).status, 200);
  assert.equal(showing().length, 2, 'on their profile, and one public file');
});

test('cut off while it’s being added: still locked, and the next check tidies up', async () => {
  const id = await profile();
  const { seen } = await offered(id);
  const { $transaction } = db;
  let goOn;
  db.$transaction = (work) => new Promise((resolve) => (goOn = () => resolve($transaction(work))));
  const slow = undo(id, { seen });
  while (!goOn) await new Promise((resolve) => setTimeout(resolve, 5));
  Object.assign(db, { $transaction });
  assert.ok(held().lockedAt && held().returningAt);
  assert.equal(row(db.user, 'sam').avatarUrl, null);
  await finishHeldPictures(new Date(Date.now() + 10 * 60_000));
  assert.ok(held().lockedAt && !held().returningAt && !held().releasedAt);
  // It was only slow: too late now.
  goOn();
  assert.equal((await slow).status, 409);
  isLocked('that changed nothing');
  assert.equal((await undo(id)).status, 200, 'and it can be done again');
});

test('a new copy that couldn’t be taken away again goes at the next check', async (t) => {
  for (const kind of ['profile', 'group']) {
    await scene();
    const id = await KINDS[kind]();
    const { seen } = await offered(id);
    // The reference is saved while the copy is being added, and then the photo
    // service stops answering.
    const { $transaction } = db;
    db.$transaction = async (work) => {
      Object.assign(db, { $transaction });
      Object.assign(held(), { reportedAt: new Date(), reference: 'IWF-3', triedAt: new Date() });
      service.down = true;
      return $transaction(work);
    };
    assert.equal((await quietly(t, () => undo(id, { seen }))).status, 409, kind);
    service.down = false;
    const open = () => [...service.members.values()].filter((p) => p.kind === 'avatar' && p.memberRef === (kind === 'profile' ? 'sam' : 'room-g1')).length;
    assert.equal(open(), 1, `${kind}: it’s still there`);
    await finishHeldPictures(new Date(Date.now() + 10 * 60_000));
    assert.equal(open(), 0, `${kind}: and then it’s gone`);
    isLocked(kind);
    assert.ok(held().keptRef && service.members.has(held().keptRef.replace('pinstripe:', '')), `${kind}: the evidence stays`);
  }
});

// ---- on top of something else ----

test('another report about it is open: that one stays, and so does the photo until it’s dealt with', async () => {
  const words = 'It stays hidden until the other report about it is dealt with. Sam can post in the chats again.';
  await profile(PRIVACY, alfie);
  await profile();
  assert.equal((await offered()).after, words);
  assert.equal((await undo(held().id)).json.said, words);
  assert.deepEqual(showing(), []);
  assert.ok(!held().lockedAt && !held().releasedAt);
  assert.equal(row(db.user, 'sam').chatBannedAt, null);
  const { contentReports, locked: left } = await lists();
  assert.deepEqual([left.length, contentReports.map((r) => [r.reason, r.picture.canPutBack])], [0, [[PRIVACY, true]]]);
  assert.equal((await deal('dismiss', contentReports[0].id)).status, 200);
  assert.equal(showing().length, 2, 'back once that’s dealt with');
  assert.equal(db.undoneLock.rows[0].putBack, false);
});

test('the same in a chat', async () => {
  await inChat();
  await reportedInChat('c2', row(db.chatMessage, 'm1'), 'Spam or scam', { reporterId: 'alfie' });
  assert.match((await undo('h1')).json.said, /^It stays hidden until the other report about it is dealt with\. Sam can/);
  assert.deepEqual([showing(), held().lockedAt, held().releasedAt, held().hiddenIds], [[], null, null, ['m1']]);
  assert.deepEqual(db.chatReport.rows.map((r) => r.status), ['DISMISSED', 'OPEN']);
});

test('the same member had said something else first: that’s still to be dealt with', async () => {
  await profile(`${PRIVACY}: it’s my brother`);
  await profile(UNDER_18);
  await undo(held().id);
  assert.deepEqual(db.contentReport.rows.map((r) => [r.status, r.reason]), [['OPEN', `${PRIVACY}: it’s my brother`]]);
  assert.deepEqual(showing(), []);
});

test('an admin had removed it for good: it stays removed', async () => {
  const words = 'It stays hidden, because an admin removed it before. Sam can post in the chats again.';
  await profile(PRIVACY);
  await deal('remove', db.contentReport.rows[0].id);
  await send({ kind: 'member', targetId: 'sam', picture: FACE }, alfie);
  assert.ok(held().lockedAt && held().removedAt);
  assert.equal((await undo(held().id)).json.said, words);
  assert.deepEqual(showing(), []);
  assert.ok(held().removedAt && !held().lockedAt && !held().releasedAt);
});

test('nor does a chat photo an admin had removed come back, from now or from before that was noted', async () => {
  const message = await sentPhoto('m1', { deletedAt: null });
  await reportedInChat('c1', message, 'Spam or scam');
  await db.heldPhoto.create({ data: { id: 'h1', imageUrl: SENT, messageId: 'm1', hiddenIds: ['m1'], place: 'Community chat', senderId: 'sam', senderName: 'Sam Marlow', reporterName: 'Kit Marlow', reason: 'Spam or scam' } });
  await dealInChat('remove');
  assert.ok(held().removedAt, 'noted');
  for (const removedAt of [held().removedAt, null]) {
    Object.assign(held(), { lockedAt: LOCKED_AT, stoppedAt: LOCKED_AT, reason: UNDER_18, removedAt });
    row(db.user, 'sam').chatBannedAt = LOCKED_AT;
    assert.match((await undo('h1')).json.said, /^It stays hidden, because an admin removed it before\./);
    assert.deepEqual(showing(), []);
  }
});

test('they’ve added a new one since: that one stays, and the old one doesn’t show', async () => {
  await profile();
  await choseAnother('PROFILE', 'sam');
  service.addMember('av2', 'sam');
  Object.assign(row(db.user, 'sam'), { avatarUrl: 'https://cdn.example/avatars/av2.jpg', avatarPhotoId: 'av2' });
  const words = 'They’ve added a new one since, so this one won’t show. Sam can post in the chats again.';
  assert.equal((await offered()).after, words);
  assert.equal((await undo(held().id)).json.said, words);
  assert.equal(row(db.user, 'sam').avatarPhotoId, 'av2');
  assert.deepEqual([...service.members.keys()].sort(), ['av2', 'pic1', 'sent1']);
  assert.equal(db.undoneLock.rows[0].putBack, false);
});

test('a message its sender had deleted doesn’t come back', async () => {
  await inChat({ hiddenIds: ['m1'] });
  await sentPhoto('m2', { deletedAt: new Date('2026-12-20T20:00:00Z') });
  await undo('h1');
  assert.deepEqual(showing(), ['m1']);

  await scene();
  await inChat({ hiddenIds: [] });
  row(db.chatMessage, 'm1').deletedAt = new Date('2026-12-25T20:00:00Z');
  const words = 'It stays hidden, because it had been deleted from the chat. Sam can post in the chats again.';
  assert.equal((await offered()).after, words);
  assert.equal((await undo('h1')).json.said, words);
  assert.deepEqual(showing(), []);
});

test('from before deleting was noted: one its sender deleted after the photo was hidden doesn’t come back', async () => {
  await inChat({ stoppedAt: null, hiddenIds: ['m1', 'm2'] });
  await sentPhoto('m2', { deletedAt: new Date('2026-12-25T20:00:00Z') });
  await undo('h1');
  assert.deepEqual(showing(), ['m1']);
});

test('locked by an admin from the reports page: what that hid comes back', async () => {
  const message = await sentPhoto('m1', { deletedAt: null });
  await sentPhoto('m2', { deletedAt: null });
  await sentPhoto('m3', { deletedAt: new Date('2026-12-20T20:00:00Z') });
  await reportedInChat('c1', message, 'Spam or scam', { status: 'OPEN' });
  await dealInChat('lock');
  assert.deepEqual(showing(), []);
  db.chatReport.rows[0].status = 'DISMISSED';
  await undo(held().id);
  assert.deepEqual(showing(), ['m1', 'm2']);
});

// ---- who can post ----

test('they can post again only if this lock is what stopped them', async () => {
  const later = new Date('2026-12-25T09:00:00Z');
  const says = async (name, words, { banned = LOCKED_AT, more = {}, arrange = () => {} } = {}) => {
    await scene();
    await inChat(more);
    await arrange();
    row(db.user, 'sam').chatBannedAt = banned;
    const whole = `Everyone can see the photo again${words}`;
    assert.equal((await offered('h1')).after, whole, name);
    assert.equal((await undo('h1')).json.said, whole, name);
    assert.deepEqual(row(db.user, 'sam').chatBannedAt, words.includes('can post') ? null : banned, name);
  };
  await says('this one', ', and Sam can post in the chats again.');
  await says('an admin had before', '. Sam still can’t post in the chats, because an admin stopped them.', { banned: new Date('2026-12-01T20:00:00Z') });
  await says('an admin has since', '. Sam still can’t post in the chats, because an admin stopped them.', { banned: later });
  await says('an admin has let them already', '.', { banned: null });
  const another = (lockedAt, stoppedAt = lockedAt) => () => db.heldPhoto.create({ data: { id: 'h2', imageUrl: 'pinstripe:x', place: 'x', senderId: 'sam', senderName: 'Sam', reporterName: 'Kit', lockedAt, stoppedAt } });
  const earlier = new Date('2026-12-01T20:00:00Z');
  const STILL = '. Sam still can’t post in the chats, because another photo of theirs is locked.';
  await says('another is locked', STILL, { arrange: another(later) });
  await says('another was locked before, and an admin had let them post since', ', and Sam can post in the chats again.', { arrange: another(earlier) });
  await says('another was locked before, and someone said it again after they’d been let post', STILL, { arrange: another(earlier, later), banned: later });
  await says('from before it was noted, but at the same moment', ', and Sam can post in the chats again.', { more: { stoppedAt: null } });
  await says('from before it was noted, and it can’t be told', '. We can’t tell if this lock is what stopped Sam from posting, so they still can’t post in the chats. You can change that on their page.', { more: { stoppedAt: null }, banned: later });
});

test('an admin had stopped them, and then a picture that was hidden already is locked: it says an admin did', async () => {
  for (const lock of ['member', 'admin']) {
    await scene();
    const banned = new Date('2026-12-01T20:00:00Z');
    row(db.user, 'sam').chatBannedAt = banned;
    await profile(PRIVACY);
    if (lock === 'member') await profile(UNDER_18, alfie);
    else await deal('lock', db.contentReport.rows[0].id);
    assert.match((await offered()).after, /Sam still can’t post in the chats, because an admin stopped them\.$/, lock);
    assert.equal(row(db.user, 'sam').chatBannedAt, banned);
  }
});

test('two of their photos were locked: they can post once the second is undone, whichever comes first', async () => {
  for (const order of [[0, 1], [1, 0]]) {
    await scene();
    await profile();
    await group();
    assert.equal(db.heldPhoto.rows.length, 2);
    const ids = db.heldPhoto.rows.map((h) => h.id);
    assert.match((await undo(ids[order[0]])).json.said, /still can’t post in the chats, because another photo of theirs is locked\.$/);
    assert.ok(row(db.user, 'sam').chatBannedAt);
    assert.equal((await undo(ids[order[1]])).json.said, BOTH);
    assert.equal(row(db.user, 'sam').chatBannedAt, null);
  }
});

test('nobody we know added it: nothing about posting', async () => {
  row(db.chatRoom, 'g1').photoSetById = null;
  await group();
  assert.equal((await undo(held().id)).json.said, 'Everyone can see the photo again.');
});

// ---- after that ----

test('someone says it again after that: it’s locked again, and that can be a mistake too', async () => {
  for (const kind of ['profile', 'group']) {
    await scene();
    await undo(await KINDS[kind]());
    await KINDS[kind](UNDER_18, alfie);
    isLocked(kind);
    assert.deepEqual([held().stoppedAt, held().reporterName], [row(db.user, 'sam').chatBannedAt, 'Alfie Marlow']);
    assert.equal((await undo(held().id)).json.said, BOTH);
    assert.equal(db.undoneLock.rows.length, 2);
  }
});

test('an admin locks it again from another report', async () => {
  await inChat();
  await reportedInChat('c2', row(db.chatMessage, 'm1'), 'Spam or scam', { reporterId: 'alfie' });
  await undo('h1');
  assert.equal((await dealInChat('lock', 'c2')).status, 200);
  isLocked('again');
  assert.equal(held().stoppedAt, row(db.user, 'sam').chatBannedAt);
  assert.deepEqual((await offered('h1')).answers.map((each) => each.key), ['person'], 'it was the admin this time');
});

test('a reference is saved from a page left open after it was put back: it’s locked again, and kept', async () => {
  for (const [kind, lock] of Object.entries(KINDS)) {
    await scene();
    const id = await lock();
    await undo(id);
    assert.notDeepEqual(showing(), []);
    notices.length = 0;
    assert.equal((await save(id, 'IWF-7')).status, 200, kind);
    await settled();
    isLocked(kind);
    assert.deepEqual([held().reference, held().reportedById, Boolean(held().reportedAt)], ['IWF-7', 'boss', true]);
    assert.ok(kind === 'chat' || held().keptRef, 'a copy is kept');
    assert.ok(notices.some((n) => n.type === 'user_changed'));
    const listed = await locked(id);
    assert.deepEqual([listed.reference, listed.mistake], ['IWF-7', null]);
  }
});

// ---- reported again, once it's been put back ----

const ABOUT = { profile: { kind: 'member', targetId: 'sam', picture: FACE }, group: { kind: 'room', targetId: 'g1', picture: PICTURE } };
const NO_SEXUAL = `This one can’t be put back, because a report about it says “${SEXUAL}”.`;
const theReport = async () => (await lists()).contentReports[0];
// The statement that puts a chat photo back (releasePhoto in lib/heldPhotos.js).
const releasing = async (work, before = () => {}) => {
  const { $queryRaw } = db;
  db.$queryRaw = async (strings, ...values) => {
    if (!strings.join('').includes('released')) return $queryRaw(strings, ...values);
    before();
    const photo = row(db.heldPhoto, values[0]);
    if (photo.lockedAt || photo.releasedAt || (photo.unchecked && photo.saidSexual)) return [];
    Object.assign(photo, { releasedAt: new Date(), unchecked: false });
    return photo.hiddenIds.map((id) => Object.assign(row(db.chatMessage, id), { deletedAt: null })).map(({ id, roomId }) => ({ heldId: photo.id, id, roomId }));
  };
  try {
    return await work();
  } finally {
    Object.assign(db, { $queryRaw });
  }
};

test('reported again: nobody has looked at it, so it’s hidden until an admin decides, as it was the first time', async () => {
  for (const [kind, about] of Object.entries(ABOUT)) {
    await scene();
    await undo(await KINDS[kind]());
    alerts.length = 0;
    // How they behave isn't about their picture.
    assert.equal((await send({ ...about, reason: 'Harassment or bullying' }, alfie)).json.hidden, false, kind);
    assert.equal(showing().length, 2, `${kind}: it still shows`);
    db.contentReport.rows.pop();

    const res = await send({ ...about, reason: `${PRIVACY}: that’s me` }, alfie);
    assert.deepEqual([res.status, res.json.hidden], [200, true], kind);
    assert.deepEqual([showing(), held().lockedAt, held().releasedAt], [[], null, null], kind);
    assert.deepEqual([row(db.user, 'sam').chatBannedAt, await stoppedFromPictures('sam'), await locked()], [null, false, undefined], `${kind}: it isn’t a lock`);
    assert.deepEqual([held().reporterName, held().reason], ['Alfie Marlow', `${PRIVACY}: that’s me`]);
    assert.match(alerts.at(-1).body, /Someone’s privacy.*hidden/);
    const { id, picture } = await theReport();
    assert.deepEqual([picture.hidden, picture.ready, picture.canPutBack, picture.canLook], [true, true, true, false], `${kind}: admins decide without looking`);
    assert.notEqual((await asAdmin(look, { method: 'GET', params: { reportId: id } })).status, 200);

    // An admin puts it back: after that it's like any other.
    assert.equal((await deal('dismiss', id)).status, 200);
    assert.equal(showing().length, 2, kind);
    for (const reason of [PRIVACY, SEXUAL]) assert.equal((await send({ ...about, reason })).json.hidden ?? false, false, `${kind}, ${reason}: it stays up`);
    assert.equal(showing().length, 2, kind);
  }
});

test('reported again: it can be removed for good or locked instead', async () => {
  for (const [kind, about] of Object.entries(ABOUT)) {
    for (const action of ['remove', 'lock']) {
      await scene();
      await undo(await KINDS[kind]());
      await send({ ...about, reason: PRIVACY }, alfie);
      assert.equal((await deal(action, (await theReport()).id)).status, 200, `${kind}, ${action}`);
      assert.deepEqual(showing(), [], `${kind}, ${action}`);
      if (action === 'remove') assert.ok(held().removedAt && !held().lockedAt, kind);
      else isLocked(kind);
    }
    // Or a member says under 18.
    await scene();
    await undo(await KINDS[kind]());
    await send({ ...about, reason: PRIVACY }, alfie);
    await send(about, alfie);
    isLocked(kind);
    assert.match((await offered()).after, /^It stays hidden until the other report/);
  }
});

test('reported again as sexual: it can’t be put back at all, and the server checks', async () => {
  for (const [kind, about] of Object.entries(ABOUT)) {
    for (const reasons of [[SEXUAL], [PRIVACY, SEXUAL], [SEXUAL, PRIVACY]]) {
      const name = `${kind}, ${reasons.join(', then ')}`;
      await scene();
      await undo(await KINDS[kind]());
      for (const [i, reason] of reasons.entries()) await send({ ...about, reason }, [alfie, kit][i]);
      for (const { id, picture } of (await lists()).contentReports) {
        assert.deepEqual([picture.hidden, picture.canPutBack, picture.why], [true, false, NO_SEXUAL], name);
        const res = await deal('dismiss', id);
        assert.deepEqual([res.status, res.json.error], [409, NO_SEXUAL], name);
      }
      assert.deepEqual(showing(), [], name);
      assert.ok(db.contentReport.rows.some((r) => r.status === 'OPEN'), name);
      assert.equal((await deal('remove', (await theReport()).id)).status, 200, `${name}: it can still be removed for good`);
    }
  }
});

test('sexual once it’s been unlocked but stays hidden: it can’t be put back either', async () => {
  await profile(PRIVACY);
  await profile(UNDER_18, alfie);
  assert.match((await undo(held().id)).json.said, /^It stays hidden until the other report/);
  assert.equal((await theReport()).picture.canPutBack, true);
  await send({ kind: 'member', targetId: 'sam', picture: FACE, reason: SEXUAL }, alfie);
  const { id, picture } = await theReport();
  assert.equal(picture.canPutBack, false);
  assert.equal((await deal('dismiss', id)).status, 409);
  assert.deepEqual(showing(), []);
});

test('one that was never locked can be put back after a sexual report, as before', async () => {
  await profile(SEXUAL);
  assert.equal((await theReport()).picture.canPutBack, true);
  assert.equal((await deal('dismiss', (await theReport()).id)).status, 200);
  assert.equal(showing().length, 2);
});

test('a chat photo that’s been reported again: the same, on both report pages', async () => {
  const again = async (reason) => {
    await scene();
    await undo(await inChat());
    // What the chat server does then (its own tests have that).
    await reportedInChat('c2', row(db.chatMessage, 'm1'), reason, { reporterId: 'alfie', reporter: alfie });
    Object.assign(row(db.chatMessage, 'm1'), { deletedAt: new Date(), user: sam });
    Object.assign(held(), { releasedAt: null, saidSexual: reason === SEXUAL });
    return (await lists()).items[0].message;
  };
  let message = await again('Spam or scam');
  assert.deepEqual([message.canLook, message.canPutBack, message.why], [false, true, undefined]);
  assert.equal((await releasing(() => dealInChat('dismiss', 'c2'))).status, 200);
  assert.deepEqual([showing(), held().unchecked], [['m1'], false]);

  message = await again(SEXUAL);
  assert.deepEqual([message.canLook, message.canPutBack, message.why], [false, false, NO_SEXUAL]);
  const res = await releasing(() => dealInChat('dismiss', 'c2'));
  assert.deepEqual([res.status, res.json.error], [409, NO_SEXUAL]);
  assert.deepEqual([showing(), row(db.chatReport, 'c2').status], [[], 'OPEN']);
  assert.equal((await dealInChat('remove', 'c2')).status, 200);
  assert.deepEqual(showing(), []);

  // What it was hidden for says so, whatever has happened to the report.
  await again('Spam or scam');
  held().reason = SEXUAL;
  assert.equal((await releasing(() => dealInChat('dismiss', 'c2'))).status, 409);
  // A report that comes as it's put back is still there for an admin to see.
  await again('Spam or scam');
  assert.equal((await releasing(() => dealInChat('dismiss', 'c2'), () => reportedInChat('c3', row(db.chatMessage, 'm1'), SEXUAL, { reporterId: 'kit', reporter: kit }))).status, 200);
  assert.deepEqual(['c2', 'c3'].map((id) => row(db.chatReport, id).status), ['DISMISSED', 'OPEN']);
  await again('Spam or scam');
  assert.equal((await releasing(() => dealInChat('dismiss', 'c2'), () => (row(db.chatReport, 'c2').reason = 'Hate or abuse'))).status, 200);
  assert.equal(row(db.chatReport, 'c2').status, 'OPEN', 'nor one they’ve added to');
  // It's only just been said, as an admin puts it back.
  await again('Spam or scam');
  const justThen = await releasing(() => dealInChat('dismiss', 'c2'), () => Object.assign(held(), { saidSexual: true }));
  assert.deepEqual([justThen.status, justThen.json.error, showing()], [409, NO_SEXUAL, []]);
});

// ---- at the same moment ----

const together = (first, second, check, arrange) => atOnce({ db, first, second, check, arrange });

test('one admin saves the reference as another puts it back: the reference wins, whatever the order', async (t) => {
  t.mock.method(console, 'error', () => {});
  for (const [kind, lock] of Object.entries(KINDS)) {
    const arrange = async () => {
      await scene();
      const id = await lock();
      return { id, seen: (await offered(id)).seen };
    };
    const putBack = ({ id, seen }) => undo(id, { seen });
    const saveIt = ({ id }) => save(id, 'IWF-9');
    const check = (saved) => async ({ first, second, step }) => {
      await settled();
      const name = `${kind}, ${step}`;
      assert.equal((saved === 'first' ? first : second).status, 200, `${name}: it’s saved`);
      isLocked(name);
      assert.equal(held().reference, 'IWF-9', name);
      assert.ok(held().reportedAt, name);
      assert.equal(await offered(), null, name);
      await finishHeldPictures(new Date(Date.now() + 10 * 60_000));
      isLocked(`${name}, after the next check`);
      assert.ok(kind === 'chat' || held().keptRef, `${name}: a copy is kept`);
    };
    // (Saving it is one transaction, so there's little to come between there.)
    assert.ok((await together(putBack, saveIt, check('second'), arrange)) > 10, kind);
    await together(saveIt, putBack, check('first'), arrange);
  }
});

test('someone says under 18 just as it’s put back: it ends up locked, whatever the order', async (t) => {
  t.mock.method(console, 'error', () => {});
  for (const kind of ['profile', 'group']) {
    const arrange = async () => {
      await scene();
      const id = await KINDS[kind]();
      return { id, seen: (await offered(id)).seen };
    };
    const putBack = ({ id, seen }) => undo(id, { seen });
    const say = () => send(kind === 'profile' ? { kind: 'member', targetId: 'sam', picture: FACE } : { kind: 'room', targetId: 'g1', picture: PICTURE }, alfie);
    const check = async ({ step }) => {
      await settled();
      isLocked(`${kind}, ${step}`);
      assert.ok(db.contentReport.rows.some((r) => r.status === 'OPEN' && r.heldPhotoId === held().id), `${kind}, ${step}: and there’s a report with it`);
    };
    await together(putBack, say, check, arrange);
    await together(say, putBack, check, arrange);
  }
});

test('an admin locks it just as another puts it back: it ends up locked', async (t) => {
  t.mock.method(console, 'error', () => {});
  const inAChat = async () => {
    await scene();
    await inChat();
    await reportedInChat('c2', row(db.chatMessage, 'm1'), 'Spam or scam', { reporterId: 'alfie' });
    return { id: 'h1', seen: (await offered('h1')).seen };
  };
  const onAProfile = async () => {
    await scene();
    await profile(PRIVACY, alfie);
    const id = await profile();
    return { id, seen: (await offered(id)).seen, other: db.contentReport.rows[0].id };
  };
  const putBack = ({ id, seen }) => undo(id, { seen });
  for (const [arrange, lockIt] of [[inAChat, () => dealInChat('lock', 'c2')], [onAProfile, ({ other }) => deal('lock', other)]]) {
    const check = async ({ step }) => {
      await settled();
      isLocked(`${arrange.name}, ${step}`);
    };
    await together(putBack, lockIt, check, arrange);
    await together(lockIt, putBack, check, arrange);
  }
});

test('its sender deletes the message just as it’s put back: it’s gone, whatever the order', async () => {
  const arrange = async () => {
    await scene();
    await inChat();
    return { seen: (await offered('h1')).seen };
  };
  const putBack = ({ seen }) => undo('h1', { seen });
  // As the chat server does it (softDelete).
  const deleteIt = async () => {
    held().hiddenIds = held().hiddenIds.filter((id) => id !== 'm1');
    row(db.chatMessage, 'm1').deletedAt = new Date();
    return true;
  };
  await together(putBack, deleteIt, ({ step }) => assert.deepEqual(showing(), [], String(step)), arrange);
});

test('someone picks sexual just as it’s put back: it isn’t', async (t) => {
  t.mock.method(console, 'error', () => {});
  for (const kind of ['profile', 'group']) {
    const arrange = async () => {
      await scene();
      const id = await KINDS[kind]();
      return { id, seen: (await offered(id)).seen };
    };
    const putBack = ({ id, seen }) => undo(id, { seen });
    const say = () => send({ ...(kind === 'profile' ? { kind: 'member', targetId: 'sam', picture: FACE } : { kind: 'room', targetId: 'g1', picture: PICTURE }), reason: SEXUAL }, alfie);
    const check = (order) => async ({ step, ...answers }) => {
      await settled();
      const name = `${kind}, ${order} first, ${step}`;
      const said = answers[order === 'say' ? 'first' : 'second'];
      const report = db.contentReport.rows.find((r) => r.reason === SEXUAL);
      assert.deepEqual([report?.status, report?.heldPhotoId], ['OPEN', held().id], `${name}: it’s with the photo`);
      assert.deepEqual([said.status, said.json.hidden], [200, !held().releasedAt], `${name}: they’re told how it is`);
      if (held().lockedAt) isLocked(name);
    };
    await together(putBack, say, check('putBack'), arrange);
    await together(say, putBack, check('say'), arrange);
  }
});

test('the member who said it says something again just as it’s put back: that’s never lost', async (t) => {
  t.mock.method(console, 'error', () => {});
  for (const reason of [`${UNDER_18}: she’s 15`, `${SEXUAL}: a note`, `${PRIVACY}: that’s me`]) {
    const arrange = async () => {
      await scene();
      const id = await profile();
      const { seen } = await offered(id);
      alerts.length = 0;
      return { id, seen };
    };
    const putBack = ({ id, seen }) => undo(id, { seen });
    const say = () => send({ kind: 'member', targetId: 'sam', picture: FACE, reason });
    const check = (order) => async ({ step, ...answers }) => {
      await settled();
      const name = `${reason}, ${order} first, ${step}`;
      const said = answers[order === 'say' ? 'first' : 'second'];
      if (held().lockedAt && said.status === 409) return assert.ok(isUnder18(reason) && db.contentReport.rows[0].status === 'OPEN', `${name}: only if they’d said so, and it’s still open`);
      assert.deepEqual([said.status, alerts.length], [200, 1], `${name}: the team hears of it`);
      assert.equal(said.json.hidden, !held().releasedAt, `${name}: they’re told how it is`);
      assert.ok(db.contentReport.rows.some((r) => r.status === 'OPEN' && r.heldPhotoId === held().id && r.reason.includes(reason)), `${name}: it’s there to deal with`);
      if (isUnder18(reason)) isLocked(name);
    };
    await together(putBack, say, check('putBack'), arrange);
    await together(say, putBack, check('say'), arrange);
  }
});

test('the same member says something else in the chat once the server has read what they said: it isn’t put back', async () => {
  const reason = `${UNDER_18}. Reported after that: ${PRIVACY}: that’s me`;
  const id = await inChat();
  const { seen } = await offered(id);
  const { $transaction } = db;
  const { findMany } = db.chatReport;
  const report = row(db.chatReport, 'c1');
  // The chat server saves it just after it's read. A transaction that fails
  // changes nothing.
  db.$transaction = async (work) => {
    db.chatReport.findMany = async (query) => {
      const found = structuredClone(await findMany(query));
      report.reason = reason;
      return found;
    };
    const tables = [db.heldPhoto, db.chatMessage, db.user, db.undoneLock].map(({ rows }) => [rows, rows.map((each) => ({ ...each }))]);
    try {
      return await $transaction(work);
    } catch (error) {
      for (const [rows, before] of tables) rows.splice(0, rows.length, ...before);
      throw error;
    }
  };
  try {
    const res = await undo(id, { seen });
    assert.equal(res.status, 409);
    assert.match(res.json.error, CHANGED);
  } finally {
    Object.assign(db, { $transaction });
    Object.assign(db.chatReport, { findMany });
  }
  isLocked('refused');
  assert.deepEqual([report.status, report.reason, db.undoneLock.rows.length], ['OPEN', reason, 0]);
  assert.equal((await undo(id)).json.said.startsWith('It stays hidden until'), true, 'and once they’ve read it, that’s still to be dealt with');
  assert.deepEqual([report.status, report.reason], ['OPEN', `${PRIVACY}: that’s me`]);
});

test('a member adds to their report just as an admin deals with it: that’s never lost', async (t) => {
  t.mock.method(console, 'error', () => {});
  const say = () => send({ kind: 'member', targetId: 'sam', picture: FACE, reason: `${SEXUAL}: a note` });
  const dismiss = ({ id }) => deal('dismiss', id);
  const arrange = async () => {
    await scene();
    await profile(PRIVACY);
    alerts.length = 0;
    return { id: db.contentReport.rows[0].id };
  };
  const check = async ({ step, first, second, scene: { id } }) => {
    await settled();
    const said = first.json.reported ? first : second;
    assert.equal(said.status, 200, String(step));
    const wasRead = row(db.contentReport, id).status !== 'OPEN' && row(db.contentReport, id).reason.includes(SEXUAL);
    assert.ok(wasRead || db.contentReport.rows.some((r) => r.status === 'OPEN' && r.reason.includes(`${SEXUAL}: a note`)), `${step}: it’s there to deal with`);
  };
  await together(say, dismiss, check, arrange);
  await together(dismiss, say, check, arrange);
});

test('the authorities’ reference is saved just as the same member adds something: it’s locked for good, and nothing is left that can’t be dealt with', async (t) => {
  t.mock.method(console, 'error', () => {});
  const say = () => send({ kind: 'member', targetId: 'sam', picture: FACE, reason: PRIVACY });
  const reference = ({ id }) => save(id);
  const arrange = async () => {
    await scene();
    const id = await profile();
    alerts.length = 0;
    return { id };
  };
  const check = async ({ step }) => {
    await settled();
    isLocked(String(step));
    assert.ok(held().reportedAt, String(step));
    assert.equal(db.contentReport.rows.find((r) => isUnder18(r.reason)).status, 'ACTIONED', String(step));
    for (const { id } of db.contentReport.rows.filter((r) => r.status === 'OPEN')) {
      assert.ok(JSON.stringify(await lists()).includes(id), `${step}: it’s on the page`);
      assert.equal((await deal('resolve', id)).status, 200, `${step}: and can be closed`);
      isLocked(String(step));
    }
  };
  await together(say, reference, check, arrange);
  await together(reference, say, check, arrange);
});

test('reported for something else just as it’s put back after a mistake: it ends up hidden, whatever the order', async (t) => {
  t.mock.method(console, 'error', () => {});
  for (const [kind, about] of Object.entries(ABOUT)) {
    for (const reason of [PRIVACY, SEXUAL]) {
      const arrange = async () => {
        await scene();
        const id = await KINDS[kind]();
        return { id, seen: (await offered(id)).seen };
      };
      const putBack = ({ id, seen }) => undo(id, { seen });
      const say = () => send({ ...about, reason }, alfie);
      const check = (order) => async ({ step, first, second }) => {
        const name = `${kind}, ${reason}, ${order} first, ${step}`;
        await settled();
        const said = order === 'say' ? first : second;
        assert.deepEqual([said.status, said.json.hidden], [200, true], name);
        await finishHeldPictures(new Date(Date.now() + 10 * 60_000));
        assert.deepEqual(showing(), [], name);
        assert.ok(db.contentReport.rows.some((r) => r.status === 'OPEN' && r.heldPhotoId === held().id && r.reason === reason), `${name}: it’s there to deal with`);
      };
      await together(putBack, say, check('putBack'), arrange);
      await together(say, putBack, check('say'), arrange);
    }
  }
});

test('reported again as sexual just as an admin puts it back: only if that was first', async (t) => {
  t.mock.method(console, 'error', () => {});
  const arrange = async () => {
    await scene();
    await undo(await profile());
    await send({ ...ABOUT.profile, reason: PRIVACY }, alfie);
    return { id: (await theReport()).id };
  };
  const putBack = ({ id }) => deal('dismiss', id);
  const seen = new Set();
  const check = (order, who) => async ({ step, first, second }) => {
    await settled();
    const [said, back] = order === 'say' ? [first, second] : [second, first];
    const name = `${order} first, ${who.id}, ${step}`;
    assert.equal(said.status, 200, name);
    await finishHeldPictures(new Date(Date.now() + 10 * 60_000));
    assert.equal(showing().length, back.status === 200 ? 2 : 0, `${name}: ${back.status}`);
    if (back.status !== 200) assert.equal(back.json.error, NO_SEXUAL, name);
    assert.equal(said.json.hidden, back.status !== 200, `${name}: they’re told how it is`);
    assert.ok(db.contentReport.rows.some((r) => r.status === 'OPEN' && r.reason.includes(SEXUAL)), `${name}: an admin still sees that report`);
    seen.add(back.status);
  };
  // Someone else, or the one who'd said something else before.
  for (const who of [kit, alfie]) {
    const say = () => send({ ...ABOUT.profile, reason: SEXUAL }, who);
    await together(putBack, say, check('putBack', who), arrange);
    await together(say, putBack, check('say', who), arrange);
  }
  assert.deepEqual([...seen].sort(), [200, 409]);
});

test('under 18 just as an admin puts a hidden one back: it’s known that this is what stopped them', async (t) => {
  t.mock.method(console, 'error', () => {});
  const arrange = async () => {
    await scene();
    await profile(PRIVACY);
    return { id: db.contentReport.rows[0].id };
  };
  const say = () => send({ kind: 'member', targetId: 'sam', picture: FACE }, alfie);
  const dismiss = async ({ id }) => {
    await new Promise((resolve) => setTimeout(resolve, 3)); // so the times differ
    return deal('dismiss', id);
  };
  const check = async ({ step }) => {
    await settled();
    assert.ok(held().lockedAt, String(step));
    assert.equal(Number(held().stoppedAt), Number(row(db.user, 'sam').chatBannedAt), String(step));
  };
  await together(say, dismiss, check, arrange);
  await together(dismiss, say, check, arrange);
});

test('it takes minutes to add, and the check that tidies up looks just then: the photo that’s back stays', async (t) => {
  t.mock.method(console, 'error', () => {});
  const id = await profile();
  const { seen } = await offered(id);
  const { findMany } = db.heldPhoto;
  const { $transaction } = db;
  let checking = null;
  // The check reads the record just before it's back, and goes on just after.
  db.$transaction = async (work) => {
    let goOn;
    const isBack = new Promise((resolve) => (goOn = resolve));
    const hasRead = new Promise((resolve) => {
      db.heldPhoto.findMany = async (...args) => {
        const rows = await findMany(...args);
        resolve();
        await isBack;
        return rows;
      };
    });
    checking = finishHeldPictures(new Date(Date.now() + 3 * 60_000));
    await hasRead;
    Object.assign(db.heldPhoto, { findMany });
    Object.assign(db, { $transaction });
    const done = await $transaction(work);
    goOn();
    await checking;
    return done;
  };
  assert.equal((await undo(id, { seen })).status, 200);
  await checking;
  await finishHeldPictures(new Date(Date.now() + 30 * 60_000));
  assert.equal(showing().length, 2, 'on their profile, and one public file');
  assert.ok(service.members.has(row(db.user, 'sam').avatarPhotoId));
});

test('locked again just as it’s shown: every open chat ends up without it', async () => {
  const arrange = async () => {
    await scene();
    const id = await group();
    const mistake = await offered(id);
    notices.length = 0;
    return { id, seen: mistake.seen };
  };
  await together(
    ({ id, seen }) => undo(id, { seen }),
    ({ id }) => save(id, 'IWF-4'),
    async ({ step }) => {
      await settled();
      const last = notices.filter((n) => n.type === 'room_changed').at(-1);
      assert.equal(last?.photoUrl ?? null, null, String(step));
    },
    arrange
  );
  // And link cards without a profile photo.
  const card = async () => {
    await scene();
    await db.linkPreview.create({ data: { url: 'https://x/sam', imageUrl: FACE } });
    const id = await profile();
    return { id, seen: (await offered(id)).seen };
  };
  await together(
    ({ id, seen }) => undo(id, { seen }),
    ({ id }) => save(id, 'IWF-5'),
    async ({ step }) => {
      await settled();
      assert.equal(db.linkPreview.rows[0].imageUrl, null, `card, ${step}`);
    },
    card
  );
});

test('two admins put it back at the same moment: it’s back once, and noted once', async (t) => {
  t.mock.method(console, 'error', () => {});
  for (const [kind, lock] of Object.entries(KINDS)) {
    const arrange = async () => {
      await scene();
      const id = await lock();
      return { id, seen: (await offered(id)).seen };
    };
    const putBack = ({ id, seen }) => undo(id, { seen });
    await together(putBack, putBack, async ({ first, second, step }) => {
      await settled();
      assert.deepEqual([first.status, second.status].sort(), [200, 409], `${kind}, ${step}`);
      assert.equal(db.undoneLock.rows.length, 1);
      assert.equal(showing().length, kind === 'chat' ? 1 : 2, `${kind}, ${step}: ${showing()}`);
    }, arrange);
  }
});

test('two photos of theirs are put back at the same moment: they can post', async () => {
  const arrange = async () => {
    await scene();
    await profile();
    await group();
    const all = (await lists()).locked;
    return db.heldPhoto.rows.map((h) => ({ id: h.id, seen: all.find((p) => p.id === h.id).mistake.seen }));
  };
  // Each saw that the other was locked, so one of them has to look again.
  const both = async ([a, b]) => [await undo(a.id, { seen: a.seen }), await undo(b.id)];
  await together(([a]) => undo(a.id, { seen: a.seen }), ([, b]) => undo(b.id, { seen: b.seen }), async ({ scene: [a, b], step }) => {
    await settled();
    for (const { id } of [a, b]) if (row(db.heldPhoto, id).lockedAt) assert.equal((await undo(id)).status, 200, String(step));
    assert.equal(row(db.user, 'sam').chatBannedAt, null, String(step));
  }, arrange);
  await arrange().then(both);
  assert.equal(row(db.user, 'sam').chatBannedAt, null);
});

test('another photo of theirs is locked just as they’re let back in: they stay stopped', async () => {
  const arrange = async () => {
    await scene();
    const id = await profile();
    return { id, seen: (await offered(id)).seen };
  };
  await together(({ id, seen }) => undo(id, { seen }), () => send({ kind: 'room', targetId: 'g1' }, alfie), async ({ step }) => {
    await settled();
    assert.ok(row(db.heldPhoto, db.heldPhoto.rows[1].id).lockedAt, String(step));
    assert.ok(row(db.user, 'sam').chatBannedAt, `${step}: still stopped`);
    assert.equal(await stoppedFromPictures('sam'), true, String(step));
  }, arrange);
});
