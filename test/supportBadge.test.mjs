// The supporter badge (npm run test:unit): on the website's members pages, and
// nowhere the app can see it.
import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { renderToStaticMarkup } from 'react-dom/server';
import { appToken, call, cookie, db, load, reset } from './helpers/site.mjs';

// A made-up Stripe set-up for a local copy, so supporting is switched on.
Object.assign(process.env, {
  NEXTAUTH_URL: 'http://localhost:3000',
  STRIPE_SECRET_KEY: 'sk_test_madeup',
  STRIPE_PUBLISHABLE_KEY: 'pk_test_madeup',
  STRIPE_WEBHOOK_SECRET: 'whsec_madeup',
  STRIPE_PRODUCT_ID: 'prod_madeup'
});

const Wall = (await load('app/members/page.js')).default;
const Profile = (await load('app/members/[id]/page.js')).default;
const { shownSupporterIds } = await load('lib/support/members.js');

// The reads these pages and routes make beyond the helper's tables.
db.user.count = async () => db.user.rows.length;
db.user.findMany = async ({ where }) => db.user.rows.filter((row) => row.id !== where.NOT?.id);
db.userBlock.findMany = async () => [];
const night = {
  id: 'night1', slug: 'whisky-night', title: 'Whisky night', location: 'The Lodge', startTime: new Date(Date.now() + 864e5),
  capacity: null, coverImageUrl: null, coverFocus: null, featuredPhotoIds: [], galleryUrl: null, chatEnabled: true,
  published: true, isTest: false, _count: { attendees: 2 }
};
db.event = { findFirst: async () => night, findMany: async () => [night], count: async () => 0 };
db.eventSignup = { count: async () => 0, groupBy: async () => [] };

const person = (id, firstName, extra) =>
  db.user.create({ data: { id, firstName, instagramHandle: id, email: `${id}@example.com`, emailVerifiedAt: new Date(), betaApprovedAt: new Date(), _count: { eventsSignedUp: 0 }, ...extra } });
const chipsIn = (userId, extra) => db.supporter.create({ data: { userId, status: 'active', amountPence: 499, ...extra } });

let me;
beforeEach(async () => {
  reset();
  me = await person('me', 'Morgan');
  cookie.session = { user: { id: 'me', emailVerified: true } };
});

const html = async (page, { id, searchParams = {} } = {}) =>
  renderToStaticMarkup(await page({ params: Promise.resolve({ id }), searchParams: Promise.resolve(searchParams) }));

// Each tile on the wall: its link's name and whether the mark is beside it.
const tiles = async () =>
  [...(await html(Wall)).matchAll(/<a[^>]*href="\/members\/([^"]+)"[^>]*>(.*?)<\/a>/g)].map(([, id, inside]) => ({
    id,
    marked: /<svg[^>]*role="img"[^>]*aria-label="Supporter"/.test(inside),
    words: inside.replace(/<[^>]+>/g, ' ')
  }));

test('members page: the mark beside a supporter; none beside a hidden or past one; the order is the same with and without supporters', async () => {
  for (const [id, name] of [['zed', 'Zed'], ['alex', 'Alex'], ['hidden', 'Harry'], ['past', 'Pete'], ['late', 'Lee']]) await person(id, name);
  const before = await tiles();
  assert.deepEqual(before.filter((tile) => tile.marked), []);

  await chipsIn('zed');
  await chipsIn('late', { status: 'past_due' });
  await chipsIn('hidden', { shown: false });
  await chipsIn('past', { status: 'canceled' });
  const after = await tiles();
  assert.deepEqual(after.filter((tile) => tile.marked).map((tile) => tile.id), ['late', 'zed']);
  assert.deepEqual(after.map((tile) => tile.id), before.map((tile) => tile.id));
  assert.equal(after.length, 5);
  // On the wall the mark stands alone: the word isn't written out.
  assert.doesNotMatch(after.map((tile) => tile.words).join(), /Supporter/);
});

test('a member’s page: the mark and the word beside the name, your own page included', async () => {
  await person('alex', 'Alex');
  assert.doesNotMatch(await html(Profile, { id: 'alex' }), /Supporter/);
  await chipsIn('alex');
  await chipsIn('me');
  for (const [id, name] of [['alex', 'Alex'], ['me', 'Morgan']]) {
    const page = await html(Profile, { id });
    // The word is what's read out, so the mark is hidden: never "Supporter" twice.
    assert.match(page, new RegExp(`<h1[^>]*>${name}</h1><span[^>]*><svg[^>]*aria-hidden="true"[^>]*>(?:(?!</svg>).)*</svg>Supporter</span>`));
    assert.equal(page.match(/Supporter/g).length, 1);
  }
});

test('the app never hears about it: its replies, with a live supporter', async () => {
  const other = await person('alex', 'Alex');
  await chipsIn('me');
  await chipsIn('alex');
  assert.equal((await shownSupporterIds(['me', 'alex'])).size, 2, 'the website would show both');
  const signups = [me, other].map((user) => ({ userId: user.id, status: 'CONFIRMED', specialRequests: null, user }));
  const { findFirst } = db.event;
  db.event.findFirst = async () => ({ ...night, attendees: signups });
  try {
    const token = await appToken(me);
    for (const [route, params] of [
      ['app/api/v1/me/route.js', {}],
      ['app/api/v1/members/route.js', {}],
      ['app/api/v1/members/[userId]/route.js', { userId: 'alex' }],
      ['app/api/v1/events/[eventId]/route.js', { eventId: night.id }]
    ]) {
      const { GET } = await load(route);
      const { status, json } = await call(GET, { method: 'GET', token, params });
      const reply = JSON.stringify(json);
      assert.equal(status, 200, route);
      assert.match(reply, /Alex|Morgan/, `${route} answers about a supporter`);
      assert.doesNotMatch(reply, /support/i, route);
    }
  } finally {
    db.event.findFirst = findFirst;
  }
});

test('the app never hears about it: nothing of the app’s reads lib/support', () => {
  const root = fileURLToPath(new URL('../', import.meta.url));
  const files = readdirSync(path.join(root, 'app/api/v1'), { recursive: true })
    .filter((file) => file.endsWith('.js'))
    .map((file) => path.join('app/api/v1', file));
  const found = [...files, 'lib/publicProfile.js'].flatMap((file) =>
    // Every `from '…'`, `import '…'`, `import('…')` and `require('…')`.
    [...readFileSync(path.join(root, file), 'utf8').matchAll(/(?:\bfrom|\bimport|\brequire)\s*\(?\s*['"]([^'"]+)['"]/g)]
      .map(([, from]) => (from.startsWith('.') ? path.join(path.dirname(file), from) : from.replace(/^@\//, '')))
      .filter((target) => /^lib\/support(\/|$)/.test(target))
      .map((target) => `${file} → ${target}`)
  );
  // Leaving the club ends the payments: the one thing the app's account
  // deletion needs, and it says nothing back.
  assert.deepEqual(found, ['app/api/v1/me/route.js → lib/support/service']);
  const source = readFileSync(path.join(root, 'app/api/v1/me/route.js'), 'utf8');
  assert.match(source, /^import \{ paymentsEnded \} from '@\/lib\/support\/service';$/m);
});
