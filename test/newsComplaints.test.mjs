// Someone marks a news email as spam: Amazon tells us, and their news stops
// (npm run test:unit).
import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { call, db, load, reset } from './helpers/site.mjs';

const { POST } = await load('app/api/email/ses/route.js');
const SECRET = 'a-long-secret';
const news = async (id) => (await db.user.findUnique({ where: { id } })).emailNews;
const send = (body, key = SECRET) => call(POST, { url: `https://www.manchestergents.com/api/email/ses?k=${key}`, body });
const about = (message) => ({ Type: 'Notification', Message: JSON.stringify(message) });
const complaint = (...addresses) => about({ eventType: 'Complaint', complaint: { complainedRecipients: addresses.map((emailAddress) => ({ emailAddress })) } });

let fetched;
beforeEach(async () => {
  reset();
  process.env.SES_EVENTS_SECRET = SECRET;
  fetched = [];
  globalThis.fetch = async (url) => {
    fetched.push(String(url));
    return new Response('ok');
  };
  await db.user.create({ data: { id: 'kit', email: 'kit@example.com', emailNews: true } });
  await db.user.create({ data: { id: 'sam', email: 'sam@example.com', emailNews: true } });
});

test('a complaint turns that member’s news off, and nobody else’s', async () => {
  const res = await send(complaint('Kit@Example.com'));
  assert.equal(res.status, 200);
  assert.equal(await news('kit'), false);
  assert.equal(await news('sam'), true);
});

test('other events change nothing', async () => {
  const res = await send(about({ eventType: 'Bounce', bounce: { bouncedRecipients: [{ emailAddress: 'kit@example.com' }] } }));
  assert.equal(res.status, 200);
  assert.equal(await news('kit'), true);
});

test('without the secret it’s refused', async () => {
  const res = await send(complaint('kit@example.com'), 'wrong');
  assert.equal(res.status, 401);
  assert.equal(await news('kit'), true);
});

test('with no secret set up, it’s closed', async () => {
  delete process.env.SES_EVENTS_SECRET;
  assert.equal((await send(complaint('kit@example.com'), '')).status, 503);
  assert.equal(await news('kit'), true);
});

test('Amazon’s “is this you?” is answered', async () => {
  const link = 'https://sns.eu-west-2.amazonaws.com/?Action=ConfirmSubscription&Token=x';
  const res = await send({ Type: 'SubscriptionConfirmation', SubscribeURL: link });
  assert.equal(res.status, 200);
  assert.deepEqual(fetched, [link]);
});

test('it never opens a link that isn’t Amazon’s', async () => {
  for (const link of ['https://example.com/', 'http://sns.eu-west-2.amazonaws.com/', 'https://sns.eu-west-2.amazonaws.com.example.com/', 'nonsense', undefined]) {
    const res = await send({ Type: 'SubscriptionConfirmation', SubscribeURL: link });
    assert.equal(res.status, 400, String(link));
  }
  assert.deepEqual(fetched, []);
});

test('what it can’t read is refused, not an error', async () => {
  for (const body of [{ Type: 'Notification', Message: 'not json' }, { Type: 'Notification' }, null]) assert.equal((await send(body)).status, 400);
});
