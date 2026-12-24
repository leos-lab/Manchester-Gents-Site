// What saving a browser's subscription writes down (npm run test:unit). Never
// which phone or computer it is: the privacy policy says we don't keep that.
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { db, cookie, load, reset } from './helpers/site.mjs';

const { POST } = await load('app/api/v1/web-push/route.js');
// The stand-in has no `skip`, so it would call every row one too many.
db.webPushSubscription.findMany = async () => [];

beforeEach(reset);

const BODY = { endpoint: 'https://fcm.googleapis.com/fcm/send/mine', keys: { p256dh: 'B' + 'a'.repeat(86), auth: 'a'.repeat(22) } };
const save = () =>
  POST(new Request('https://club.invalid/api/v1/web-push', { method: 'POST', headers: { 'user-agent': 'Mozilla/5.0 (iPhone)' }, body: JSON.stringify(BODY) }));

test('the User-Agent isn’t saved, and one saved before is cleared', async () => {
  cookie.session = { user: { id: 'u1', role: 'MEMBER', emailVerified: true } };
  assert.equal((await save()).status, 200);
  const [row] = db.webPushSubscription.rows;
  assert.equal(row.userId, 'u1');
  assert.ok(!row.userAgent);

  row.userAgent = 'Mozilla/5.0 (saved before)';
  assert.equal((await save()).status, 200);
  assert.equal(db.webPushSubscription.rows.length, 1);
  assert.equal(db.webPushSubscription.rows[0].userAgent, null);
});
