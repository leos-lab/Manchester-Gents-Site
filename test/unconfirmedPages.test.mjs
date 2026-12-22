// Pages open to everyone that show members more (home, What's on, a night, its
// photos): a member who hasn't confirmed their email gets no guests' names or
// gallery photos from the server. components/EmailCheckGate.js hides pages in
// the browser only, after their data has arrived.
import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { renderToStaticMarkup } from 'react-dom/server';
import { createElement } from 'react';
import { appToken, call, cookie, db, load, reset } from './helpers/site.mjs';

process.env.NEXT_PUBLIC_PINSTRIPE_API_URL = 'https://photos.invalid';
const GUEST = 'Secret Guest';
const PHOTO = 'secret-photo';
globalThis.fetch = async () =>
  Response.json({ success: true, data: { total: 1, photos: [{ id: PHOTO, assets: [{ provider: 'local', mediumUrl: `/${PHOTO}.webp` }] }] } });

const HOUR = 60 * 60 * 1000;
const night = {
  id: 'night1', slug: 'whisky-night', title: 'Whisky night', subtitle: null, description: null, location: 'The Lodge', startTime: null,
  endTime: null, signupDeadline: null, capacity: null, coverImageUrl: null, coverFocus: null, featuredPhotoIds: [PHOTO], galleryUrl: null,
  chatEnabled: true, published: true, isTest: false, createdAt: new Date(0), _count: { attendees: 2 }
};
const guest = { id: 'guest1', firstName: GUEST, preferredName: null, shareFirstName: true, instagramHandle: 'guest', avatarUrl: null, role: 'MEMBER', isPlaceholder: false };

// Every other table is empty.
const empty = { findUnique: async () => null, findFirst: async () => null, findMany: async () => [], count: async () => 0 };
for (const name of ['homeContent', 'photoNoticeConfig', 'comingSoonConfig', 'photo', 'notification']) db[name] ??= empty;
db.event = { ...empty, findUnique: async () => night, findFirst: async () => night, findMany: async () => [night] };
let me;
db.eventSignup = {
  ...empty,
  findUnique: async () => ({ status: 'CONFIRMED', specialRequests: null }),
  findMany: async ({ where }) => (where.userId ? [{ eventId: night.id, status: 'CONFIRMED' }] : [{ userId: guest.id, eventId: night.id, status: 'CONFIRMED', user: guest }])
};

// Everything a page hands to its components, which is what reaches the browser.
function sent(tree) {
  const seen = new WeakSet();
  return JSON.stringify(tree, (key, value) => {
    if (key === '_owner' || key === '_store') return undefined;
    if (value && typeof value === 'object') {
      if (seen.has(value)) return undefined;
      seen.add(value);
    }
    return value;
  });
}
const render = async (path, props = { params: Promise.resolve({ slug: night.slug, id: guest.id, handle: 'x' }), searchParams: Promise.resolve({}) }) =>
  sent(await (await load(path)).default(props));
const signIn = (emailVerified, role = 'MEMBER') => {
  cookie.session = { user: { id: me.id, role, firstName: 'Alfie', emailVerified } };
};

beforeEach(async () => {
  reset();
  me = await db.user.create({ data: { email: 'a@example.com', firstName: 'Alfie', instagramHandle: 'alfie', emailVerifiedAt: null } });
});

// The night before the night (who's coming), and the day after it (who came, photos).
for (const [path, hours, shows] of [
  ['app/page.js', 30, [GUEST]],
  ['app/page.js', -30, [PHOTO]],
  ['app/events/page.js', 30, ['You’re going']],
  ['app/events/page.js', -30, [PHOTO]],
  ['app/events/[slug]/page.js', 30, [GUEST]],
  ['app/events/[slug]/page.js', -30, [GUEST, PHOTO]]
]) {
  test(`${path} ${hours > 0 ? 'before' : 'after'} a night: names and photos only once confirmed`, async () => {
    night.startTime = new Date(Date.now() + hours * HOUR);
    signIn(true);
    const member = await render(path);
    for (const secret of shows) assert.ok(member.includes(secret), `a confirmed member gets ${secret}`);

    cookie.session = null;
    const visitor = await render(path);
    signIn(false);
    const unconfirmed = await render(path);
    for (const secret of [GUEST, PHOTO]) assert.ok(!unconfirmed.includes(secret), `${secret} isn’t sent`);
    assert.ok(unconfirmed.includes(night.title), 'the night itself stays public');
    assert.equal(unconfirmed, visitor, 'just what a visitor gets');
  });
}

test('members-only and admin pages send them to "Check your email" before loading anything', async () => {
  signIn(false);
  const { requireAdminPage } = await load('lib/adminPage.js');
  await assert.rejects(render('app/events/[slug]/photos/page.js'), { redirect: '/verify-email?next=%2Fevents%2Fwhisky-night%2Fphotos' });
  await assert.rejects(render('app/members/page.js'), { redirect: '/verify-email?next=%2Fmembers' });
  await assert.rejects(render('app/members/[id]/page.js'), { redirect: `/verify-email?next=%2Fmembers%2F${guest.id}` });
  signIn(false, 'ADMIN');
  await assert.rejects(requireAdminPage('/admin/door'), { redirect: '/verify-email?next=%2Fadmin%2Fdoor' });
  signIn(true, 'ADMIN');
  assert.equal((await requireAdminPage('/admin/door')).user.role, 'ADMIN');
});

test('a member’s name isn’t in the page title until they’re confirmed', async () => {
  await db.user.create({ data: guest });
  const { generateMetadata } = await load('app/members/[id]/page.js');
  const title = async () => (await generateMetadata({ params: Promise.resolve({ id: guest.id }) })).title;
  signIn(false);
  assert.equal(await title(), 'Member | Manchester Gents');
  signIn(true);
  assert.match(await title(), new RegExp(GUEST));
});

test('the app’s night: no guest list or chat until confirmed, the rest as before', async () => {
  const { GET } = await load('app/api/v1/events/[eventId]/route.js');
  night.startTime = new Date(Date.now() + 30 * HOUR);
  const attendees = [
    { userId: me.id, status: 'CONFIRMED', specialRequests: null, user: { ...guest, id: me.id, firstName: 'Alfie' } },
    { userId: guest.id, status: 'CONFIRMED', specialRequests: null, user: guest }
  ];
  const { findFirst, findUnique } = db.event;
  db.event.findFirst = db.event.findUnique = async () => ({ ...night, attendees });
  try {
    const token = await appToken(me);
    const ask = async () => (await call(GET, { method: 'GET', token, params: { eventId: night.id } })).json.event;
    const before = await ask();
    assert.deepEqual([before.attendees, before.canChat, before.attendeeCount, before.myRsvp.status], [[], false, 2, 'CONFIRMED']);
    me.emailVerifiedAt = new Date();
    const after = await ask();
    assert.deepEqual([after.attendees.length, after.canChat], [2, true]);
  } finally {
    Object.assign(db.event, { findFirst, findUnique });
  }
});

test('push tokens: registered once confirmed, and always removable', async () => {
  const { POST, DELETE } = await load('app/api/v1/push-tokens/route.js');
  const saved = [];
  db.pushToken = { upsert: async ({ create }) => saved.push(create), deleteMany: async () => ({ count: saved.splice(0).length }) };
  const token = await appToken(me);
  const body = { token: 'ExponentPushToken[abc]', platform: 'ios' };
  assert.equal((await call(POST, { token, body })).status, 403);
  assert.equal(saved.length, 0);
  me.emailVerifiedAt = new Date();
  assert.equal((await call(POST, { token, body })).status, 200);
  assert.equal(saved[0].userId, me.id);
  assert.equal((await call(DELETE, { method: 'DELETE', body })).status, 200);
  assert.equal(saved.length, 0);
});

test('"Email confirmed" while the website is coming soon points only to the app', async () => {
  const VerifyEmail = (await load('components/VerifyEmail.js')).default;
  const { isComingSoon } = await load('lib/comingSoonConfig.js');
  const html = (props) => renderToStaticMarkup(createElement(VerifyEmail, { appHref: 'mcrgents://', member: { email: 'a@example.com', verified: true }, ...props }));
  const soon = html({ appOnly: true });
  assert.match(soon, /href="mcrgents:\/\/"/);
  assert.match(soon, /The website opens soon/);
  assert.doesNotMatch(soon, /href="\/|Carry on|Taking you back/);
  assert.match(html({}), /Taking you back/);

  const at = (config) => {
    db.comingSoonConfig = { ...empty, findUnique: async () => config };
    return isComingSoon(new Date('2027-01-01T00:00:00Z'));
  };
  assert.equal(await at({ enabled: true, disableAt: null }), true);
  assert.equal(await at({ enabled: true, disableAt: new Date('2027-01-01T00:00:00Z') }), false);
  assert.equal(await at({ enabled: true, disableAt: new Date('2027-01-02T00:00:00Z') }), true);
  assert.equal(await at({ enabled: false, disableAt: null }), false);
});
