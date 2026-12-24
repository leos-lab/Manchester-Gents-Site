// The "what's new" story (npm run test:unit): who sees it, its slides, and
// what it's given. How it looks and moves is checked in a browser.
import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { cookie, db, load, reset } from './helpers/site.mjs';

const empty = { findUnique: async () => null, findFirst: async () => null, findMany: async () => [], count: async () => 0, groupBy: async () => [] };
db.event ??= { ...empty };
db.eventSignup ??= { ...empty };

const { storySlides, storyWaits, unanswered } = await load('components/story/slides.js');
const { default: Story } = await load('components/story/Story.js');
const { default: WhatsNew } = await load('components/story/WhatsNew.js');
const { whatsNewStory } = await load('lib/whatsNew.js');
const { SCENES, facesFor } = await load('lib/storyScenes.js');
const { getMemberSessionState } = await load('lib/sessionVersion.js');
const { GET, PATCH } = await load('app/api/v1/me/route.js');
const { GET: story } = await load('app/api/v1/me/whats-new/route.js');

const SETTINGS = { NEXTAUTH_URL: 'http://localhost:3000', STRIPE_SECRET_KEY: 'sk_test_madeup', STRIPE_PUBLISHABLE_KEY: 'pk_test_madeup', STRIPE_WEBHOOK_SECRET: 'whsec_madeup', STRIPE_PRODUCT_ID: 'prod_madeup' };
const JOINED = new Date('2025-11-01T10:00:00Z');
const NOW = new Date('2027-01-02T12:00:00Z');
const all = { firstName: 'Alfie', news: true, needsPhoto: true, reference: true, support: true, stores: null };
const keys = (options) => storySlides({ ...all, ...options }).map((slide) => slide.key);
const words = (markup) => markup.replaceAll('&#x27;', '’').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');

beforeEach(async () => {
  reset();
  Object.assign(process.env, SETTINGS);
  Object.assign(db.event, empty);
  Object.assign(db.eventSignup, empty);
  await db.user.create({ data: { id: 'me', firstName: 'Freddie', lastName: 'Test', shareFirstName: true, email: 'me@example.com', emailVerifiedAt: JOINED, profilePhotoUrl: 'pinstripe:mine' } });
  cookie.session = { user: { id: 'me', role: 'MEMBER', emailVerified: true } };
});

test('the order: photo second to last, support last; each only for those it’s for', () => {
  assert.deepEqual(keys(), ['hello', 'night', 'chat', 'photos', 'people', 'app', 'news', 'photo', 'support']);
  assert.equal(keys({ support: false }).at(-1), 'photo');
  assert.deepEqual(keys({ needsPhoto: false }).slice(-2), ['news', 'support']);
  assert.equal(keys({ needsPhoto: false, support: false }).at(-1), 'news');
  assert.equal(keys({ news: false, needsPhoto: false, support: false }).at(-1), 'app', 'not asked once they’ve said yes');
  for (const slide of storySlides(all)) {
    assert.equal(SCENES[slide.scene].length, 9, slide.key);
    assert.equal(slide.secs === 0, ['news', 'photo', 'support'].includes(slide.key), slide.key);
  }
});

test('the words: their name, the photo they gave us, and the stores only once it’s there', () => {
  const slide = (key, options) => storySlides({ ...all, ...options }).find((each) => each.key === key);
  assert.equal(slide('hello').title, 'Good to see you again, Alfie.');
  assert.equal(slide('hello', { firstName: null }).title, 'Good to see you again.');
  assert.deepEqual([slide('photo').title, slide('photo').scene], ['Use this as your profile photo?', 'photo']);
  assert.deepEqual([slide('photo', { reference: false }).title, slide('photo', { reference: false }).scene], ['Now add your photo.', 'initial']);
  assert.match(slide('app').text, /on its way to the App Store/);
  assert.match(slide('app', { stores: { ios: 'https://a', android: null } }).text, /same email and password/);
});

test('Skip goes to the next question they haven’t answered, and leaves once there are none', () => {
  const stops = (options, answered = []) => {
    const slides = storySlides({ ...all, ...options });
    return slides[unanswered(slides, answered)]?.key ?? null;
  };
  assert.equal(stops(), 'news');
  assert.equal(stops({}, ['news']), 'photo');
  assert.equal(stops({}, ['news', 'photo']), null, 'never held for the support slide');
  assert.equal(stops({ news: false }), 'photo');
  assert.equal(stops({ news: false, needsPhoto: false }), null);
});

test('it waits behind signing in, confirming, the notices and admin', () => {
  for (const path of ['/login', '/verify-email', '/photo-notice', '/support-the-club', '/admin', '/admin/members']) assert.equal(storyWaits(path), true, path);
  for (const path of ['/', '/dashboard', '/events/social', '/chat', '/members']) assert.equal(storyWaits(path), false, path);
});

const app = await load('mobile/src/lib/story.js');
test('the app asks about news emails too, in the same words, and the photo stays last', () => {
  const slides = app.storySlides({ firstName: 'Alfie', news: true, needsPhoto: true, reference: false });
  assert.deepEqual(slides.map((s) => s.key).slice(-3), ['app', 'news', 'photo']);
  assert.deepEqual(slides.find((s) => s.key === 'news'), storySlides(all).find((s) => s.key === 'news'));
  assert.ok(!app.storySlides({ needsPhoto: false }).some((s) => s.key === 'news'));
  assert.deepEqual(app.storySlides({ step: 'photo', news: true, needsPhoto: true }).map((s) => s.key), ['photo']);
});

const options = { news: true, mine: { firstName: 'Freddie', initial: 'F', night: null, met: [], photos: [] }, needsPhoto: true, referencePhoto: '/api/member-photos/mine?v=medium', support: true, stores: null };
const render = (extra) => renderToStaticMarkup(createElement(Story, { ...options, ...extra }));

test('their own photo, their initial, and a night that isn’t made up', () => {
  const markup = render();
  assert.match(markup, /<img src="\/api\/member-photos\/mine\?v=medium"/);
  for (const text of ['Use this photo', 'Choose another', 'Not now, show my initial', 'Yes, email me', 'No thanks', 'Eleven days until your next night, Freddie.', 'Support the club']) assert.ok(words(markup).includes(text), text);
  const without = words(render({ referencePhoto: null, support: false, mine: { ...options.mine, night: { sentence: 'This Friday: the January Social.', sub: 'Doors at seven.' } } }));
  for (const text of ['Choose a photo', 'This Friday: the January Social.']) assert.ok(without.includes(text), text);
  assert.doesNotMatch(without, /Use this photo|Support the club|Eleven days/);
});

test('news emails: “No thanks” is plain text under the Yes button, like “Not now” for the photo', () => {
  const classOf = (label) => render({ referencePhoto: null }).match(new RegExp(`<button[^>]*class="([^"]*)"[^>]*>(?:<i[^>]*>[^<]*</i>)?${label}`))?.[1];
  assert.ok(classOf('Not now, show my initial'));
  assert.equal(classOf('No thanks'), classOf('Not now, show my initial'));
  assert.notEqual(classOf('Yes, email me'), classOf('No thanks'));
});

test('with nothing after the app slide, it ends with a way in', () => {
  assert.ok(words(render({ news: false, needsPhoto: false, support: false })).includes('See your evenings'));
  assert.ok(!words(render()).includes('See your evenings'));
});

test('faces: the people they’ve met and plain lights for the rest; stand-ins only for someone who’s met nobody', () => {
  assert.deepEqual(facesFor([{ initial: 'Z', avatarUrl: null }]), [{ initial: 'Z', avatarUrl: null }, ...Array(7).fill(null)]);
  assert.equal(facesFor([]).filter(Boolean).length, 8);
});

test('what it’s given: names as the member uses them, and stand-ins when a part fails', async (t) => {
  const mine = () => whatsNewStory('me', NOW);
  assert.deepEqual(await mine(), { firstName: 'Freddie', initial: 'F', night: null, met: [], photos: [] });

  await db.user.update({ where: { id: 'me' }, data: { preferredName: 'Alfie' } });
  await db.user.create({ data: { id: 'sam', firstName: 'Sam', lastName: 'Hill', shareFirstName: true } });
  db.eventSignup.groupBy = async () => [{ userId: 'sam', _count: { _all: 2 } }];
  db.event.findMany = async ({ where }) => (where.startTime.gte ? [{ id: 'e', title: 'January Social', location: 'The Lodge', startTime: new Date('2027-01-15T19:00:00Z'), createdAt: JOINED }] : []);
  const full = await mine();
  assert.deepEqual([full.firstName, full.initial, full.met], ['Alfie', 'A', [{ initial: 'S', avatarUrl: null }]]);
  assert.match(full.night.sentence, /January Social, Alfie\.$/);

  t.mock.method(console, 'error', () => {});
  db.event.findMany = db.eventSignup.groupBy = async () => Promise.reject(new Error('down'));
  assert.deepEqual(await mine(), { firstName: 'Alfie', initial: 'A', night: null, met: [], photos: [] });
});

test('the page: support only for those who don’t already; nothing at all if it can’t be loaded', async (t) => {
  const props = async () => (await WhatsNew({ userId: 'me' }))?.props;
  assert.deepEqual([(await props()).support, (await props()).needsPhoto, (await props()).referencePhoto], [true, true, '/api/member-photos/mine?v=medium']);
  await db.supporter.create({ data: { userId: 'me', stripeCustomerId: 'cus', status: 'active', amountPence: 499 } });
  await db.user.update({ where: { id: 'me' }, data: { avatarUrl: 'https://cdn.example/a.jpg' } });
  assert.deepEqual([(await props()).support, (await props()).needsPhoto], [false, false]);
  t.mock.method(console, 'error', () => {});
  t.mock.method(db.user, 'findUnique', async () => Promise.reject(new Error('down')));
  assert.equal(await props(), undefined);
});

test('news emails: asked until they’ve said yes', async () => {
  const asked = async () => (await WhatsNew({ userId: 'me' })).props.news;
  assert.equal(await asked(), true);
  assert.equal((await PATCH(new Request('https://x/api/v1/me', { method: 'PATCH', body: JSON.stringify({ emailNews: true }) }))).status, 200);
  assert.equal(await asked(), false);
});

test('seen once, on the website or in the app', async () => {
  const me = async () => (await (await GET(new Request('https://x/api/v1/me'))).json()).me;
  const patch = (body) => PATCH(new Request('https://x/api/v1/me', { method: 'PATCH', body: JSON.stringify(body) }));
  assert.equal((await me()).whatsNewSeenAt, null);
  assert.equal((await getMemberSessionState('me')).whatsNewSeen, false);
  assert.equal((await patch({ whatsNewSeen: true })).status, 200);
  const first = (await me()).whatsNewSeenAt;
  assert.ok(first);
  assert.equal((await getMemberSessionState('me')).whatsNewSeen, true);
  assert.equal((await me()).avatarPromptDoneAt ?? null, null, 'the photo question is separate');
  await patch({ whatsNewSeen: true });
  assert.equal((await me()).whatsNewSeenAt, first, 'the first time is kept');
});

test('the app’s copy never mentions supporting the club', async () => {
  const res = await story(new Request('https://x/api/v1/me/whats-new'));
  assert.equal(res.status, 200);
  assert.deepEqual(Object.keys(await res.json()).sort(), ['firstName', 'initial', 'met', 'night', 'photos']);
});

test('the website and the app draw the same pictures', () => {
  const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
  assert.equal(read('mobile/src/lib/storyScenes.js'), read('lib/storyScenes.js'));
});

test('someone who’s just joined: a welcome, with nothing about before, no photo asked twice and no ask for money', async () => {
  const said = storySlides({ ...all, newMember: true }).flatMap((slide) => [slide.title, slide.text]).join(' ');
  assert.match(said, /^Welcome, Alfie\. /);
  assert.equal(storySlides({ ...all, newMember: true, firstName: null })[0].title, 'Welcome.');
  assert.doesNotMatch(said, /again|changed|moved|used to|new home|profiles now/);

  const props = async () => (await WhatsNew({ userId: 'me' })).props;
  await db.user.update({ where: { id: 'me' }, data: { ageConfirmedAt: NOW, avatarPromptDoneAt: null } });
  assert.deepEqual([(await props()).newMember, (await props()).needsPhoto, (await props()).support], [true, true, false]);
  await db.user.update({ where: { id: 'me' }, data: { avatarPromptDoneAt: NOW } });
  assert.equal((await props()).needsPhoto, false);
  assert.equal((await (await GET(new Request('https://x/api/v1/me'))).json()).me.newMember, true);
  // A member from the old site is still asked, whatever they said in the app before.
  await db.user.update({ where: { id: 'me' }, data: { ageConfirmedAt: null } });
  assert.deepEqual([(await props()).newMember, (await props()).needsPhoto, (await props()).support], [false, true, true]);
});

test('it can always be marked as seen, even when a name setting is out of step', async () => {
  const patch = (body) => PATCH(new Request('https://x/api/v1/me', { method: 'PATCH', body: JSON.stringify(body) }));
  await db.user.update({ where: { id: 'me' }, data: { shareFirstName: false, preferredName: null } });
  assert.equal((await patch({ whatsNewSeen: true, avatarPromptDone: true })).status, 200);
  assert.ok((await db.user.findUnique({ where: { id: 'me' } })).whatsNewSeenAt);
  assert.equal((await patch({ shareFirstName: false })).status, 400, 'choosing that still needs a preferred name');
});
