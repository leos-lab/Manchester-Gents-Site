// Reported chat photos on the website: who can open one, and what an admin can
// do about it, through the real routes.
import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { appToken, call, cookie, db, load, notices, reset } from './helpers/site.mjs';

const act = (await load('app/api/admin/chat-reports/[reportId]/route.js')).POST;
const look = (await load('app/api/admin/chat-reports/[reportId]/photo/route.js')).GET;
const mark = (await load('app/api/admin/held-photos/[id]/route.js')).POST;
const memberPhoto = (await load('app/api/member-photos/[photoId]/route.js')).GET;
const { keepHeldPhotos, openReports } = await load('lib/heldPhotos.js');
const { UNDER_18 } = await load('lib/reportReasons.js');

const sessionQuery = db.$queryRaw;
const REF = 'pinstripe:ph1';
const asked = [];
let released = [];
globalThis.fetch = async (url, options = {}) => {
  asked.push({ url: String(url), method: options.method || 'GET', body: options.body });
  if (/\/file\?/.test(String(url))) return new Response('jpeg', { headers: { 'Content-Type': 'image/jpeg' } });
  return Response.json({ success: true, data: { id: 'ph1', memberRef: 'sender', kind: 'chat' } });
};
Object.assign(process.env, { PINSTRIPE_MANAGEMENT_TOKEN: 'test', PINSTRIPE_API_URL: 'https://photos.invalid' });

async function reported({ reason = 'Spam or scam', held = {} } = {}) {
  const sender = await db.user.create({ data: { id: 'sender', firstName: 'Kit', lastName: 'Marlow', email: 'kit@example.com', chatBannedAt: null } });
  const message = await db.chatMessage.create({ data: { id: 'm1', roomId: 'room', userId: 'sender', kind: 'IMAGE', imageUrl: REF, body: 'hi', deletedAt: new Date(), room: { kind: 'COMMUNITY' }, reports: [{ reason }] } });
  await db.chatReport.create({ data: { id: 'r1', messageId: 'm1', reason, message } });
  await db.heldPhoto.create({ data: { id: 'h1', imageUrl: REF, messageId: 'm1', senderId: 'sender', hiddenIds: ['m1'], ...held } });
  return { sender, message };
}
const request = (handler, body) => call(handler, { method: body ? 'POST' : 'GET', body, params: { reportId: 'r1', id: 'h1', photoId: 'ph1' } });

beforeEach(() => {
  reset();
  asked.length = 0;
  released = [];
  cookie.admin = { user: { id: 'boss', name: 'Graham Pike', role: 'ADMIN' } };
  // Only releasePhoto uses raw SQL here.
  db.$queryRaw = async (strings, ...values) => {
    if (!strings.join('').includes('HeldPhoto')) return sessionQuery(strings, ...values);
    const h = db.heldPhoto.rows[0];
    if (h.lockedAt || h.releasedAt) return [];
    h.releasedAt = new Date();
    released.push(h.id);
    return [{ heldId: h.id, id: 'm1', roomId: 'room' }];
  };
});

test('looking: an admin’s choice, noted, and never kept by the browser', async () => {
  await reported();
  const res = await request(look);
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('cache-control'), 'private, no-store');
  assert.equal(db.heldPhoto.rows[0].viewedById, 'boss');
  cookie.admin = null;
  assert.equal((await request(look)).status, 401);
});

test('under 18: it’s refused, and nothing is fetched, however it was said', async () => {
  await reported({ held: { lockedAt: new Date() } });
  assert.equal((await request(look)).status, 403);
  db.heldPhoto.rows[0].lockedAt = null;
  db.chatMessage.rows[0].reports[0].reason = `${UNDER_18}: looks 15`;
  assert.equal((await request(look)).status, 403);
  assert.deepEqual(asked, []);
});

test('locked: no action puts it back, removes it or bans anew', async () => {
  await reported({ held: { lockedAt: new Date() } });
  for (const action of ['dismiss', 'remove', 'remove_and_ban', 'lock']) assert.equal((await request(act, { action })).status, 409, action);
  assert.equal(db.chatReport.rows[0].status, 'OPEN');
  assert.deepEqual(released, []);
});

test('putting it back, or leaving it out', async () => {
  await reported();
  assert.equal((await request(act, { action: 'dismiss' })).status, 200);
  assert.deepEqual(released, ['h1']);
  assert.deepEqual(notices, [{ type: 'message_created', roomId: 'room', messageId: 'm1' }]);
  assert.equal(db.chatReport.rows[0].status, 'DISMISSED');
  // Reported again, and removed this time: held once more.
  assert.equal((await request(act, { action: 'remove' })).status, 200);
  assert.equal(db.heldPhoto.rows[0].releasedAt, null);
  assert.ok(db.chatMessage.rows[0].deletedAt);
});

test('an admin can lock one too: its sender is stopped from posting', async () => {
  await reported();
  assert.equal((await request(act, { action: 'lock' })).status, 200);
  const [h] = db.heldPhoto.rows;
  assert.ok(h.lockedAt);
  assert.equal(h.senderEmail, 'kit@example.com');
  assert.ok(db.user.rows[0].chatBannedAt);
  assert.equal((await request(look)).status, 403);
  assert.ok(notices.some((n) => n.type === 'user_changed' && n.userId === 'sender'));
});

test('reported to the authorities: needs their reference, and it stays locked', async () => {
  await reported({ held: { lockedAt: new Date() } });
  assert.equal((await openReports()).waiting, 1);
  assert.equal((await request(mark, { action: 'reported', reference: ' ' })).status, 400);
  assert.equal((await request(mark, { action: 'reported', reference: 'IWF-1' })).status, 200);
  assert.ok(db.heldPhoto.rows[0].lockedAt);
  assert.equal(db.heldPhoto.rows[0].reference, 'IWF-1');
  assert.equal((await openReports()).waiting, 0);
});

test('a reported photo has no back door: not for its sender or an admin', async () => {
  const { sender } = await reported();
  const admin = await db.user.create({ data: { id: 'boss', firstName: 'Graham', role: 'ADMIN' } });
  const open = async (user) => (await call(memberPhoto, { method: 'GET', token: await appToken(user), params: { photoId: 'ph1' } })).status;
  assert.deepEqual([await open(sender), await open(admin)], [403, 403]);
  db.heldPhoto.rows[0].releasedAt = new Date();
  assert.deepEqual([await open(sender), await open(admin)], [200, 200], 'put back, it opens as before');
});

test('deleting the sender’s account keeps the photo: it’s moved out of their name first', async () => {
  await reported({ held: { lockedAt: new Date() } });
  await db.heldPhoto.create({ data: { id: 'h2', imageUrl: 'pinstripe:fine', senderId: 'sender', releasedAt: new Date() } });
  await keepHeldPhotos('sender');
  assert.equal(asked.length, 1);
  assert.match(asked[0].url, /ph1/);
  assert.match(String(asked[0].body), /held-photos/);
});
