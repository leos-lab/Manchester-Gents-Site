// A member's email comes back: Amazon tells us, and the admins hear whose
// (npm run test:unit).
import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { alerts, call, db, load, reset } from './helpers/site.mjs';

const { POST } = await load('app/api/email/ses/route.js');
const OURS = 'hello@account.manchestergents.com';
const send = (event) => call(POST, { url: 'https://www.manchestergents.com/api/email/ses?k=s', body: { Type: 'Notification', Message: JSON.stringify(event) } });
const bounce = ({ type = 'Permanent', source = OURS, to = 'Kit@Example.com' } = {}) => ({ eventType: 'Bounce', mail: { source }, bounce: { bounceType: type, bouncedRecipients: [{ emailAddress: to }] } });

beforeEach(async () => {
  reset();
  process.env.SES_EVENTS_SECRET = 's';
  process.env.ACCOUNT_EMAIL_FROM = `Manchester Gents <${OURS}>`;
  await db.user.create({ data: { id: 'kit', name: 'Kit', email: 'kit@example.com', emailNews: true } });
});

test('the admins are told whose address it is, without the address', async () => {
  assert.equal((await send(bounce())).status, 200);
  assert.equal(alerts.length, 1);
  assert.equal(alerts[0].path, '/admin/member/kit');
  assert.equal(alerts[0].from, 'kit');
  assert.match(alerts[0].body, /Kit/);
  assert.doesNotMatch(alerts[0].body, /@/);
});

test('their news and account stay as they were', async () => {
  await send(bounce());
  assert.equal((await db.user.findUnique({ where: { id: 'kit' } })).emailNews, true);
});

test('a full inbox or a slow server isn’t worth telling anyone', async () => {
  await send(bounce({ type: 'Transient' }));
  assert.equal(alerts.length, 0);
});

// All three sites hold the same members and hear of every bounce.
test('only the site that sent it says so', async () => {
  await send(bounce({ source: 'hello+dev@account.manchestergents.com' }));
  assert.equal(alerts.length, 0);
});

test('an address that’s nobody’s is ignored', async () => {
  assert.equal((await send(bounce({ to: 'gone@example.com' }))).status, 200);
  assert.equal(alerts.length, 0);
});
