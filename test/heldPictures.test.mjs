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
const roomPicture = (await load('app/api/v1/chat/rooms/[roomId]/photo/route.js')).POST;
const chatImage = (await load('app/api/v1/chat/messages/[messageId]/image/route.js')).GET;
const cardImage = (await load('app/api/v1/link-preview/[id]/image/route.js')).GET;
const setCover = (await load('app/api/events/[eventId]/cover/route.js')).PATCH;
const { getHomeContent, saveHomeContent } = await load('lib/homeContent.js');
const { finishHeldPictures } = await load('lib/heldPictures.js');
const { keepHeldPhotos, openReports } = await load('lib/heldPhotos.js');
const { cachedGalleryJson } = await load('lib/pinstripeFetch.js');
const { deleteAllMemberPhotos } = await load('lib/pinstripeMedia.js');
const { remindAboutReports } = await load('lib/reportReminders.js');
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
  service.addGallery(PHOTO, { uploaderName: 'Alfie at the bar' });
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

test('reported for how they behave, then for the picture: the picture is hidden, and the first report’s deadline stays', async () => {
  await send({ kind: 'member', targetId: 'sam', reason: 'Harassment or bullying: at the bar' });
  const { createdAt } = db.contentReport.rows[0];
  const res = await send({ kind: 'member', targetId: 'sam', reason: EXPLICIT });
  assert.deepEqual([res.status, res.json.hidden], [200, true]);
  assert.equal(db.contentReport.rows.length, 1);
  assert.match(db.contentReport.rows[0].reason, /^Sexual or explicit content.*Harassment or bullying: at the bar/);
  assert.equal(db.contentReport.rows[0].createdAt, createdAt);
  assert.equal((await send({ kind: 'member', targetId: 'sam', reason: PRIVACY })).status, 409, 'once');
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
  assert.match(alerts[0].body, /Someone’s privacy.*hidden/);
  assert.match(mail[0].text, /hidden/);
  assert.doesNotMatch(mail[0].text + alerts[0].body, /locked|under 18/);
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
  assert.deepEqual([back.uploaderName, back.originalFilename, back.takenAt], ['Alfie at the bar', `${PHOTO}.jpg`, '2026-12-01T20:00:00.000Z'], 'as it was, with the day it was from');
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
