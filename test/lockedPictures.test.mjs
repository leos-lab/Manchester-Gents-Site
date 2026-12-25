// A gallery photo, profile photo or group picture reported as "Someone may be
// under 18", through the real routes: hidden everywhere at once, kept, and never
// open to anyone (lib/lockedPictures.js).
import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { alerts, appToken, call, cookie, db, load, mail, notices, reset } from './helpers/site.mjs';
import { photoService } from './helpers/photoService.mjs';

const report = (await load('app/api/v1/reports/route.js')).POST;
const act = (await load('app/api/v1/admin/content-reports/[reportId]/route.js')).POST;
const reportsPage = (await load('app/api/v1/admin/reports/route.js')).GET;
const mark = (await load('app/api/admin/held-photos/[id]/route.js')).POST;
const memberPhoto = (await load('app/api/member-photos/[photoId]/route.js')).GET;
const avatar = await load('app/api/v1/me/avatar/route.js');
const fromReference = (await load('app/api/v1/me/avatar/from-reference/route.js')).POST;
const roomPicture = (await load('app/api/v1/chat/rooms/[roomId]/photo/route.js')).POST;
const setCover = (await load('app/api/events/[eventId]/cover/route.js')).PATCH;
const setSharing = (await load('app/api/events/[eventId]/og/route.js')).PATCH;
const adminMember = (await load('app/api/v1/admin/members/[userId]/route.js')).GET;
const { getHomeContent, saveHomeContent } = await load('lib/homeContent.js');
const { finishLockedPictures } = await load('lib/lockedPictures.js');
const { keepHeldPhotos, openReports } = await load('lib/heldPhotos.js');
const { cachedGalleryJson } = await load('lib/pinstripeFetch.js');
const { deleteAllMemberPhotos } = await load('lib/pinstripeMedia.js');
const reminders = (await load('app/api/internal/report-reminders/route.js')).POST;
const { settled } = await load('lib/analytics/afterReply.js');
const { UNDER_18 } = await load('lib/reportReasons.js');

Object.assign(process.env, { PINSTRIPE_MANAGEMENT_TOKEN: 'made-up', PINSTRIPE_API_URL: 'https://photos.example' });

const PHOTO = 'cmgalleryphoto1';
const DIRECT = `https://photos.example/api/photos/${PHOTO}/file?v=medium&f=webp`;
const CDN = `https://cdn.example/photos/${PHOTO}/medium.webp`;
const OTHER = 'https://cdn.example/photos/cmgalleryphoto2/medium.webp';
const FACE = 'https://cdn.example/avatars/av1.jpg';

let service;
let kit;
let sam;
let boss;
const send = async (body, user = kit) => call(report, { body: { reason: UNDER_18, ...body }, token: await appToken(user) });
const asAdmin = async (handler, options) => call(handler, { token: await appToken(boss), ...options });
const lists = async () => (await asAdmin(reportsPage, { method: 'GET' })).json;
const held = () => db.heldPhoto.rows[0];
const row = (table, id) => table.rows.find((each) => each.id === id);
// The photo service answers nothing until the function this returns is called.
const slow = () => {
  let answer;
  service.slow = new Promise((resolve) => (answer = resolve));
  return answer;
};
const until = async (done) => {
  for (let i = 0; i < 200 && !done(); i += 1) await new Promise((resolve) => setTimeout(resolve, 5));
  assert.ok(done(), 'it never happened');
};
const quietly = async (t, work) => {
  t.mock.method(console, 'error', () => {});
  return work();
};

beforeEach(async () => {
  reset();
  service = photoService();
  globalThis.fetch = service.fetch;
  process.env.REPORTS_EMAIL = 'reports@example.com';
  const member = (id, firstName, more) => db.user.create({ data: { id, firstName, lastName: 'Marlow', email: `${id}@example.com`, instagramHandle: id, emailVerifiedAt: new Date(), betaApprovedAt: new Date(), chatBannedAt: null, avatarUrl: null, avatarPhotoId: null, ...more } });
  kit = await member('kit', 'Kit');
  sam = await member('sam', 'Sam', { avatarUrl: FACE, avatarPhotoId: 'av1' });
  boss = await member('boss', 'Graham', { role: 'ADMIN' });
  cookie.admin = { user: { id: 'boss', name: 'Graham Marlow', role: 'ADMIN' } };
  service.addMember('av1', 'sam');
  service.addGallery(PHOTO, { uploaderName: 'Alfie at the bar' });
  await db.event.create({ data: { id: 'winter', slug: 'winter', title: 'Winter Social', coverImageUrl: DIRECT, coverFocus: { x: 1, y: 2 }, featuredPhotoIds: ['cmgalleryphoto2', PHOTO] } });
  await db.event.create({ data: { id: 'spring', slug: 'spring', title: 'Spring Social', coverImageUrl: OTHER, coverFocus: null, featuredPhotoIds: [] } });
});

// ---- a gallery photo ----

test('a gallery photo: gone from the gallery, and kept', async () => {
  const res = await send({ kind: 'photo', targetId: PHOTO, eventId: 'winter', reason: `${UNDER_18}: looks 15` });
  assert.equal(res.status, 200);
  assert.equal(res.json.hidden, true);
  assert.equal(service.gallery.get(PHOTO).status, 'deleted', 'the service stops showing it and keeps the file');
  const h = held();
  assert.deepEqual([h.kind, h.imageUrl, h.targetId], ['GALLERY', `gallery:${PHOTO}`, PHOTO]);
  assert.match(h.place, /Winter Social/);
  assert.equal(h.senderName, 'Alfie at the bar');
  assert.equal(h.senderId, null, 'the name is only what was typed: nobody is accused');
  assert.equal(new Date(h.sentAt).toISOString(), '2026-12-01T20:00:00.000Z');
  assert.deepEqual([h.reporterId, h.reporterName], ['kit', 'Kit Marlow']);
  assert.ok(h.lockedAt && h.hiddenAt);
  assert.ok(db.user.rows.every((u) => !u.chatBannedAt), 'nobody is stopped from posting');
});

test('a gallery photo: gone from covers, featured photos, the home page and link cards', async () => {
  const picture = (id, src) => ({ id, src, srcSet: `${src} 1080w` });
  await saveHomeContent({ headline: 'Hello', heroPhoto: picture(PHOTO, DIRECT), showcase: [picture('cmgalleryphoto2', OTHER), picture(PHOTO, CDN)], eveningPhoto: picture(PHOTO, CDN) });
  await db.linkPreview.create({ data: { id: 'l1', url: 'https://x/events/winter', kind: 'night', title: 'Winter', imageUrl: CDN } });
  await db.linkPreview.create({ data: { id: 'l2', url: 'https://x/events/spring', kind: 'night', title: 'Spring', imageUrl: OTHER } });
  await send({ kind: 'photo', targetId: PHOTO, eventId: 'winter' });
  assert.equal(row(db.event, 'winter').coverImageUrl, null);
  assert.deepEqual(row(db.event, 'winter').featuredPhotoIds, ['cmgalleryphoto2']);
  assert.equal(row(db.event, 'spring').coverImageUrl, OTHER, 'other covers stay');
  const home = await getHomeContent();
  assert.deepEqual([home.heroPhoto, home.eveningPhoto, home.showcase.map((p) => p.id)], [null, null, ['cmgalleryphoto2']]);
  assert.equal(home.headline, 'Hello');
  assert.deepEqual(db.linkPreview.rows.map((l) => l.imageUrl), [null, OTHER]);
});

test('a link card for another photo stays, however alike their ids', async () => {
  const alike = CDN.replace(PHOTO, `${PHOTO}0`);
  await db.linkPreview.create({ data: { id: 'l1', url: 'https://x/events/spring', kind: 'night', title: 'Spring', imageUrl: alike } });
  await send({ kind: 'photo', targetId: PHOTO, eventId: 'winter' });
  assert.equal(db.linkPreview.rows[0].imageUrl, alike);
});

test('the photo service is slow: the report is in and the team told without waiting for it', async () => {
  for (const what of [{ kind: 'photo', targetId: PHOTO, eventId: 'winter' }, { kind: 'member', targetId: 'sam' }]) {
    alerts.length = 0;
    const answer = slow();
    const sent = send(what);
    await until(() => db.contentReport.rows.some((r) => r.targetId === what.targetId));
    if (what.kind === 'member') {
      await until(() => alerts.length && row(db.user, 'sam').avatarUrl === null);
      assert.equal(db.heldPhoto.rows.find((h) => h.targetId === 'sam').hiddenAt ?? null, null);
    }
    answer();
    assert.equal((await sent).json.hidden, true);
  }
  await settled();
  assert.ok(db.heldPhoto.rows.every((h) => h.hiddenAt));
});

test('report reminders don’t wait for the photo service', async (t) => {
  process.env.LINK_PREVIEW_SECRET = 'made-up';
  service.down = true;
  await quietly(t, () => send({ kind: 'member', targetId: 'sam' }));
  service.down = false;
  held().lockedAt = new Date(Date.now() - 600_000);
  const answer = slow();
  const res = await reminders(new Request('https://x/', { method: 'POST', headers: { Authorization: 'Bearer made-up' } }));
  assert.equal(res.status, 200);
  assert.equal(held().hiddenAt, null);
  answer();
  await settled();
  assert.ok(held().hiddenAt, 'and it’s still finished');
});

test('a night’s chat that showed the photo as its picture is told', async () => {
  await db.chatRoom.create({ data: { id: 'evt_winter', kind: 'EVENT', eventId: 'winter', title: null } });
  await send({ kind: 'photo', targetId: PHOTO, eventId: 'winter' });
  assert.deepEqual(notices, [{ type: 'room_changed', roomId: 'evt_winter', photoUrl: null }]);
});

test('a page open since before can’t put the photo back', async () => {
  await send({ kind: 'photo', targetId: PHOTO, eventId: 'winter' });
  const change = (handler, body) => call(handler, { method: 'PATCH', body, params: { eventId: 'spring' } });
  assert.equal((await change(setCover, { coverImageUrl: CDN })).status, 409);
  assert.equal((await change(setSharing, { coverImageUrl: DIRECT })).status, 409);
  assert.equal(row(db.event, 'spring').coverImageUrl, OTHER);
  assert.equal((await change(setCover, { coverImageUrl: OTHER })).status, 200);
  const saved = await saveHomeContent({ heroPhoto: { id: PHOTO, src: CDN }, showcase: [{ id: PHOTO, src: CDN }], eveningPhoto: null });
  assert.deepEqual([saved.heroPhoto, saved.showcase], [null, []]);
});

test('lists of a gallery’s photos kept from before leave it out', async () => {
  const photos = [{ id: PHOTO }, { id: 'cmgalleryphoto2' }];
  const service2 = globalThis.fetch;
  await send({ kind: 'photo', targetId: PHOTO, eventId: 'winter' });
  globalThis.fetch = async () => Response.json({ success: true, data: { photos, total: 2 } });
  const json = await cachedGalleryJson('https://photos.example/list');
  globalThis.fetch = service2;
  assert.deepEqual(json.data, { photos: [{ id: 'cmgalleryphoto2' }], total: 1 });
});

test('a photo of another site, or none at all, can’t be hidden from here: the report is as before', async () => {
  service.addGallery('cmfromlive', { site: { slug: 'the-live-site' } });
  for (const targetId of ['cmfromlive', 'cmnothing']) {
    const res = await send({ kind: 'photo', targetId, eventId: 'winter' });
    assert.deepEqual([res.status, res.json.hidden], [200, false], targetId);
  }
  assert.equal(service.gallery.get('cmfromlive').status, 'uploaded');
  assert.equal(db.heldPhoto.rows.length, 0);
  assert.equal(alerts.length, 2);
  assert.doesNotMatch(alerts[0].title, /locked/);
  assert.equal((await lists()).contentReports.length, 2);
});

test('the photo service is down: gone from our pages now, and from the gallery once it’s back', async (t) => {
  service.down = true;
  const res = await quietly(t, () => send({ kind: 'photo', targetId: PHOTO, eventId: 'winter' }));
  assert.deepEqual([res.status, res.json.hidden], [200, true]);
  assert.equal(row(db.event, 'winter').coverImageUrl, null);
  assert.equal(held().hiddenAt, null);
  assert.equal(held().sentAt, null);
  assert.equal((await lists()).locked[0].hidden, false, 'admins can see it isn’t finished');
  service.down = false;
  assert.equal(await finishLockedPictures(new Date(Date.now() + 60_000)), 0, 'not while the report itself may still be doing it');
  assert.equal(await finishLockedPictures(new Date(Date.now() + 600_000)), 1);
  assert.equal(service.gallery.get(PHOTO).status, 'deleted');
  assert.ok(held().hiddenAt);
  assert.equal(held().senderName, 'Alfie at the bar');
  assert.equal((await lists()).locked[0].hidden, true);
  assert.equal(await finishLockedPictures(new Date(Date.now() + 600_000)), 0, 'once');
});

// ---- a profile photo ----

test('a profile photo: gone, and moved out of public storage as it was', async () => {
  await db.linkPreview.create({ data: { id: 'l1', url: 'https://x/members/sam', kind: 'member', title: 'Sam', imageUrl: FACE } });
  const res = await send({ kind: 'member', targetId: 'sam' });
  assert.deepEqual([res.status, res.json.hidden], [200, true]);
  const now = row(db.user, 'sam');
  assert.deepEqual([now.avatarUrl, now.avatarPhotoId], [null, null]);
  assert.equal(db.linkPreview.rows[0].imageUrl, null);
  assert.equal(service.members.has('av1'), false, 'its public address is closed');
  const h = held();
  const kept = service.members.get(h.keptRef.replace('pinstripe:', ''));
  assert.deepEqual([kept.kind, kept.memberRef, kept.bytes], ['private', 'held-photos', 'bytes of av1']);
  assert.match(h.fingerprint, /^[0-9a-f]{64}$/);
  assert.deepEqual([h.kind, h.targetId, h.senderId, h.senderName, h.senderEmail], ['PROFILE', 'sam', 'sam', 'Sam Marlow', 'sam@example.com']);
  assert.equal(new Date(h.sentAt).toISOString(), '2026-11-02T10:00:00.000Z');
});

test('the member who added a profile photo is stopped from posting, as in chats', async () => {
  await send({ kind: 'member', targetId: 'sam' });
  assert.ok(row(db.user, 'sam').chatBannedAt);
  assert.equal(row(db.user, 'kit').chatBannedAt, null);
  assert.ok(notices.some((n) => n.type === 'user_changed' && n.userId === 'sam'));
  assert.ok(notices.some((n) => n.type === 'avatar_gone' && n.userId === 'sam'), 'open chats drop it');
  assert.doesNotMatch(JSON.stringify(notices), /av1/, 'and its address isn’t passed around');
});

test('they can’t add another profile or group picture until an admin lets them post again', async () => {
  await send({ kind: 'member', targetId: 'sam' });
  await db.chatRoom.create({ data: { id: 'g1', kind: 'GROUP', title: 'Lads' } });
  db.chatRoomMember = { findUnique: async () => ({ isAdmin: true }) };
  service.addMember('av2', 'sam');
  const token = await appToken(sam);
  const picture = () => {
    const form = new FormData();
    form.append('file', new Blob(['square'], { type: 'image/png' }), 'square.png');
    return form;
  };
  row(db.user, 'sam').profilePhotoUrl = 'pinstripe:ref1';
  service.addMember('ref1', 'sam', { kind: 'private' });
  const choose = () => call(avatar.PUT, { method: 'PUT', body: { photoId: 'av2' }, token });
  const tries = [
    call(avatar.POST, { body: {}, token }),
    choose(),
    call(fromReference, { body: {}, token }),
    call(roomPicture, { body: picture(), token, params: { roomId: 'g1' } })
  ];
  for (const res of await Promise.all(tries)) assert.equal(res.status, 403);
  assert.equal(row(db.user, 'sam').avatarUrl, null);
  row(db.user, 'sam').chatBannedAt = null;
  assert.equal((await choose()).status, 200);
});

test('a copy that isn’t the same: the original is left where it is', async (t) => {
  service.spoil = true;
  await quietly(t, () => send({ kind: 'member', targetId: 'sam' }));
  assert.equal(service.members.get('av1').bytes, 'bytes of av1');
  assert.equal(service.members.get('av1').memberRef, 'held-photos', 'and out of the member’s name');
  assert.equal(held().hiddenAt, null);
  service.spoil = false;
  assert.equal(await finishLockedPictures(new Date(Date.now() + 600_000)), 1, 'copied again');
  assert.deepEqual([...service.members.values()].map((p) => [`pinstripe:${p.id}`, p.bytes]), [[held().keptRef, 'bytes of av1']]);
});

test('deleting the member’s account keeps the photo, finished or not', async (t) => {
  service.down = true;
  await quietly(t, () => send({ kind: 'member', targetId: 'sam' }));
  service.down = false;
  await keepHeldPhotos('sam');
  await deleteAllMemberPhotos('sam');
  await db.user.delete({ where: { id: 'sam' } });
  assert.ok(service.members.has('av1'));
  assert.equal(await finishLockedPictures(new Date(Date.now() + 600_000)), 1);
  const [kept] = service.members.values();
  assert.deepEqual([service.members.size, kept.kind, kept.bytes], [1, 'private', 'bytes of av1']);
  assert.equal((await lists()).locked[0].sender.email, 'sam@example.com');
});

test('an account being deleted: its photo stops showing first, so a report can’t get in between', async () => {
  await keepHeldPhotos('sam');
  assert.deepEqual([row(db.user, 'sam').avatarUrl, row(db.user, 'sam').avatarPhotoId], [null, null]);
  assert.equal((await send({ kind: 'member', targetId: 'sam' })).json.hidden, false);
  assert.equal(db.heldPhoto.rows.length, 0);
});

test('the file had gone by the time it was locked: admins are told there’s no copy', async () => {
  await send({ kind: 'photo', targetId: PHOTO, eventId: 'winter' });
  service.members.delete('av1');
  await send({ kind: 'member', targetId: 'sam' });
  const { locked } = await lists();
  assert.deepEqual(locked.map((p) => [p.kind, p.hidden, p.kept]).sort(), [['gallery', true, true], ['profile', true, false]]);
});

test('nobody can open a kept picture, admins included', async () => {
  await send({ kind: 'member', targetId: 'sam' });
  const photoId = held().keptRef.replace('pinstripe:', '');
  for (const user of [sam, boss]) assert.equal((await call(memberPhoto, { method: 'GET', token: await appToken(user), params: { photoId } })).status, 403);
});

test('admins don’t see the reference photo a profile photo may be a copy of', async () => {
  service.addMember('ref1', 'sam', { kind: 'private', bytes: 'the reference photo' });
  const open = async (user, photoId = 'ref1') => (await memberPhoto(new Request('https://x/', { headers: { Authorization: `Bearer ${await appToken(user)}` } }), { params: Promise.resolve({ photoId }) })).text();
  assert.equal(await open(boss), 'the reference photo');
  await send({ kind: 'member', targetId: 'sam' });
  assert.notEqual(await open(boss), 'the reference photo');
  assert.equal(await open(sam), 'the reference photo', 'it’s their own');
  row(db.user, 'sam').eventsSignedUp = [];
  const { member } = (await asAdmin(adminMember, { method: 'GET', params: { userId: 'sam' } })).json;
  assert.equal(member.photoLockedAt, held().lockedAt.toISOString(), 'and the app can say why');
  service.addMember('ref2', 'sam', { kind: 'private', bytes: 'a new one', createdAt: new Date(Date.now() + 60_000).toISOString() });
  assert.equal(await open(boss, 'ref2'), 'a new one', 'one added since is fine');
});

test('changing the profile photo at the same moment doesn’t delete the locked one', async () => {
  service.addMember('av2', 'sam');
  await db.heldPhoto.create({ data: { id: 'h1', kind: 'PROFILE', imageUrl: 'pinstripe:av1', targetId: 'sam', senderId: 'sam', lockedAt: new Date(), place: 'Profile photo', senderName: 'Sam', reporterName: 'Kit' } });
  const token = await appToken(sam);
  assert.equal((await call(avatar.PUT, { method: 'PUT', body: { photoId: 'av2' }, token })).status, 200);
  assert.ok(service.members.has('av1'));
  assert.equal((await call(avatar.PUT, { method: 'PUT', body: { photoId: 'av1' }, token })).status, 400, 'nor can it be used again');
  Object.assign(row(db.user, 'sam'), { avatarUrl: FACE, avatarPhotoId: 'av1' });
  assert.equal((await call(avatar.DELETE, { method: 'DELETE', token })).status, 200);
  assert.ok(service.members.has('av1'));
});

test('another member reports the same photo after it’s gone: it’s about the locked one', async () => {
  await send({ kind: 'member', targetId: 'sam' });
  const bertie = await db.user.create({ data: { id: 'bertie', firstName: 'Bertie', email: 'b@example.com', emailVerifiedAt: new Date(), betaApprovedAt: new Date() } });
  const res = await send({ kind: 'member', targetId: 'sam' }, bertie);
  assert.deepEqual([res.status, res.json.hidden], [200, true]);
  assert.equal(db.heldPhoto.rows.length, 1);
  assert.deepEqual(db.contentReport.rows.map((r) => r.heldPhotoId), [held().id, held().id]);
});

test('two members report it at the same moment: one copy is kept, and one record', async () => {
  const answers = await Promise.all([send({ kind: 'member', targetId: 'sam' }), send({ kind: 'member', targetId: 'sam' }, boss)]);
  assert.deepEqual(answers.map((res) => [res.status, res.json.hidden]), [[200, true], [200, true]]);
  assert.equal(db.heldPhoto.rows.length, 1);
  assert.deepEqual([...service.members.keys()].map((id) => `pinstripe:${id}`), [held().keptRef], 'no spare copy that nobody knows of');
  assert.ok(held().hiddenAt);
});

test('finished twice at once: still one copy, and never none', async (t) => {
  service.down = true;
  await quietly(t, () => send({ kind: 'member', targetId: 'sam' }));
  service.down = false;
  const later = new Date(Date.now() + 600_000);
  await quietly(t, () => Promise.all([finishLockedPictures(later), finishLockedPictures(later)]));
  await quietly(t, () => finishLockedPictures(later));
  assert.deepEqual([...service.members.values()].map((p) => [`pinstripe:${p.id}`, p.bytes]), [[held().keptRef, 'bytes of av1']]);
  assert.ok(held().hiddenAt);
});

test('a member with no photo: the report is as before, and nobody is banned', async () => {
  const res = await send({ kind: 'member', targetId: 'boss' });
  assert.deepEqual([res.status, res.json.hidden], [200, false]);
  assert.equal(row(db.user, 'boss').chatBannedAt, null);
  assert.equal((await lists()).contentReports[0].under18, true);
});

// ---- a group's picture ----

const group = (more = {}) => db.chatRoom.create({ data: { id: 'g1', kind: 'GROUP', title: 'Lads', photoUrl: 'https://cdn.example/avatars/pic1.jpg', ...more } });

test('a group’s picture: gone from the group and every open chat, and kept', async () => {
  service.addMember('pic1', 'room-g1');
  await group({ photoSetById: 'sam', photoSetAt: new Date('2026-12-20T09:00:00Z') });
  const res = await send({ kind: 'room', targetId: 'g1' });
  assert.deepEqual([res.status, res.json.hidden], [200, true]);
  assert.equal(row(db.chatRoom, 'g1').photoUrl, null);
  assert.ok(notices.some((n) => n.type === 'room_changed' && n.roomId === 'g1' && n.photoUrl === null));
  const h = held();
  assert.deepEqual([h.kind, h.targetId, h.roomId, h.senderId], ['GROUP', 'g1', 'g1', 'sam']);
  assert.match(h.place, /Lads/);
  assert.equal(new Date(h.sentAt).toISOString(), '2026-12-20T09:00:00.000Z');
  assert.equal(service.members.has('pic1'), false);
  assert.equal(service.members.get(h.keptRef.replace('pinstripe:', '')).bytes, 'bytes of pic1');
  assert.ok(row(db.user, 'sam').chatBannedAt, 'we know they set it');
});

test('a group’s picture nobody is known to have set: nobody is blamed', async () => {
  service.addMember('pic1', 'room-g1');
  await group();
  await send({ kind: 'room', targetId: 'g1' });
  assert.deepEqual([held().senderId, held().senderName], [null, 'Not known']);
  assert.ok(db.user.rows.every((u) => !u.chatBannedAt));
  assert.ok(!notices.some((n) => n.type === 'user_changed'));
});

test('who set a group’s picture is kept from now on', async () => {
  await group({ photoUrl: null });
  db.chatRoomMember = { findUnique: async () => ({ isAdmin: true }) };
  const form = new FormData();
  form.append('file', new Blob(['square'], { type: 'image/png' }), 'square.png');
  assert.equal((await call(roomPicture, { body: form, token: await appToken(sam), params: { roomId: 'g1' } })).status, 200);
  assert.equal(row(db.chatRoom, 'g1').photoSetById, 'sam');
  assert.ok(row(db.chatRoom, 'g1').photoSetAt);
});

test('reported after the picture was changed: the new one, and whoever set it, are left alone', async () => {
  service.addMember('pic2', 'room-g1');
  await group({ photoUrl: 'https://cdn.example/avatars/pic2.jpg', photoSetById: 'sam', photoSetAt: new Date() });
  service.addMember('av0', 'sam');
  const seen = [
    { kind: 'room', targetId: 'g1', picture: 'https://photos.example/api/member-photos/pic1/avatar' },
    { kind: 'member', targetId: 'sam', picture: 'https://cdn.example/avatars/av0.jpg' }
  ];
  for (const what of seen) assert.deepEqual([(await send(what)).json.hidden, db.heldPhoto.rows.length], [false, 0], what.kind);
  assert.equal(row(db.user, 'sam').chatBannedAt, null);
  assert.equal(row(db.user, 'sam').avatarUrl, FACE);
  for (const r of (await lists()).contentReports) assert.match(r.reason, /had been changed/, 'admins can see that');
  // The picture they saw is the one that's there, whichever address it came by.
  assert.equal((await send({ kind: 'member', targetId: 'sam', picture: 'https://photos.example/api/member-photos/av1/avatar' }, boss)).json.hidden, true);
  assert.equal((await send({ kind: 'member', targetId: 'sam', picture: FACE }, await db.user.create({ data: { id: 'bertie', firstName: 'Bertie', email: 'b@example.com', emailVerifiedAt: new Date(), betaApprovedAt: new Date() } }))).json.hidden, true, 'the locked one');
});

test('an admin can’t lock a picture that came after the report', async (t) => {
  service.addMember('pic1', 'room-g1');
  await group({ photoSetById: 'sam', photoSetAt: new Date(Date.now() - 60_000) });
  await send({ kind: 'room', targetId: 'g1', reason: 'Spam or scam' });
  await send({ kind: 'member', targetId: 'sam', reason: 'Spam or scam' });
  const [about, them] = db.contentReport.rows;
  const lock = (r) => asAdmin(act, { body: { action: 'lock' }, params: { reportId: r.id } });
  const soon = new Date(Date.now() + 60_000);
  Object.assign(row(db.chatRoom, 'g1'), { photoSetAt: soon });
  service.members.get('av1').createdAt = soon.toISOString();
  for (const r of [about, them]) {
    const res = await lock(r);
    assert.equal(res.status, 409);
    assert.match(res.json.error, /changed since/);
  }
  assert.deepEqual([db.heldPhoto.rows.length, row(db.user, 'sam').chatBannedAt], [0, null]);
  service.down = true;
  assert.match((await quietly(t, () => lock(them))).json.error, /Try again/, 'never a guess: it can’t be undone');
  service.down = false;
  service.members.get('av1').createdAt = '2026-11-02T10:00:00.000Z';
  assert.equal((await lock(them)).status, 200);
});

// ---- the team ----

test('other reasons hide nothing', async () => {
  await group();
  for (const [kind, targetId] of [['photo', PHOTO], ['member', 'sam'], ['room', 'g1']]) {
    const res = await send({ kind, targetId, eventId: kind === 'photo' ? 'winter' : null, reason: 'Sexual or explicit content' });
    assert.deepEqual([res.status, res.json.hidden], [200, false]);
  }
  assert.deepEqual([db.heldPhoto.rows.length, service.asked.length], [0, 0]);
  assert.equal(row(db.user, 'sam').avatarUrl, FACE);
  assert.match(alerts[0].body, /Sexual or explicit/);
});

test('the team is told as for a chat photo: urgent, not to look, and no note', async () => {
  await send({ kind: 'member', targetId: 'sam', reason: `${UNDER_18}: looks 15` });
  assert.equal(alerts.length, 1);
  assert.match(alerts[0].title, /^Urgent: a photo has been locked/);
  assert.match(alerts[0].body, /Don’t try to find or open it/);
  assert.equal(mail.length, 1);
  assert.doesNotMatch(alerts[0].body + mail[0].text, /looks 15|Sam/);
});

test('it’s with the locked photos, not the other reports, until the reference is saved', async () => {
  await send({ kind: 'photo', targetId: PHOTO, eventId: 'winter' });
  let data = await lists();
  assert.deepEqual(data.contentReports, []);
  assert.equal(data.locked.length, 1);
  assert.deepEqual([data.locked[0].kind, data.locked[0].photoId, data.locked[0].reporter], ['gallery', PHOTO, 'Kit Marlow']);
  assert.equal((await openReports()).waiting, 1);
  const res = await call(mark, { body: { action: 'reported', reference: 'NCA-1' }, params: { id: held().id } });
  assert.equal(res.status, 200);
  assert.equal(db.contentReport.rows[0].status, 'ACTIONED');
  data = await lists();
  assert.equal(data.locked[0].reference, 'NCA-1');
  assert.equal((await openReports()).waiting, 0);
});

test('an admin locks one from the report, whatever its reason', async () => {
  await send({ kind: 'photo', targetId: PHOTO, eventId: 'winter', reason: 'Someone’s privacy' });
  await send({ kind: 'photo', targetId: PHOTO, eventId: 'winter', reason: 'Spam or scam' }, sam);
  const [first] = db.contentReport.rows;
  const seen = (await lists()).contentReports;
  assert.ok(seen.every((r) => r.canLock));
  const res = await asAdmin(act, { body: { action: 'lock' }, params: { reportId: first.id } });
  assert.equal(res.status, 200);
  assert.equal(service.gallery.get(PHOTO).status, 'deleted');
  assert.equal(held().reporterName, 'Graham Marlow');
  assert.match(held().reason, new RegExp(`^${UNDER_18}`));
  assert.match(held().reason, /Kit Marlow.*Someone’s privacy/, 'and whose report it came from');
  assert.deepEqual((await lists()).contentReports, [], 'every report about it');
  assert.ok(db.contentReport.rows.every((r) => r.status === 'OPEN'), 'still to be reported to the authorities');
  for (const action of ['resolve', 'dismiss']) assert.equal((await asAdmin(act, { body: { action }, params: { reportId: first.id } })).status, 409, action);
});

test('what others said about it shows with it', async () => {
  await send({ kind: 'photo', targetId: PHOTO, eventId: 'winter' });
  await send({ kind: 'photo', targetId: PHOTO, eventId: 'winter', reason: `${UNDER_18}: they told me they’re 15` }, sam);
  await send({ kind: 'photo', targetId: PHOTO, eventId: 'winter' }, boss);
  for (const r of db.contentReport.rows) r.reporter = row(db.user, r.reporterId);
  const [photo] = (await lists()).locked;
  assert.equal(photo.reporter, 'Kit Marlow');
  assert.deepEqual(photo.others, [{ reporter: 'Sam Marlow', reason: `${UNDER_18}: they told me they’re 15` }]);
});

test('a member’s other reports stay: they aren’t about the photo', async () => {
  await send({ kind: 'member', targetId: 'sam', reason: 'Harassment or bullying' });
  const [harassment] = db.contentReport.rows;
  await send({ kind: 'member', targetId: 'sam' }, boss);
  assert.deepEqual((await lists()).contentReports.map((r) => r.id), [harassment.id]);
  await call(mark, { body: { action: 'reported', reference: 'NCA-1' }, params: { id: held().id } });
  assert.equal(harassment.status, 'OPEN');
  // An admin locking from one of those leaves it to be dealt with.
  Object.assign(row(db.user, 'sam'), { avatarUrl: 'https://cdn.example/avatars/av9.jpg', avatarPhotoId: 'av9' });
  service.addMember('av9', 'sam');
  assert.equal((await asAdmin(act, { body: { action: 'lock' }, params: { reportId: harassment.id } })).status, 200);
  assert.equal(db.heldPhoto.rows.length, 2);
  assert.deepEqual((await lists()).contentReports.map((r) => [r.id, r.canLock]), [[harassment.id, false]]);
  assert.equal((await asAdmin(act, { body: { action: 'resolve' }, params: { reportId: harassment.id } })).status, 200);
});

test('reported for something else first: saying under 18 now still hides it', async () => {
  await send({ kind: 'photo', targetId: PHOTO, eventId: 'winter', reason: 'Someone’s privacy: that’s me' });
  const again = (reason) => send({ kind: 'photo', targetId: PHOTO, eventId: 'winter', reason });
  assert.equal((await again('Spam or scam')).status, 409);
  const { createdAt } = db.contentReport.rows[0];
  const res = await again(UNDER_18);
  assert.deepEqual([res.status, res.json.hidden], [200, true]);
  const [saved] = db.contentReport.rows;
  assert.equal(db.contentReport.rows.length, 1);
  assert.ok(saved.reason.startsWith(UNDER_18));
  assert.match(saved.reason, /that’s me/, 'what they said first is kept');
  assert.equal(saved.createdAt, createdAt, 'and so is its deadline');
  assert.equal(alerts.length, 2);
  assert.equal((await again(UNDER_18)).status, 409, 'once');
});

test('the same, about a member with nothing to lock: the team hears of it', async () => {
  await send({ kind: 'member', targetId: 'boss', reason: 'Spam or scam' });
  assert.equal((await send({ kind: 'member', targetId: 'boss' })).status, 200);
  assert.equal((await lists()).contentReports[0].under18, true);
  assert.equal((await send({ kind: 'member', targetId: 'boss' })).status, 409);
});

test('nothing to lock: it says why, and the report stays', async () => {
  await send({ kind: 'member', targetId: 'boss', reason: 'Spam or scam' });
  assert.equal((await lists()).contentReports[0].canLock, false);
  const res = await asAdmin(act, { body: { action: 'lock' }, params: { reportId: db.contentReport.rows[0].id } });
  assert.equal(res.status, 409);
  assert.match(res.json.error, /photo/);
  assert.equal(db.contentReport.rows[0].status, 'OPEN');
  assert.equal((await asAdmin(act, { body: { action: 'lock' }, params: { reportId: 'none' } })).status, 404);
});

test('only admins can lock', async () => {
  await send({ kind: 'photo', targetId: PHOTO, eventId: 'winter', reason: 'Spam or scam' });
  assert.equal((await call(act, { body: { action: 'lock' }, token: await appToken(kit), params: { reportId: db.contentReport.rows[0].id } })).status, 403);
  assert.equal(service.gallery.get(PHOTO).status, 'uploaded');
});

test('reported again after the authorities were told: no new alert', async () => {
  await send({ kind: 'photo', targetId: PHOTO, eventId: 'winter' });
  await call(mark, { body: { action: 'reported', reference: 'NCA-1' }, params: { id: held().id } });
  alerts.length = 0;
  const res = await send({ kind: 'photo', targetId: PHOTO, eventId: 'winter' }, sam);
  assert.deepEqual([res.status, res.json.hidden], [200, true]);
  assert.equal(alerts.length, 0);
  assert.equal(db.contentReport.rows[1].status, 'ACTIONED');
  assert.equal((await openReports()).waiting, 0);
});
