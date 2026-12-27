// "I'm under 18" (npm run test:unit): the admins hear of it, once, without a
// name, and the alert opens that member's page.
import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { alerts, appToken, call, cookie, db, load, reset } from './helpers/site.mjs';
import { renderToStaticMarkup } from 'react-dom/server';
import { atOnce } from './helpers/atOnce.mjs';
import { webPushPath } from '../lib/webPushRules.js';

const { PATCH } = await load('app/api/v1/me/route.js');
const { DELETE: unblock } = await load('app/api/admin/members/[userId]/under-18/route.js');
const { settled } = await load('lib/analytics/afterReply.js');
const { default: NotificationsPage } = await load('app/notifications/page.js');
const row = () => db.user.rows.find((each) => each.id === 'alfie');
const say = async (token, body = { under18: true }) => call(PATCH, { method: 'PATCH', body, token: token || (await appToken(row())) });

const join = () => db.user.create({ data: { id: 'alfie', firstName: 'Alfie', lastName: 'Example', shareFirstName: true, email: 'alfie@example.com', instagramHandle: 'alfie.example', emailVerifiedAt: new Date(), ageConfirmedAt: null, under18At: null } });

beforeEach(async () => {
  reset();
  await join();
});

test('every admin gets a priority alert, with no name, that opens the member', async () => {
  assert.equal((await say()).status, 200);
  await settled();
  assert.deepEqual(alerts, [
    {
      title: 'Someone needs checking',
      body: 'A member has told us they’re under 18, so their account is blocked. Open this to see what to do.',
      path: '/admin/member/alfie',
      from: 'alfie',
      urgent: true
    }
  ]);
  assert.doesNotMatch(alerts[0].title + alerts[0].body, /alfie|example/i);
});

test('one alert, however many times the answer is sent, even at once', async () => {
  const token = await appToken(row());
  const both = () => say(token);
  const tried = await atOnce({
    db,
    arrange: async () => {
      reset();
      await join();
    },
    first: both,
    second: both,
    check: async ({ step }) => {
      await settled();
      assert.equal(alerts.length, 1, `step ${step}`);
      assert.ok(row().under18At);
    }
  });
  assert.ok(tried > 3);
  await say(token);
  await settled();
  assert.equal(alerts.length, 1);
});

test('nothing else they save tells anyone', async () => {
  await say(null, { ageConfirmed: true, whatsNewSeen: true });
  await settled();
  assert.equal(alerts.length, 0);
});

test('unblocked, then they say it again: that’s a new one to check', async () => {
  await say();
  cookie.admin = { user: { id: 'boss', role: 'ADMIN' } };
  assert.equal((await call(unblock, { method: 'DELETE', params: { userId: 'alfie' } })).status, 200);
  await say();
  await settled();
  assert.equal(alerts.length, 2);
});

test('on the website, the notification opens their admin page', () => {
  assert.equal(webPushPath({ path: '/admin/member/alfie' }), '/admin/members/alfie');
  assert.equal(webPushPath({ path: '/admin/member/a b' }), '/admin/members/a%20b');
  assert.equal(webPushPath({ path: '/admin/member' }), '/admin');
});

test('and so does the same one in the list of notifications', async () => {
  await db.user.create({ data: { id: 'boss', role: 'ADMIN' } });
  cookie.session = { user: { id: 'boss', role: 'ADMIN', emailVerified: true } };
  for (const path of ['/admin/member/alfie', '/admin/reports', '/admin/members']) await db.notification.create({ data: { userId: 'boss', title: 'T', body: 'B', path } });
  const html = renderToStaticMarkup(await NotificationsPage());
  for (const href of ['/admin/members/alfie', '/admin/chat-reports', '/admin']) assert.ok(html.includes(`href="${href}"`), href);
});
