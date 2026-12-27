// A gallery photo reported for any reason, and a profile photo or group picture
// reported for a reason that's about the picture, through the real routes:
// hidden everywhere at once, until an admin puts it back, keeps it hidden or
// locks it (lib/heldPictures.js). lockedPictures.test.mjs has the locked ones.
import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { alerts, appToken, call, cookie, db, load, mail, notices, reset } from './helpers/site.mjs';
import { photoService } from './helpers/photoService.mjs';

const report = (await load('app/api/v1/reports/route.js')).POST;
const act = (await load('app/api/v1/admin/content-reports/[reportId]/route.js')).POST;
const look = (await load('app/api/v1/admin/content-reports/[reportId]/photo/route.js')).GET;
const reportsPage = (await load('app/api/v1/admin/reports/route.js')).GET;
const avatar = await load('app/api/v1/me/avatar/route.js');
const { POST: roomPicture, DELETE: noRoomPicture } = await load('app/api/v1/chat/rooms/[roomId]/photo/route.js');
const chatAct = (await load('app/api/admin/chat-reports/[reportId]/route.js')).POST;
const chatImage = (await load('app/api/v1/chat/messages/[messageId]/image/route.js')).GET;
const cardImage = (await load('app/api/v1/link-preview/[id]/image/route.js')).GET;
const setCover = (await load('app/api/events/[eventId]/cover/route.js')).PATCH;
const { getHomeContent, saveHomeContent } = await load('lib/homeContent.js');
const { finishHeldPictures } = await load('lib/heldPictures.js');
const { keepHeldPhotos, openReports } = await load('lib/heldPhotos.js');
const { cachedGalleryJson } = await load('lib/pinstripeFetch.js');
const { deleteAllMemberPhotos } = await load('lib/pinstripeMedia.js');
const { remindAboutReports } = await load('lib/reportReminders.js');
const { settled } = await load('lib/analytics/afterReply.js');
const { UNDER_18 } = await load('lib/reportReasons.js');

Object.assign(process.env, { PINSTRIPE_MANAGEMENT_TOKEN: 'made-up', PINSTRIPE_API_URL: 'https://photos.example' });

const PRIVACY = 'Someone’s privacy';
const EXPLICIT = 'Sexual or explicit content';
const PHOTO = 'cmgalleryphoto1';
const DIRECT = `https://photos.example/api/photos/${PHOTO}/file?v=medium&f=webp`;
const CDN = `https://cdn.example/photos/${PHOTO}/medium.webp`;
const OTHER = 'https://cdn.example/photos/cmgalleryphoto2/medium.webp';
const FACE = 'https://cdn.example/avatars/av1.jpg';
const PICTURE = 'https://cdn.example/avatars/pic1.jpg';

let service;
let kit;
let sam;
let boss;
const send = async (body, user = kit) => call(report, { body: { reason: PRIVACY, ...body }, token: await appToken(user) });
const sendPhoto = (reason = PRIVACY, user = kit, targetId = PHOTO) => send({ kind: 'photo', targetId, eventId: 'winter', reason }, user);
const asAdmin = async (handler, options) => call(handler, { token: await appToken(boss), ...options });
const lists = async () => (await asAdmin(reportsPage, { method: 'GET' })).json;
const deal = async (action, id) => asAdmin(act, { body: { action }, params: { reportId: id || (await lists()).contentReports[0].id } });
const open = async (id) => look(new Request('https://x/'), { params: Promise.resolve({ reportId: id || db.contentReport.rows.at(-1).id }) });
const held = () => db.heldPhoto.rows[0];
const row = (table, id) => table.rows.find((each) => each.id === id);
const shown = () => [...service.gallery.values()].filter((p) => p.status === 'uploaded' && p.event.slug === 'winter').map((p) => [p.id, p.bytes]);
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
  service.addMember('pic1', 'room-g1');
  service.addGallery(PHOTO, { uploaderName: 'Alfie at the bar', source: 'app' });
  await db.chatRoom.create({ data: { id: 'g1', kind: 'GROUP', title: 'Lads', photoUrl: PICTURE, photoSetById: 'sam', photoSetAt: new Date('2026-12-20T09:00:00Z') } });
  await db.event.create({ data: { id: 'winter', slug: 'winter', title: 'Winter Social', coverImageUrl: DIRECT, coverFocus: { x: 1, y: 2 }, featuredPhotoIds: ['cmgalleryphoto2', PHOTO, 'cmgalleryphoto3'] } });
});

// ---- hidden ----

test('a gallery photo reported for any reason is hidden at once, and nobody is stopped from posting', async () => {
  for (const reason of ['I’m in this photo and want it removed', 'Spam or scam', 'Something else: wrong night', null]) {
    const id = `cm${String(reason).length}`;
    service.addGallery(id);
    const res = await sendPhoto(reason, kit, id);
    assert.deepEqual([res.status, res.json.hidden], [200, true], String(reason));
    assert.equal(service.gallery.get(id).status, 'deleted');
  }
  assert.ok(db.heldPhoto.rows.every((h) => h.kind === 'GALLERY' && !h.lockedAt && !h.releasedAt && h.hiddenAt));
  assert.ok(db.user.rows.every((u) => !u.chatBannedAt));
});

test('a copy is made before it goes, as the photo service can’t show it again', async () => {
  await sendPhoto();
  const copy = service.members.get(held().keptRef.replace('pinstripe:', ''));
  assert.deepEqual([copy.memberRef, copy.kind, copy.bytes], ['held-photos', 'private', `bytes of ${PHOTO}`]);
  assert.match(held().fingerprint, /^[0-9a-f]{64}$/);
});

test('no copy could be made: it’s hidden all the same, and admins are told it can’t go back', async (t) => {
  service.full = true;
  assert.equal((await quietly(t, () => sendPhoto())).json.hidden, true);
  assert.equal(service.gallery.get(PHOTO).status, 'deleted');
  const [listed] = (await lists()).contentReports;
  assert.deepEqual(listed.picture, { hidden: true, ready: true, canPutBack: false, canLook: false });
  const res = await deal('dismiss');
  assert.equal(res.status, 409);
  assert.match(res.json.error, /no copy/);
  assert.equal((await deal('resolve')).status, 200, 'keeping it hidden still works');
});

test('covers, featured photos, the home page, link cards and kept lists leave it out', async () => {
  await saveHomeContent({ heroPhoto: { id: PHOTO, src: CDN }, showcase: [{ id: PHOTO, src: CDN }], eveningPhoto: null });
  await db.linkPreview.create({ data: { id: 'l1', url: 'https://x/events/winter', kind: 'night', title: 'Winter', imageUrl: CDN } });
  await sendPhoto();
  assert.deepEqual([row(db.event, 'winter').coverImageUrl, row(db.event, 'winter').featuredPhotoIds], [null, ['cmgalleryphoto2', 'cmgalleryphoto3']]);
  const home = await getHomeContent();
  assert.deepEqual([home.heroPhoto, home.showcase, db.linkPreview.rows[0].imageUrl], [null, [], null]);
  assert.equal((await call(setCover, { method: 'PATCH', body: { coverImageUrl: CDN }, params: { eventId: 'winter' } })).status, 409, 'nor can it be chosen again');
  globalThis.fetch = async () => Response.json({ success: true, data: { photos: [{ id: PHOTO }, { id: 'cmgalleryphoto2' }], total: 2 } });
  assert.deepEqual((await cachedGalleryJson('https://photos.example/list')).data, { photos: [{ id: 'cmgalleryphoto2' }], total: 1 });
});

test('a profile photo or group picture is hidden only when the reason is about the picture', async () => {
  const about = [['member', 'sam'], ['room', 'g1']];
  for (const reason of ['Harassment or bullying', 'Hate or abuse', 'Spam or scam', 'Something else', 'Something else: Someone’s privacy', null]) {
    for (const [kind, targetId] of about) {
      const res = await send({ kind, targetId, reason });
      assert.deepEqual([res.status, res.json.hidden], [200, false], `${kind}: ${reason}`);
    }
    db.contentReport.rows.length = 0;
  }
  assert.deepEqual([db.heldPhoto.rows.length, service.asked.length], [0, 0]);
  assert.deepEqual([row(db.user, 'sam').avatarUrl, row(db.chatRoom, 'g1').photoUrl], [FACE, PICTURE], 'nothing tips them off');
  assert.equal((await send({ kind: 'member', targetId: 'sam', reason: `${EXPLICIT}: naked` })).json.hidden, true);
  assert.equal((await send({ kind: 'room', targetId: 'g1' })).json.hidden, true);
  assert.deepEqual([row(db.user, 'sam').avatarUrl, row(db.user, 'sam').avatarPhotoId, row(db.chatRoom, 'g1').photoUrl], [null, null, null]);
  assert.deepEqual([service.members.has('av1'), service.members.has('pic1')], [false, false], 'their public addresses are closed');
  assert.equal(row(db.user, 'sam').chatBannedAt, null, 'only a lock stops someone posting');
  assert.ok(db.heldPhoto.rows.every((h) => !h.senderEmail), 'nor is their email copied');
  assert.deepEqual(notices.map((n) => n.type).sort(), ['avatar_gone', 'room_changed']);
});

test('they can add another profile photo meanwhile', async () => {
  await send({ kind: 'member', targetId: 'sam' });
  service.addMember('av2', 'sam');
  assert.equal((await call(avatar.PUT, { method: 'PUT', body: { photoId: 'av2' }, token: await appToken(sam) })).status, 200);
});

test('reported for how they behave, then for the picture: two reports, and putting the picture back leaves the first open', async () => {
  for (const [kind, targetId, picture] of [['member', 'sam', () => row(db.user, 'sam').avatarUrl], ['room', 'g1', () => row(db.chatRoom, 'g1').photoUrl]]) {
    db.contentReport.rows.length = 0;
    await send({ kind, targetId, reason: 'Harassment or bullying: at the bar' });
    const before = { ...db.contentReport.rows[0] };
    const res = await send({ kind, targetId, reason: EXPLICIT });
    assert.deepEqual([res.status, res.json.hidden], [200, true], kind);
    const [first, second] = db.contentReport.rows;
    assert.deepEqual(first, before, 'as it was, with its own deadline');
    assert.deepEqual([second.reason, second.againById, second.heldPhotoId], [EXPLICIT, 'kit', db.heldPhoto.rows.at(-1).id]);
    assert.equal((await send({ kind, targetId, reason: PRIVACY })).status, 409, 'once');
    assert.equal(db.contentReport.rows.length, 2);
    assert.equal((await deal('dismiss', second.id)).status, 200);
    assert.ok(picture());
    assert.deepEqual([first.status, second.status], ['OPEN', 'DISMISSED']);
  }
});

test('about the picture when there was none, and then how they behave: two reports', async () => {
  for (const reason of [`${PRIVACY}: my address is in the bio`, 'Harassment or bullying']) assert.equal((await send({ kind: 'member', targetId: 'boss', reason })).status, 200);
  assert.equal((await lists()).contentReports.length, 2);
});

test('the picture they saw has been changed since: the new one stays', async () => {
  const res = await send({ kind: 'member', targetId: 'sam', picture: 'https://cdn.example/avatars/av0.jpg' });
  assert.deepEqual([res.json.hidden, row(db.user, 'sam').avatarUrl, db.heldPhoto.rows.length], [false, FACE, 0]);
});

test('the photo service is down: off our own pages at once, and finished once it’s back', async (t) => {
  service.down = true;
  assert.equal((await quietly(t, () => sendPhoto())).json.hidden, true);
  assert.equal(row(db.event, 'winter').coverImageUrl, null);
  assert.deepEqual((await lists()).contentReports[0].picture, { hidden: true, ready: false, canPutBack: false, canLook: false });
  assert.match((await deal('dismiss')).json.error, /still taking/);
  service.down = false;
  assert.equal(await finishHeldPictures(new Date(Date.now() + 600_000)), 1);
  assert.equal(service.gallery.get(PHOTO).status, 'deleted');
  assert.ok(held().keptRef);
  assert.equal((await deal('dismiss')).status, 200);
  assert.deepEqual(row(db.event, 'winter').featuredPhotoIds.length, 3, 'it still knows where it was');
});

// ---- what the team is told ----

test('the team is told it’s hidden, once each, and not that it’s locked', async () => {
  await sendPhoto();
  assert.equal(alerts.length, 1);
  assert.equal(alerts[0].title, 'New report');
  assert.equal(alerts[0].body, 'Someone reported a photo: Someone’s privacy. It’s hidden until an admin decides.');
  assert.match(mail[0].text, /hidden/);
  assert.doesNotMatch(mail[0].text + alerts[0].body, /locked|under 18/);
});

test('there’s a note: they’re told there is, never what it says', async () => {
  await sendPhoto('Someone’s privacy: that’s me by the door');
  assert.equal(alerts[0].body, 'Someone reported a photo: Someone’s privacy. They added a note. It’s hidden until an admin decides.');
  assert.match(mail[0].text, /They added a note\. It’s hidden until an admin decides\./);
  assert.doesNotMatch(mail[0].text + mail[0].html + JSON.stringify(alerts), /by the door/);
  assert.match((await lists()).contentReports[0].reason, /by the door/, 'it’s on the reports page');
});

test('a reminder about one says nothing of anyone being under 18', async () => {
  await sendPhoto();
  Object.assign(db.contentReport.rows[0], { createdAt: new Date(Date.now() - 13 * 3600_000), reporter: { isTest: false } });
  alerts.length = 0;
  assert.equal(await remindAboutReports(), 1);
  assert.doesNotMatch(alerts[0].title + alerts[0].body, /under 18|Urgent/);
});

test('it’s with the other reports, never the locked photos, and nothing leads to the picture', async () => {
  await sendPhoto();
  const data = await lists();
  assert.deepEqual([data.locked, (await openReports()).waiting], [[], 0]);
  const [listed] = data.contentReports;
  assert.deepEqual([listed.canLock, listed.under18, listed.target.href, listed.eventId], [true, false, null, null]);
  assert.deepEqual(listed.picture, { hidden: true, ready: true, canPutBack: true, canLook: true });
  await send({ kind: 'member', targetId: 'sam', reason: 'Harassment or bullying' });
  assert.equal((await lists()).contentReports.find((r) => r.kind === 'member').picture, null);
});

// ---- put back ----

test('a gallery photo put back: the same picture, in the same places', async () => {
  const picture = (id, src) => ({ id, src, srcSet: `${src} 1080w`, width: 4 });
  await saveHomeContent({ headline: 'Hello', heroPhoto: picture(PHOTO, DIRECT), showcase: [picture('cmgalleryphoto2', OTHER), picture(PHOTO, CDN)], eveningPhoto: picture(PHOTO, CDN) });
  await db.linkPreview.create({ data: { id: 'l1', url: 'https://x/events/winter', kind: 'night', title: 'Winter', imageUrl: CDN } });
  await db.chatRoom.create({ data: { id: 'evt_winter', kind: 'EVENT', eventId: 'winter', title: null } });
  await sendPhoto();
  await sendPhoto('Spam or scam', sam);
  notices.length = 0;
  const res = await deal('dismiss');
  assert.equal(res.status, 200);
  const [[id, bytes], ...more] = shown();
  assert.deepEqual([bytes, more], [`bytes of ${PHOTO}`, []]);
  const back = service.gallery.get(id);
  assert.deepEqual([back.uploaderName, back.originalFilename, back.takenAt, back.source], ['Alfie at the bar', `${PHOTO}.jpg`, '2026-12-01T20:00:00.000Z', 'app'], 'as it was, with the day it was from');
  assert.ok(!JSON.stringify(back).includes(held().id), 'and nothing on it says it was hidden');
  const night = row(db.event, 'winter');
  assert.deepEqual([night.coverImageUrl, night.coverFocus], [DIRECT.replace(PHOTO, id), { x: 1, y: 2 }]);
  assert.deepEqual(night.featuredPhotoIds, ['cmgalleryphoto2', id, 'cmgalleryphoto3']);
  const home = await getHomeContent();
  assert.deepEqual([home.heroPhoto.id, home.eveningPhoto.src, home.showcase.map((p) => p.id), home.headline], [id, CDN.replace(PHOTO, id), ['cmgalleryphoto2', id], 'Hello']);
  assert.equal(home.heroPhoto.srcSet, `${DIRECT.replace(PHOTO, id)} 1080w`);
  assert.equal(db.linkPreview.rows[0].imageUrl, CDN.replace(PHOTO, id));
  assert.deepEqual(notices, [{ type: 'room_changed', roomId: 'evt_winter', photoUrl: null }]);
  assert.ok(db.contentReport.rows.every((r) => r.status === 'DISMISSED'), 'every report about it');
  assert.deepEqual([...service.members.values()].filter((p) => p.memberRef === 'held-photos'), [], 'no copy is kept of one that’s fine');
});

test('put back after they chose another cover, or cleared the featured ones: theirs stay', async () => {
  await sendPhoto();
  Object.assign(row(db.event, 'winter'), { coverImageUrl: OTHER, coverFocus: null, featuredPhotoIds: [] });
  await deal('dismiss');
  const [[id]] = shown();
  assert.equal(row(db.event, 'winter').coverImageUrl, OTHER);
  assert.deepEqual(row(db.event, 'winter').featuredPhotoIds, [id]);
});

test('a profile photo and a group picture put back: the same pictures, and whose they were', async () => {
  await db.linkPreview.create({ data: { id: 'l1', url: 'https://x/members/sam', kind: 'member', title: 'Sam', imageUrl: FACE } });
  await send({ kind: 'member', targetId: 'sam' });
  await send({ kind: 'room', targetId: 'g1' });
  notices.length = 0;
  for (const { id } of [...db.contentReport.rows]) assert.equal((await deal('dismiss', id)).status, 200);
  const them = row(db.user, 'sam');
  const face = service.members.get(them.avatarPhotoId);
  assert.deepEqual([face.bytes, face.kind, face.memberRef, them.avatarUrl], ['bytes of av1', 'avatar', 'sam', `https://cdn.example/avatars/${face.id}.jpg`]);
  assert.equal(db.linkPreview.rows[0].imageUrl, them.avatarUrl);
  const room = row(db.chatRoom, 'g1');
  const picture = [...service.members.values()].find((p) => p.memberRef === 'room-g1');
  assert.deepEqual([picture.bytes, room.photoUrl, room.photoSetById, room.photoSetAt.toISOString()], ['bytes of pic1', `https://cdn.example/avatars/${picture.id}.jpg`, 'sam', '2026-12-20T09:00:00.000Z']);
  assert.deepEqual(notices, [{ type: 'room_changed', roomId: 'g1', photoUrl: room.photoUrl }]);
  assert.equal(service.members.size, 2, 'no spare copies');
});

test('they’ve set a new one since: the new one stays', async () => {
  await send({ kind: 'member', targetId: 'sam' });
  await send({ kind: 'room', targetId: 'g1' });
  service.addMember('av2', 'sam');
  service.addMember('pic2', 'room-g1');
  Object.assign(row(db.user, 'sam'), { avatarUrl: 'https://cdn.example/avatars/av2.jpg', avatarPhotoId: 'av2' });
  Object.assign(row(db.chatRoom, 'g1'), { photoUrl: 'https://cdn.example/avatars/pic2.jpg' });
  for (const { id } of [...db.contentReport.rows]) assert.equal((await deal('dismiss', id)).status, 200);
  assert.equal(row(db.user, 'sam').avatarPhotoId, 'av2');
  assert.equal(row(db.chatRoom, 'g1').photoUrl, 'https://cdn.example/avatars/pic2.jpg');
  assert.deepEqual([...service.members.keys()], ['av2', 'pic2']);
});

test('set at the very moment it’s put back: still theirs', async () => {
  await send({ kind: 'member', targetId: 'sam' });
  const { fetch } = service;
  globalThis.fetch = async (url, init) => {
    const res = await fetch(url, init);
    if (init?.method === 'POST') Object.assign(row(db.user, 'sam'), { avatarUrl: 'https://cdn.example/avatars/av2.jpg', avatarPhotoId: 'av2' });
    return res;
  };
  assert.equal((await deal('dismiss')).status, 200);
  assert.equal(row(db.user, 'sam').avatarPhotoId, 'av2');
  assert.equal(service.members.size, 1, 'only the group’s: no copies left over');
});

test('nowhere to put it back: it says why, and it stays hidden', async (t) => {
  await send({ kind: 'member', targetId: 'sam' });
  await sendPhoto();
  await keepHeldPhotos('sam');
  await deleteAllMemberPhotos('sam');
  await db.user.delete({ where: { id: 'sam' } });
  const [member, photo] = db.contentReport.rows;
  assert.match((await deal('dismiss', member.id)).json.error, /account/);
  service.gallery.delete(PHOTO);
  assert.match((await deal('dismiss', photo.id)).json.error, /gallery/);
  service.down = true;
  const res = await quietly(t, () => deal('dismiss', photo.id));
  assert.equal(res.status, 502);
  assert.ok(db.contentReport.rows.every((r) => r.status === 'OPEN'));
  assert.ok(db.heldPhoto.rows.every((h) => !h.releasedAt && h.keptRef));
});

test('a copy that isn’t the picture that was reported is never put back', async (t) => {
  await sendPhoto();
  service.members.get(held().keptRef.replace('pinstripe:', '')).bytes = 'something else';
  assert.equal((await quietly(t, () => deal('dismiss'))).status, 502);
  assert.deepEqual(shown(), []);
});

test('two admins put it back at the same moment: it’s there once', async () => {
  await sendPhoto();
  const { id } = db.contentReport.rows[0];
  const both = await Promise.all([deal('dismiss', id), deal('dismiss', id)]);
  assert.ok(both.some((res) => res.status === 200));
  assert.equal(shown().length, 1);
  assert.deepEqual(shown()[0][0], held().targetId);
});

test('locked while it’s being put back: it stays hidden', async () => {
  await sendPhoto();
  const { fetch } = service;
  globalThis.fetch = async (url, init) => {
    const res = await fetch(url, init);
    if (String(url).endsWith('/upload')) Object.assign(held(), { lockedAt: new Date() });
    return res;
  };
  const res = await deal('dismiss');
  assert.equal(res.status, 409);
  assert.match(res.json.error, /locked/);
  assert.deepEqual(shown(), [], 'and the new one is taken down again');
});

// ---- reported again ----

test('put back, then reported again: it stays, as in chats, and an admin can hide it again', async () => {
  await sendPhoto();
  await deal('dismiss');
  const [[id]] = shown();
  const res = await sendPhoto('Something else', sam, id);
  assert.deepEqual([res.status, res.json.hidden], [200, false]);
  assert.equal(shown().length, 1);
  assert.doesNotMatch(alerts.at(-1).body, /hidden/);
  const [listed] = (await lists()).contentReports;
  assert.equal(listed.picture.hidden, false);
  assert.equal(listed.target.href, '/admin/photos?night=winter');
  assert.equal((await deal('remove')).status, 200);
  assert.deepEqual([shown(), db.heldPhoto.rows.length, held().releasedAt], [[], 1, null]);
  assert.ok(held().hiddenAt && held().keptRef);
  assert.equal(row(db.event, 'winter').coverImageUrl, null);
  assert.deepEqual((await lists()).contentReports, []);
  assert.ok(db.contentReport.rows.every((r) => r.status !== 'OPEN'));
});

test('put back, then said to be under 18: hidden again and locked, even from a page that’s still showing the old one', async () => {
  await sendPhoto();
  await deal('dismiss');
  const [[id]] = shown();
  assert.equal((await sendPhoto(UNDER_18, sam, PHOTO)).json.hidden, true);
  assert.equal(service.gallery.get(id).status, 'deleted');
  assert.equal(db.heldPhoto.rows.length, 1);
  assert.ok(held().lockedAt && !held().releasedAt);
  assert.equal((await lists()).locked[0].photoId, id);
  await send({ kind: 'member', targetId: 'sam' });
  await deal('dismiss');
  assert.ok(row(db.user, 'sam').avatarUrl);
  assert.equal((await send({ kind: 'member', targetId: 'sam', reason: UNDER_18, picture: FACE }, boss)).json.hidden, true);
  assert.deepEqual([row(db.user, 'sam').avatarUrl, Boolean(row(db.user, 'sam').chatBannedAt)], [null, true]);
});

test('put back: an admin can still lock it from an earlier report', async () => {
  await send({ kind: 'member', targetId: 'sam', reason: 'Harassment or bullying' });
  await send({ kind: 'member', targetId: 'sam' }, boss);
  const [harassment, privacy] = db.contentReport.rows;
  await deal('dismiss', privacy.id);
  const res = await deal('lock', harassment.id);
  assert.equal(res.status, 200, res.json.error);
  assert.equal(row(db.user, 'sam').avatarUrl, null);
});

test('lists kept from before leave out the old one, once it’s back under a new id', async () => {
  await sendPhoto();
  await deal('dismiss');
  const [[id]] = shown();
  globalThis.fetch = async () => Response.json({ success: true, data: { photos: [{ id }, { id: PHOTO }], total: 2 } });
  assert.deepEqual((await cachedGalleryJson('https://photos.example/list')).data.photos, [{ id }]);
});

// ---- kept hidden, locked, looked at ----

test('kept hidden: every report about it is dealt with, and it stays where nobody sees it', async () => {
  await sendPhoto();
  await sendPhoto('Spam or scam', sam);
  assert.equal((await deal('resolve')).status, 200);
  assert.ok(db.contentReport.rows.every((r) => r.status === 'ACTIONED'));
  assert.equal((await deal('dismiss', db.contentReport.rows[0].id)).status, 409, 'a page left open can’t undo it');
  assert.deepEqual([shown(), Boolean(held().keptRef), held().releasedAt], [[], true, null]);
  const res = await sendPhoto('Something else', boss);
  assert.equal(res.json.hidden, true, 'a page still open since before');
});

test('a report about something else is dealt with on its own', async () => {
  await send({ kind: 'member', targetId: 'sam', reason: 'Harassment or bullying' });
  await send({ kind: 'member', targetId: 'sam' }, boss);
  const [harassment, privacy] = db.contentReport.rows;
  await deal('resolve', privacy.id);
  assert.deepEqual([harassment.status, privacy.status], ['OPEN', 'ACTIONED']);
  await deal('dismiss', harassment.id);
  assert.equal(row(db.user, 'sam').avatarUrl, null, 'and doesn’t put the picture back');
});

test('locked from the report: that picture, not one they’ve added since', async () => {
  await send({ kind: 'member', targetId: 'sam' });
  service.addMember('av2', 'sam');
  Object.assign(row(db.user, 'sam'), { avatarUrl: 'https://cdn.example/avatars/av2.jpg', avatarPhotoId: 'av2' });
  assert.equal((await deal('lock')).status, 200);
  assert.equal(row(db.user, 'sam').avatarPhotoId, 'av2');
  assert.equal(db.heldPhoto.rows.length, 1);
  assert.ok(held().lockedAt);
  assert.match(held().reason, /^Someone may be under 18.*Kit Marlow.*Someone’s privacy/);
  assert.deepEqual([held().reporterName, held().senderEmail], ['Graham Marlow', 'sam@example.com']);
  assert.ok(row(db.user, 'sam').chatBannedAt);
  const data = await lists();
  assert.deepEqual([data.contentReports, data.locked.length], [[], 1]);
  for (const action of ['dismiss', 'resolve', 'remove']) assert.equal((await deal(action, db.contentReport.rows[0].id)).status, 409, action);
});

test('hidden for something else, then said to be under 18: locked', async () => {
  await sendPhoto();
  const res = await sendPhoto(UNDER_18, sam);
  assert.deepEqual([res.status, res.json.hidden], [200, true]);
  assert.ok(held().lockedAt);
  assert.match(alerts.at(-1).title, /^Urgent: a photo has been locked/);
  assert.deepEqual([held().reporterName, held().reason], ['Sam Marlow', UNDER_18]);
  assert.deepEqual((await lists()).contentReports, []);
  assert.equal((await lists()).locked[0].photoId, PHOTO, 'its id in the gallery');
});

test('two members at the same moment, one saying under 18: one record, and it’s locked', async () => {
  for (const [first, second] of [[PRIVACY, UNDER_18], [UNDER_18, PRIVACY]]) {
    db.heldPhoto.rows.length = 0;
    db.contentReport.rows.length = 0;
    const id = `cmtwice${first.length}`;
    service.addGallery(id);
    const both = await Promise.all([sendPhoto(first, kit, id), sendPhoto(second, sam, id)]);
    assert.deepEqual(both.map((res) => [res.status, res.json.hidden]), [[200, true], [200, true]]);
    assert.equal(db.heldPhoto.rows.length, 1);
    assert.ok(held().lockedAt && !held().releasedAt);
  }
});

test('an admin can choose to look, and it’s noted who did', async () => {
  await sendPhoto();
  const res = await open();
  assert.deepEqual([res.status, await res.text(), res.headers.get('cache-control')], [200, `bytes of ${PHOTO}`, 'private, no-store']);
  assert.equal(held().viewedById, 'boss');
  assert.ok(held().viewedAt);
});

test('no looking at one that may show someone under 18, is dealt with, or isn’t hidden', async () => {
  await sendPhoto();
  const [first] = db.contentReport.rows;
  first.reason = `${UNDER_18}?`;
  assert.equal((await open()).status, 403, 'the moment anyone says so');
  first.reason = PRIVACY;
  held().lockedAt = new Date();
  assert.equal((await open()).status, 403);
  held().lockedAt = null;
  first.status = 'ACTIONED';
  assert.equal((await open()).status, 404);
  assert.equal((await open('none')).status, 404);
  await send({ kind: 'member', targetId: 'sam', reason: 'Harassment or bullying' });
  assert.equal((await open()).status, 404);
  cookie.admin = null;
  assert.equal((await open(first.id)).status, 401);
  assert.equal(held().viewedAt ?? null, null);
});

test('deleting their account keeps the hidden photo', async () => {
  await send({ kind: 'member', targetId: 'sam' });
  await keepHeldPhotos('sam');
  await deleteAllMemberPhotos('sam');
  const copy = service.members.get(held().keptRef.replace('pinstripe:', ''));
  assert.equal(copy.bytes, 'bytes of av1');
});

// ---- who can report, and about what ----

test('reporting asks for a confirmed email', async () => {
  kit.emailVerifiedAt = null;
  const res = await sendPhoto();
  assert.deepEqual([res.status, res.json.code], [403, 'email_unverified']);
  assert.deepEqual([db.contentReport.rows.length, service.gallery.get(PHOTO).status], [0, 'uploaded']);
});

test('a night is a test night only if the photo, or the chat, is that night’s', async (t) => {
  await db.event.create({ data: { id: 'trial', slug: 'trial', title: 'Trial', isTest: true, coverImageUrl: null, featuredPhotoIds: [] } });
  const tell = async (body) => {
    alerts.length = 0;
    mail.length = 0;
    db.contentReport.rows.length = 0;
    await send({ eventId: 'trial', ...body });
    return [alerts.length, mail.length, db.contentReport.rows[0].remindedHours ?? null];
  };
  assert.deepEqual(await tell({ kind: 'photo', targetId: PHOTO }), [1, 1, null], 'another night’s photo');
  assert.equal(db.contentReport.rows[0].eventId, 'winter', 'and it leads admins to the right one');
  assert.equal(held().place, 'The photos from Winter Social', 'named by the gallery it’s in');
  assert.deepEqual(await tell({ kind: 'member', targetId: 'sam' }), [1, 1, null], 'a member isn’t a night’s');
  assert.deepEqual(await tell({ kind: 'room', targetId: 'g1' }), [1, 1, null], 'nor is this group');
  service.addGallery('cmtrial', { event: { slug: 'trial', title: 'Trial' } });
  assert.deepEqual(await tell({ kind: 'photo', targetId: 'cmtrial' }), [0, 0, 0], 'this one is');
  await db.chatRoom.create({ data: { id: 'evt', kind: 'EVENT', eventId: 'trial', title: null } });
  assert.deepEqual(await tell({ kind: 'room', targetId: 'evt', eventId: 'winter' }), [0, 0, 0]);
  service.addGallery('cmtrial2', { event: { slug: 'trial', title: 'Trial' } });
  service.down = true;
  assert.deepEqual(await quietly(t, () => tell({ kind: 'photo', targetId: 'cmtrial2' })), [1, 1, null], 'can’t be checked: they’re told');
});

test('the address of someone else’s picture leads nowhere', async () => {
  await send({ kind: 'member', targetId: 'sam' });
  await db.user.create({ data: { id: 'alex', firstName: 'Alex', email: 'a@example.com', avatarUrl: 'https://cdn.example/avatars/avx.jpg', avatarPhotoId: 'avx' } });
  service.addMember('avx', 'alex');
  service.addMember('private1', 'alex', { kind: 'private' });
  for (const id of ['av1', 'pic1', 'private1']) {
    const res = await send({ kind: 'member', targetId: 'alex', picture: `https://cdn.example/avatars/${id}.jpg` });
    assert.deepEqual([res.status, res.json.hidden], [200, false], id);
    assert.equal(db.contentReport.rows.at(-1).heldPhotoId, null);
    db.contentReport.rows.pop();
  }
  assert.ok(row(db.user, 'alex').avatarUrl);
  assert.equal(db.heldPhoto.rows.length, 1);
});

test('the picture they saw has been changed, but is still stored: that one is hidden, not the new one', async () => {
  service.addMember('av0', 'sam');
  service.addMember('pic0', 'room-g1');
  const member = await send({ kind: 'member', targetId: 'sam', picture: 'https://cdn.example/avatars/av0.jpg' });
  const room = await send({ kind: 'room', targetId: 'g1', picture: 'https://photos.example/api/member-photos/pic0/avatar' });
  assert.deepEqual([member.json.hidden, room.json.hidden], [true, true]);
  assert.deepEqual([...service.members.values()].filter((p) => p.kind === 'avatar').map((p) => p.id), ['av1', 'pic1']);
  assert.deepEqual([row(db.user, 'sam').avatarUrl, row(db.chatRoom, 'g1').photoUrl], [FACE, PICTURE]);
  assert.deepEqual(db.heldPhoto.rows.map((h) => [h.targetId, h.senderId]), [['sam', 'sam'], ['g1', null]], 'who set the group’s earlier one isn’t known');
  for (const { id } of [...db.contentReport.rows]) assert.equal((await deal('dismiss', id)).status, 200);
  assert.deepEqual([row(db.user, 'sam').avatarUrl, row(db.chatRoom, 'g1').photoUrl], [FACE, PICTURE]);
});

test('a replaced group picture is deleted, whichever address it had', async () => {
  db.chatRoomMember = { findUnique: async () => ({ isAdmin: true }) };
  const form = new FormData();
  form.append('file', new Blob(['square'], { type: 'image/png' }), 'square.png');
  assert.equal((await call(roomPicture, { body: form, token: await appToken(boss), params: { roomId: 'g1' } })).status, 200);
  assert.equal(service.members.has('pic1'), false);
});

// ---- kept copies ----

test('a chat shows only the photos its senders added', async () => {
  await db.chatRoom.create({ data: { id: 'community', kind: 'COMMUNITY' } });
  await send({ kind: 'member', targetId: 'sam', reason: UNDER_18 });
  service.addMember('kits', 'kit', { kind: 'private' });
  service.addMember('sams', 'sam', { kind: 'private' });
  service.addMember('reported', 'kit', { kind: 'private' });
  await db.heldPhoto.create({ data: { id: 'h9', imageUrl: 'pinstripe:reported', senderId: 'kit' } });
  const openIt = async (imageUrl) => {
    const message = await db.chatMessage.create({ data: { roomId: 'community', userId: 'kit', imageUrl } });
    const headers = { Authorization: `Bearer ${await appToken(boss)}` };
    return (await chatImage(new Request('https://x/', { headers }), { params: Promise.resolve({ messageId: message.id }) })).status;
  };
  assert.equal(await openIt('pinstripe:kits'), 200);
  for (const ref of [held().keptRef, 'pinstripe:sams', 'pinstripe:reported', 'pinstripe:none']) assert.equal(await openIt(ref), 404, ref);
});

test('pictures that can’t be finished don’t hold up the others', async (t) => {
  const old = (n) => new Date(Date.now() - 3600_000 + n);
  for (let n = 1; n <= 7; n += 1) {
    service.addMember(`stuck${n}`, 'held-photos');
    await db.heldPhoto.create({ data: { id: `h${n}`, kind: 'PROFILE', imageUrl: `pinstripe:stuck${n}`, targetId: `u${n}`, heldAt: old(n), triedAt: old(n) } });
  }
  const { fetch } = service;
  globalThis.fetch = async (url, init) => (/stuck[1-6]\/file/.test(url) ? Response.json({ success: false }, { status: 503 }) : fetch(url, init));
  await quietly(t, () => finishHeldPictures());
  assert.equal(row(db.heldPhoto, 'h7').hiddenAt, null, 'five at a time');
  await quietly(t, () => finishHeldPictures());
  assert.ok(row(db.heldPhoto, 'h7').hiddenAt);
});

test('its file isn’t there: finished, with no copy', async () => {
  service.lost.add('av1');
  await send({ kind: 'member', targetId: 'sam', reason: UNDER_18 });
  assert.ok(held().hiddenAt);
  assert.equal(service.members.has('av1'), false, 'nothing is left at its public address');
  const [locked] = (await lists()).locked;
  assert.deepEqual([locked.hidden, locked.kept], [true, false]);
});

test('the copy has gone before it was checked: it’s made again', async (t) => {
  service.spoil = true;
  await quietly(t, () => send({ kind: 'member', targetId: 'sam' }));
  service.spoil = false;
  Object.assign(held(), { keptRef: 'pinstripe:nowhere', fingerprint: 'x' });
  assert.equal(await finishHeldPictures(new Date(Date.now() + 600_000)), 1);
  assert.equal(service.members.get(held().keptRef.replace('pinstripe:', '')).bytes, 'bytes of av1');
});

// ---- cards ----

test('a link’s card with one of our photos is kept for minutes, and never shows a hidden one', async () => {
  const image = async (id) => {
    const res = await cardImage(new Request('https://x/'), { params: Promise.resolve({ id }) });
    return [res.status, res.headers.get('cache-control')];
  };
  globalThis.fetch = async () => new Response('jpeg', { headers: { 'content-type': 'image/jpeg' } });
  const card = (id, imageUrl) => db.linkPreview.create({ data: { id, url: `https://x/${id}`, kind: 'night', title: 'Night', imageUrl } });
  await card('ours', CDN);
  await card('face', FACE);
  await card('theirs', 'https://elsewhere.example/a.jpg');
  for (const id of ['ours', 'face']) assert.deepEqual(await image(id), [200, 'public, max-age=300, s-maxage=300'], id);
  assert.match((await image('theirs'))[1], /604800/);
  await db.heldPhoto.create({ data: { imageUrl: `gallery:${PHOTO}`, kind: 'GALLERY' } });
  await db.heldPhoto.create({ data: { imageUrl: 'pinstripe:av1', kind: 'PROFILE' } });
  for (const id of ['ours', 'face']) assert.deepEqual(await image(id), [404, 'no-store'], id);
});

// ---- two things at once, or cut off half way ----

const later = (minutes = 10) => new Date(Date.now() + minutes * 60_000);
// Runs `then` once the photo service has answered the first request like this.
const after = (match, then) => {
  const { fetch } = service;
  let waiting = true;
  globalThis.fetch = async (url, init) => {
    const res = await fetch(url, init);
    if (waiting && match(String(url), init?.method || 'GET')) {
      waiting = false;
      await then();
    }
    return res;
  };
};

test('put back while someone else is saying under 18: it’s hidden again, not only marked as locked', async () => {
  await sendPhoto();
  const [{ id }] = db.contentReport.rows;
  after((url, method) => method === 'GET' && url.endsWith(`/photos/${PHOTO}`), () => deal('dismiss', id));
  assert.equal((await sendPhoto(UNDER_18, sam)).json.hidden, true);
  assert.ok(held().lockedAt && !held().releasedAt);
  assert.deepEqual([shown(), row(db.event, 'winter').coverImageUrl, row(db.event, 'winter').featuredPhotoIds.length], [[], null, 2]);
});

test('locked just as it goes back on the pages: it leaves them again', async () => {
  await sendPhoto();
  const { update } = db.event;
  db.event.update = async (query) => {
    db.event.update = update;
    await sendPhoto(UNDER_18, sam);
    return update(query);
  };
  await deal('dismiss');
  assert.ok(held().lockedAt && !held().releasedAt);
  assert.deepEqual([shown(), row(db.event, 'winter').coverImageUrl, row(db.event, 'winter').featuredPhotoIds], [[], null, ['cmgalleryphoto2', 'cmgalleryphoto3']]);
});

test('a photo is copied before the photo service hides it', async () => {
  await sendPhoto();
  const checked = service.asked.findIndex((asked) => /^GET .*member-photos\/kept\d+\/file$/.test(asked));
  assert.ok(checked >= 0 && checked < service.asked.indexOf(`DELETE /api/photos/${PHOTO}`), 'and checked');
});

test('each picture has its own report: the one it’s about is locked, and whoever set that one is stopped', async () => {
  await send({ kind: 'room', targetId: 'g1', reason: `${PRIVACY}: he’s 15` });
  const first = db.contentReport.rows[0];
  service.addMember('pic2', 'room-g1');
  Object.assign(row(db.chatRoom, 'g1'), { photoUrl: 'https://cdn.example/avatars/pic2.jpg', photoSetById: 'boss', photoSetAt: new Date() });
  await send({ kind: 'room', targetId: 'g1' }, sam);
  assert.equal(db.heldPhoto.rows.length, 2);
  assert.equal((await deal('lock', first.id)).status, 200);
  const [one, two] = db.heldPhoto.rows;
  assert.deepEqual([one.imageUrl, Boolean(one.lockedAt), two.imageUrl, Boolean(two.lockedAt)], ['pinstripe:pic1', true, 'pinstripe:pic2', false]);
  assert.deepEqual([Boolean(row(db.user, 'sam').chatBannedAt), row(db.user, 'boss').chatBannedAt], [true, null]);
  await deal('dismiss', db.contentReport.rows[1].id);
  assert.deepEqual(db.contentReport.rows.map((r) => r.status), ['OPEN', 'DISMISSED'], 'the locked one still waits for a reference');
});

test('the same member reports one picture and then another: both are kept, and both can be dealt with', async () => {
  await send({ kind: 'member', targetId: 'sam', reason: UNDER_18 });
  service.addMember('av2', 'sam');
  Object.assign(row(db.user, 'sam'), { avatarUrl: 'https://cdn.example/avatars/av2.jpg', avatarPhotoId: 'av2' });
  assert.equal((await send({ kind: 'member', targetId: 'sam', reason: EXPLICIT })).json.hidden, true);
  for (const r of db.contentReport.rows) Object.assign(r, { reporter: r.reporterId ? row(db.user, r.reporterId) : null, againBy: r.againById ? row(db.user, r.againById) : null });
  const data = await lists();
  assert.deepEqual([data.locked.map((p) => p.photoId.slice(0, 4)), data.contentReports.length], [['kept'], 1]);
  const [listed] = data.contentReports;
  assert.deepEqual([listed.reason, listed.reporter.id, listed.picture.canPutBack], [EXPLICIT, 'kit', true]);
  assert.equal((await send({ kind: 'member', targetId: 'sam', reason: EXPLICIT })).status, 409, 'once each');
  assert.equal((await deal('dismiss', listed.id)).status, 200);
  assert.equal(db.contentReport.rows.find((r) => r.reason === UNDER_18).status, 'OPEN');
  assert.ok(row(db.user, 'sam').avatarUrl);
});

test('how they behave and what their picture shows are two reports', async () => {
  await send({ kind: 'member', targetId: 'sam' });
  assert.equal((await send({ kind: 'member', targetId: 'sam', reason: 'Harassment or bullying' })).status, 200);
  assert.equal((await send({ kind: 'member', targetId: 'sam', reason: 'Hate or abuse' })).status, 409);
  const picture = (await lists()).contentReports.find((r) => r.picture);
  await deal('dismiss', picture.id);
  assert.deepEqual((await lists()).contentReports.map((r) => r.reason), ['Harassment or bullying']);
});

test('a page still showing a picture the authorities have been told about: a report from there closes nothing else', async () => {
  await send({ kind: 'member', targetId: 'sam', reason: UNDER_18 });
  Object.assign(held(), { reportedAt: new Date(), reference: 'x' });
  db.contentReport.rows[0].status = 'ACTIONED';
  service.addMember('av2', 'sam');
  Object.assign(row(db.user, 'sam'), { avatarUrl: 'https://cdn.example/avatars/av2.jpg', avatarPhotoId: 'av2' });
  await send({ kind: 'member', targetId: 'sam' }, boss);
  alerts.length = 0;
  await send({ kind: 'member', targetId: 'sam', picture: FACE }, await db.user.create({ data: { id: 'bo', firstName: 'Bo', email: 'bo@example.com', emailVerifiedAt: new Date(), betaApprovedAt: new Date() } }));
  assert.deepEqual([alerts.length, (await lists()).contentReports.length], [0, 1]);
});

test('hidden already, and the page has stopped showing it: someone who says under 18 still locks it', async () => {
  for (const [kind, targetId] of [['member', 'sam'], ['room', 'g1']]) {
    await send({ kind, targetId });
    assert.equal((await send({ kind, targetId, reason: UNDER_18 }, boss)).json.hidden, true, kind);
  }
  assert.ok(db.heldPhoto.rows.every((h) => h.lockedAt));
  assert.ok(row(db.user, 'sam').chatBannedAt);
});

test('no picture there, and the last one was removed for good: a new report isn’t taken for one about that', async () => {
  await send({ kind: 'member', targetId: 'sam' });
  await deal('remove');
  alerts.length = 0;
  const res = await send({ kind: 'member', targetId: 'sam', reason: `${PRIVACY}: my address is in the bio` }, boss);
  assert.deepEqual([res.json.hidden, alerts.length, (await lists()).contentReports.length], [false, 1, 1]);
});

test('nor is one that says under 18: it’s about something new, and whoever set the old one isn’t stopped', async () => {
  await send({ kind: 'room', targetId: 'g1' });
  await deal('remove');
  alerts.length = 0;
  assert.equal((await send({ kind: 'room', targetId: 'g1', reason: UNDER_18 }, boss)).json.hidden, false);
  assert.deepEqual([held().lockedAt, row(db.user, 'sam').chatBannedAt, alerts.length, (await lists()).contentReports[0].under18], [null, null, 1, true]);
  assert.equal((await send({ kind: 'room', targetId: 'g1', reason: UNDER_18, picture: PICTURE }, kit)).json.hidden, true);
  assert.ok(held().lockedAt, 'unless they were looking at that very picture');
});

test('the picture they saw has gone: an older one that’s hidden isn’t taken for it', async () => {
  await send({ kind: 'room', targetId: 'g1' });
  Object.assign(row(db.chatRoom, 'g1'), { photoUrl: null });
  const res = await send({ kind: 'room', targetId: 'g1', reason: UNDER_18, picture: 'https://cdn.example/avatars/pic7.jpg' }, boss);
  assert.equal(res.json.hidden, false);
  assert.deepEqual([held().lockedAt, row(db.user, 'sam').chatBannedAt], [null, null]);
  assert.match(db.contentReport.rows.at(-1).reason, /had been changed by the time/);
});

test('put back but not shown again yet, then said to be under 18: it’s locked, and never shows', async (t) => {
  for (const [kind, targetId, table, picture] of [['member', 'sam', db.user, () => row(db.user, 'sam').avatarUrl], ['room', 'g1', db.chatRoom, () => row(db.chatRoom, 'g1').photoUrl]]) {
    for (const seen of [null, kind === 'member' ? FACE : PICTURE]) {
      db.heldPhoto.rows.length = 0;
      db.contentReport.rows.length = 0;
      service.addMember('av1', 'sam');
      service.addMember('pic1', 'room-g1');
      Object.assign(row(db.user, 'sam'), { avatarUrl: FACE, avatarPhotoId: 'av1' });
      Object.assign(row(db.chatRoom, 'g1'), { photoUrl: PICTURE, photoSetById: 'sam' });
      await send({ kind, targetId });
      const { updateMany } = table;
      table.updateMany = async () => {
        table.updateMany = updateMany;
        throw new Error('The database went away.');
      };
      await quietly(t, () => deal('dismiss'));
      assert.ok(held().releasedAt && !picture());
      assert.equal((await send({ kind, targetId, reason: UNDER_18, picture: seen }, boss)).json.hidden, true, `${kind} ${seen}`);
      await finishHeldPictures(later());
      assert.deepEqual([Boolean(held().lockedAt), held().releasedAt, picture()], [true, null, null]);
    }
  }
});

test('it turns up at the photo service late, after nothing was found: the next check takes it down', async (t) => {
  await sendPhoto();
  const { fetch } = service;
  let arrives;
  globalThis.fetch = async (url, init) => {
    if (!String(url).endsWith('/upload')) return fetch(url, init);
    arrives = () => fetch(url, init);
    throw new DOMException('Timed out', 'TimeoutError');
  };
  assert.equal((await quietly(t, () => deal('dismiss'))).status, 502);
  globalThis.fetch = fetch;
  await arrives();
  assert.equal(shown().length, 1);
  await finishHeldPictures(later());
  assert.deepEqual(shown(), []);
});

test('the check can’t reach the photo service, more than once: it still remembers what to look for', async (t) => {
  await sendPhoto();
  service.unheard = 1;
  const { fetch } = service;
  const cut = () => (globalThis.fetch = async (url, init) => (String(url).includes('/photos?') ? Promise.reject(new TypeError('fetch failed')) : fetch(url, init)));
  cut();
  await quietly(t, () => deal('dismiss'));
  const hour = 60;
  assert.equal(await finishHeldPictures(later(hour)), 0);
  // Nor does an admin’s own second try, twenty minutes on, forget it.
  const began = new Date(Date.now() - 20 * 60_000);
  Object.assign(held(), { triedAt: began, returningAt: began });
  service.gallery.get(shown()[0][0]).createdAt = began.toISOString();
  assert.equal((await quietly(t, () => deal('dismiss'))).status, 502);
  assert.equal(shown().length, 1);
  globalThis.fetch = fetch;
  await finishHeldPictures(later(2 * hour));
  assert.deepEqual(shown(), []);
});

test('an admin tries again just as the check begins: only one of them goes on', async (t) => {
  await sendPhoto();
  service.unheard = 1;
  const { fetch } = service;
  globalThis.fetch = async (url, init) => (String(url).includes('/photos?') ? Promise.reject(new TypeError('fetch failed')) : fetch(url, init));
  await quietly(t, () => deal('dismiss'));
  globalThis.fetch = fetch;
  held().triedAt = new Date(Date.now() - 3 * 60_000);
  const { findMany } = db.heldPhoto;
  // The check has read what's waiting, and the admin's request goes first.
  let put;
  db.heldPhoto.findMany = async (query) => {
    const rows = await findMany(query);
    if (query.take === 5) put = await deal('dismiss', db.contentReport.rows[0].id);
    return rows;
  };
  await finishHeldPictures();
  db.heldPhoto.findMany = findMany;
  assert.equal(put.status, 200);
  assert.deepEqual([shown().length, Boolean(held().releasedAt)], [1, true]);
});

test('and if the check goes first, the admin is asked to wait', async () => {
  await sendPhoto();
  Object.assign(held(), { triedAt: new Date(0), returningAt: new Date(0) });
  const { findUnique } = db.heldPhoto;
  db.heldPhoto.findUnique = async (query) => {
    db.heldPhoto.findUnique = findUnique;
    const was = await findUnique(query);
    held().triedAt = new Date();
    return was;
  };
  const res = await deal('dismiss', db.contentReport.rows[0].id);
  assert.deepEqual([res.status, shown()], [409, []]);
  assert.match(res.json.error, /being put back already/);
});

test('said to be under 18 as it goes back: that report isn’t dismissed with the others', async () => {
  await sendPhoto();
  const { update } = db.event;
  db.event.update = async (query) => {
    db.event.update = update;
    await sendPhoto(UNDER_18, sam);
    return update(query);
  };
  assert.equal((await deal('dismiss')).status, 409);
  assert.deepEqual(db.contentReport.rows.map((r) => r.status), ['OPEN', 'OPEN']);
});

test('the same as an admin removes it, or says it’s dealt with', async () => {
  for (const action of ['remove', 'resolve']) {
    db.heldPhoto.rows.length = 0;
    db.contentReport.rows.length = 0;
    service.addGallery(PHOTO);
    await sendPhoto();
    const { findUnique } = db.heldPhoto;
    db.heldPhoto.findUnique = async (query) => {
      db.heldPhoto.findUnique = findUnique;
      const was = await findUnique(query);
      await sendPhoto(UNDER_18, sam);
      return was;
    };
    assert.equal((await deal(action, db.contentReport.rows[0].id)).status, 409, action);
    assert.deepEqual([Boolean(held().lockedAt), db.contentReport.rows.map((r) => r.status)], [true, ['OPEN', 'OPEN']]);
  }
});

test('the reply to putting it back is lost: it’s taken down again, and can be tried again', async (t) => {
  await sendPhoto();
  service.unheard = 1;
  assert.equal((await quietly(t, () => deal('dismiss'))).status, 502);
  assert.deepEqual(shown(), [], 'as the admin is told');
  assert.equal((await deal('dismiss')).status, 200);
  assert.equal(shown().length, 1);
});

test('and if it can’t be taken down then, the next check does', async (t) => {
  await sendPhoto();
  service.unheard = 1;
  const { fetch } = service;
  let cut = false;
  globalThis.fetch = async (url, init) => {
    if (cut) throw new TypeError('fetch failed');
    if (String(url).endsWith('/upload')) cut = true;
    return fetch(url, init);
  };
  assert.equal((await quietly(t, () => deal('dismiss'))).status, 502);
  globalThis.fetch = fetch;
  assert.equal(shown().length, 1, 'nobody knows its new id yet');
  // Added at that very moment by the same person, and the same photo from long before.
  service.addGallery('cmother', { uploaderName: 'Alfie at the bar', originalFilename: `${PHOTO}.jpg`, createdAt: new Date().toISOString() });
  service.addGallery('cmolder', { uploaderName: 'Alfie at the bar', originalFilename: `${PHOTO}.jpg`, bytes: `bytes of ${PHOTO}` });
  await finishHeldPictures(later());
  assert.deepEqual([shown().map(([id]) => id), held().releasedAt, held().returningAt], [['cmother', 'cmolder'], null, null], 'and nobody else’s');
  for (const id of ['cmother', 'cmolder']) service.gallery.delete(id);
  assert.equal((await deal('dismiss')).status, 200);
  assert.equal(shown().length, 1);
});

test('locked after that: the stray one goes too', async (t) => {
  await sendPhoto();
  service.unheard = 1;
  const { fetch } = service;
  globalThis.fetch = async (url, init) => (String(url).includes('/photos?') ? Promise.reject(new TypeError('fetch failed')) : fetch(url, init));
  await quietly(t, () => deal('dismiss'));
  globalThis.fetch = fetch;
  await deal('lock');
  await finishHeldPictures(later());
  assert.deepEqual([shown(), Boolean(held().lockedAt)], [[], true]);
});

test('cut off after it’s back but before it’s on the pages: the next check finishes it', async (t) => {
  await send({ kind: 'member', targetId: 'sam' });
  await sendPhoto();
  for (const [name, fail] of [['user', 'updateMany'], ['event', 'updateMany']]) {
    const real = db[name][fail];
    db[name][fail] = async () => {
      db[name][fail] = real;
      throw new Error('The database went away.');
    };
  }
  for (const { id } of [...db.contentReport.rows]) assert.equal((await quietly(t, () => deal('dismiss', id))).status, 200);
  assert.deepEqual([row(db.user, 'sam').avatarUrl, row(db.event, 'winter').coverImageUrl], [null, null]);
  assert.ok(db.heldPhoto.rows.every((h) => h.releasedAt && h.keptRef), 'nothing is thrown away until it’s done');
  await finishHeldPictures(later());
  assert.ok(row(db.user, 'sam').avatarUrl && row(db.event, 'winter').coverImageUrl);
  assert.deepEqual(row(db.event, 'winter').featuredPhotoIds.length, 3);
  assert.ok(db.heldPhoto.rows.every((h) => !h.keptRef && !h.returningAt));
  assert.equal(await finishHeldPictures(later(20)), 0);
});

test('removed for good: a page left open can’t put it back, nor can one that had started', async () => {
  await sendPhoto();
  const [{ id }] = db.contentReport.rows;
  after((url) => url.endsWith('/upload'), () => deal('remove', id));
  const res = await deal('dismiss', id);
  assert.equal(res.status, 409);
  assert.match(res.json.error, /removed/);
  assert.deepEqual(shown(), []);
  assert.equal((await deal('dismiss', id)).status, 409);
  assert.deepEqual([shown(), held().releasedAt], [[], null]);
  alerts.length = 0;
  assert.equal((await sendPhoto(PRIVACY, sam)).json.hidden, true, 'a page still open since before');
  assert.deepEqual([alerts.length, (await lists()).contentReports.length], [0, 0], 'there’s nothing left to decide');
});

test('they close the app before the reply: it’s hidden and the team is told', async () => {
  let answer;
  service.slow = new Promise((resolve) => (answer = resolve));
  sendPhoto();
  await new Promise((resolve) => setTimeout(resolve, 50));
  answer();
  await settled();
  assert.deepEqual([shown(), alerts.length], [[], 1]);
});

test('they’ve chosen to have no picture since: it isn’t put back on their profile', async () => {
  const as = async (who, method, body) => assert.equal((await call(avatar[method], { method, body, token: await appToken(who) })).status, 200);
  await send({ kind: 'member', targetId: 'sam' });
  service.addMember('av2', 'sam');
  await as(sam, 'PUT', { photoId: 'av2' });
  await as(sam, 'DELETE');
  assert.equal((await deal('dismiss')).status, 200);
  assert.deepEqual([row(db.user, 'sam').avatarUrl, service.members.size], [null, 1]);
});

test('its address was sent in a chat, and hidden there: reported on their profile, it goes from there as well', async () => {
  await db.heldPhoto.create({ data: { id: 'c1', kind: 'CHAT', imageUrl: 'pinstripe:av1', place: 'A chat', senderId: 'sam', senderName: 'Sam', reporterName: 'Kit' } });
  assert.equal((await send({ kind: 'member', targetId: 'sam', reason: UNDER_18 })).json.hidden, true);
  assert.deepEqual([row(db.user, 'sam').avatarUrl, service.members.has('av1'), db.heldPhoto.rows.length], [null, false, 1]);
  assert.ok(held().lockedAt && held().keptRef);
});

test('the same for a group’s picture', async () => {
  await db.chatRoom.create({ data: { id: 'c1', kind: 'COMMUNITY', title: null, photoUrl: 'https://cdn.example/avatars/pic5.jpg', photoSetById: 'boss', photoSetAt: new Date() } });
  service.addMember('pic5', 'room-c1');
  await send({ kind: 'room', targetId: 'c1' });
  assert.equal((await asAdmin(noRoomPicture, { method: 'DELETE', params: { roomId: 'c1' } })).status, 200);
  assert.equal((await deal('dismiss')).status, 200);
  assert.equal(row(db.chatRoom, 'c1').photoUrl, null);
});

test('one of their pictures is locked: an admin can still look at another', async () => {
  await send({ kind: 'member', targetId: 'sam', reason: UNDER_18 });
  service.addMember('av2', 'sam');
  Object.assign(row(db.user, 'sam'), { avatarUrl: 'https://cdn.example/avatars/av2.jpg', avatarPhotoId: 'av2' });
  await send({ kind: 'member', targetId: 'sam' }, boss);
  assert.equal((await open()).status, 200);
});

test('two pictures of one member are two reminders; a second report by a test member is none', async () => {
  await send({ kind: 'member', targetId: 'sam' });
  service.addMember('av2', 'sam');
  Object.assign(row(db.user, 'sam'), { avatarUrl: 'https://cdn.example/avatars/av2.jpg', avatarPhotoId: 'av2' });
  await send({ kind: 'member', targetId: 'sam', reason: EXPLICIT });
  const [first, second] = db.contentReport.rows;
  assert.deepEqual([first.againById, second.reporterId, second.againById], [null, null, 'kit']);
  const createdAt = new Date(Date.now() - 13 * 3600_000);
  const nobody = {}; // no such member
  Object.assign(first, { createdAt, reporter: { isTest: false }, againBy: nobody });
  Object.assign(second, { createdAt, reporter: nobody, againBy: { isTest: false } });
  assert.equal(await remindAboutReports(), 2);
  Object.assign(second, { remindedHours: null, againBy: { isTest: true } });
  assert.equal(await remindAboutReports(), 0);
});

test('shown again twice, after being cut off: it’s on the home page once', async (t) => {
  await saveHomeContent({ headline: 'Hello', heroPhoto: null, showcase: [{ id: PHOTO, src: CDN, srcSet: '', width: 4 }], eveningPhoto: null });
  await sendPhoto();
  const { updateMany } = db.heldPhoto;
  db.heldPhoto.updateMany = async (query) => {
    if (query.data.returningAt === null && query.where.releasedAt) {
      db.heldPhoto.updateMany = updateMany;
      throw new Error('The database went away.');
    }
    return updateMany(query);
  };
  assert.equal((await quietly(t, () => deal('dismiss'))).status, 200);
  assert.equal((await getHomeContent()).showcase.length, 1);
  assert.equal(await finishHeldPictures(later()), 1);
  assert.equal((await getHomeContent()).showcase.length, 1);
});

test('put back and then swapped for another: acting on the old report leaves the new one alone', async () => {
  await send({ kind: 'member', targetId: 'sam' });
  await deal('dismiss');
  await send({ kind: 'member', targetId: 'sam' }, boss);
  // Added before that report, and chosen since.
  service.addMember('av2', 'sam');
  service.members.get('av2').createdAt = '2026-01-01T00:00:00.000Z';
  Object.assign(row(db.user, 'sam'), { avatarUrl: 'https://cdn.example/avatars/av2.jpg', avatarPhotoId: 'av2' });
  for (const action of ['remove', 'lock']) assert.equal((await deal(action)).status, 409, action);
  assert.deepEqual([row(db.user, 'sam').avatarPhotoId, row(db.user, 'sam').chatBannedAt], ['av2', null]);
});

test('a chat report never puts back a profile photo that was sent there too', async () => {
  await send({ kind: 'member', targetId: 'sam' });
  const message = { id: 'm1', roomId: 'g1', userId: 'sam', imageUrl: 'pinstripe:av1', body: null, createdAt: new Date(), room: { kind: 'GROUP', title: 'Lads' } };
  await db.chatMessage.create({ data: message });
  await db.chatReport.create({ data: { id: 'c1', messageId: 'm1', message } });
  assert.equal((await call(chatAct, { body: { action: 'dismiss' }, params: { reportId: 'c1' } })).status, 200);
  assert.equal(held().releasedAt, null);
});
