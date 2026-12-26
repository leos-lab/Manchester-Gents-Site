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

const { adultsOnly, ageAnswers, storySlides, storyWaits, sure, unanswered } = await load('components/story/slides.js');
const { default: Story } = await load('components/story/Story.js');
const { default: WhatsNew } = await load('components/story/WhatsNew.js');
const { isNewMember, whatsNewStory } = await load('lib/whatsNew.js');
const { SCENES, facesFor } = await load('lib/storyScenes.js');
const { getMemberSessionState, storyDue } = await load('lib/sessionVersion.js');
const { GET, PATCH } = await load('app/api/v1/me/route.js');
const { GET: story } = await load('app/api/v1/me/whats-new/route.js');
const { POST: register } = await load('app/api/register/route.js');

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
  await db.user.create({ data: { id: 'me', firstName: 'Freddie', lastName: 'Test', shareFirstName: true, email: 'me@example.com', emailVerifiedAt: JOINED, createdAt: JOINED, profilePhotoUrl: 'pinstripe:mine' } });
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
  const props = async () => (await WhatsNew({ userId: 'me', step: 'story' }))?.props;
  assert.deepEqual([(await props()).support, (await props()).needsPhoto, (await props()).referencePhoto], [true, true, '/api/member-photos/mine?v=medium']);
  await db.supporter.create({ data: { userId: 'me', stripeCustomerId: 'cus', status: 'active', amountPence: 499 } });
  await db.user.update({ where: { id: 'me' }, data: { avatarUrl: 'https://cdn.example/a.jpg' } });
  assert.deepEqual([(await props()).support, (await props()).needsPhoto], [false, false]);
  t.mock.method(console, 'error', () => {});
  t.mock.method(db.user, 'findUnique', async () => Promise.reject(new Error('down')));
  assert.equal(await props(), undefined);
});

test('news emails: asked until they’ve said yes', async () => {
  const asked = async () => (await WhatsNew({ userId: 'me', step: 'story' })).props.news;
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

  const props = async () => (await WhatsNew({ userId: 'me', step: 'story' })).props;
  await db.user.update({ where: { id: 'me' }, data: { createdAt: NOW, ageConfirmedAt: NOW, avatarPromptDoneAt: null } });
  assert.deepEqual([(await props()).newMember, (await props()).needsPhoto, (await props()).support], [true, true, false]);
  await db.user.update({ where: { id: 'me' }, data: { avatarPromptDoneAt: NOW } });
  assert.equal((await props()).needsPhoto, false);
  assert.equal((await (await GET(new Request('https://x/api/v1/me'))).json()).me.newMember, true);
  // A member from the old site is still asked, whatever they said in the app
  // before, and whether or not they've said they're 18 or over since.
  for (const ageConfirmedAt of [null, NOW]) {
    await db.user.update({ where: { id: 'me' }, data: { createdAt: JOINED, ageConfirmedAt } });
    assert.deepEqual([(await props()).newMember, (await props()).needsPhoto, (await props()).support], [false, true, true]);
  }
});

test('it can always be marked as seen, even when a name setting is out of step', async () => {
  const patch = (body) => PATCH(new Request('https://x/api/v1/me', { method: 'PATCH', body: JSON.stringify(body) }));
  await db.user.update({ where: { id: 'me' }, data: { shareFirstName: false, preferredName: null } });
  assert.equal((await patch({ whatsNewSeen: true, avatarPromptDone: true })).status, 200);
  assert.ok((await db.user.findUnique({ where: { id: 'me' } })).whatsNewSeenAt);
  assert.equal((await patch({ shareFirstName: false })).status, 400, 'choosing that still needs a preferred name');
});

// ---------- 18 or over: asked once of members from the old site ----------

const LIVE = 'https://www.manchestergents.com';
const patch = (body) => PATCH(new Request('https://x/api/v1/me', { method: 'PATCH', body: JSON.stringify(body) }));
const me = async () => (await (await GET(new Request('https://x/api/v1/me'))).json()).me;
const dateKept = async () => (await db.user.findUnique({ where: { id: 'me' } })).ageConfirmedAt ?? null;

test('18 or over: asked before anything else, and on its own of someone who’s seen the story', () => {
  assert.deepEqual(keys({ age: true }), ['age', ...keys()]);
  assert.ok(!keys().includes('age'), 'not once they’ve answered');
  assert.deepEqual(keys({ step: 'age', age: true }), ['age']);
  const [first] = storySlides({ ...all, age: true });
  const [alone] = storySlides({ step: 'age' });
  assert.deepEqual([first.title, alone.title], ['First, are you 18 or over?', 'Are you 18 or over?']);
  assert.match(first.text, /^Manchester Gents nights, this website and the app are for adults only\./, 'as at sign-up');
  assert.equal(first.secs, 0, 'waits for an answer');
  assert.equal(SCENES[first.scene].length, 9);
});

test('18 or over: Skip can’t pass it; “under 18” is checked once, and says what happens', () => {
  const slides = storySlides({ ...all, age: true });
  assert.equal(unanswered(slides, []), 0);
  assert.equal(slides[unanswered(slides, ['age'])].key, 'news');
  assert.equal(sure.length, 1);
  assert.equal(unanswered(sure, []), 0, 'nor past being asked if they’re sure');
  assert.match(`${sure[0].title} ${sure[0].text}`, /sure you’re under 18\?.*blocked.*signed out/);
  // Where it leads, and where signing in again does (app/adults-only).
  assert.deepEqual(storySlides({ step: 'adults' }), adultsOnly);
  assert.match(`${adultsOnly[0].title} ${adultsOnly[0].text}`, /adults only.*under 18.*blocked.*hello@manchestergents\.com/);
  for (const [slide] of [sure, adultsOnly]) {
    assert.equal(slide.secs, 0);
    assert.equal(SCENES[slide.scene].length, 9);
  }
  assert.equal(storyWaits('/adults-only'), false);
});

test('18 or over: both answers are buttons, “under 18” outlined in red, and no Skip or Back', () => {
  const markup = render({ step: 'age', mine: { ...options.mine, firstName: null, initial: null } });
  assert.ok(words(markup).includes('I’m 18 or over'));
  const classOf = (label) => markup.match(new RegExp(`<button[^>]*class="([^"]*)"[^>]*>${label}`))?.[1];
  assert.equal(classOf('I’m 18 or over'), 'btn gold');
  assert.equal(classOf('I’m under 18'), 'btn redLine');
  assert.doesNotMatch(markup, />Skip</);
  assert.doesNotMatch(words(markup), /Get it for|No thanks|See your evenings/);
  assert.ok(words(render({ age: true })).includes('First, are you 18 or over?'));
});

test('are they sure: “Yes, I’m under 18” is the main button, so nothing nudges them to change their answer', () => {
  assert.deepEqual(ageAnswers.sure, [
    ['Yes, I’m under 18', 'red'],
    ['Go back', 'ghost'] // never turns gold under the pointer, as 'line' does
  ]);
  assert.deepEqual(ageAnswers.age, [
    ['I’m 18 or over', 'gold'],
    ['I’m under 18', 'redLine']
  ]);
});

test('new or from the old site: by when they said so, not whether', async () => {
  const HOUR = 3_600_000;
  assert.equal(isNewMember({ createdAt: NOW, ageConfirmedAt: NOW }), true);
  assert.equal(isNewMember({ createdAt: new Date(NOW.getTime() + 4000), ageConfirmedAt: NOW }), true, 'saved a moment after they ticked it');
  assert.equal(isNewMember({ createdAt: JOINED, ageConfirmedAt: null }), false);
  assert.equal(isNewMember({ createdAt: JOINED, ageConfirmedAt: NOW }), false, 'from the old site, and has now said so');
  assert.equal(isNewMember({ createdAt: new Date(NOW.getTime() - 25 * HOUR), ageConfirmedAt: NOW }), false);
  assert.equal(isNewMember(null), false);
});

test('joining here: never asked again, and a welcome, also in place of an old placeholder', async () => {
  const joining = (email, instagramHandle) =>
    register(
      new Request('https://www.manchestergents.com/api/register', {
        method: 'POST',
        headers: { host: 'www.manchestergents.com', 'cf-connecting-ip': '198.51.100.7' },
        body: JSON.stringify({
          email, instagramHandle, password: 'a-long-password', confirmPassword: 'a-long-password', firstName: 'Bertie', lastName: 'New', shareFirstName: true,
          phoneNumber: '07700900123', preferredContactMethod: 'Email', profilePhotoUrl: 'pinstripe:p', profilePhotoOriginalUrl: 'pinstripe:o', avatarChoice: 'none',
          ...Object.fromEntries(['termsConsentCulture', 'termsSafeSpace', 'termsNoHate', 'termsPrivacy', 'termsGuidelines', 'photoNoticeAgreed', 'ageConfirmed'].map((name) => [name, true]))
        })
      })
    );
  process.env.NEXTAUTH_URL = LIVE;
  await db.user.create({ data: { id: 'held', email: 'held@example.com', instagramHandle: 'held.place', isPlaceholder: true, createdAt: JOINED, under18At: JOINED } });
  for (const [email, handle] of [['fresh@example.com', 'fresh.face'], ['claimed@example.com', 'held.place']]) {
    assert.equal((await joining(email, handle)).status, 201, handle);
    const joined = await db.user.findUnique({ where: { email } });
    assert.equal(isNewMember(joined), true, handle);
    assert.equal(joined.under18At, null, 'nothing from whoever had it before');
    assert.equal(storyDue(await getMemberSessionState(joined.id)), null, 'their email first');
    await db.user.update({ where: { email }, data: { emailVerifiedAt: NOW } });
    assert.equal(storyDue(await getMemberSessionState(joined.id)), 'story');
    const { props } = await WhatsNew({ userId: joined.id, step: 'story' });
    assert.deepEqual([props.newMember, props.age], [true, false], handle);
    await db.user.update({ where: { email }, data: { whatsNewSeenAt: NOW } });
    assert.equal(storyDue(await getMemberSessionState(joined.id)), null, handle);
  }
});

test('from the old site: asked in the story, or alone if they’ve seen it, until they’ve said so', async () => {
  process.env.NEXTAUTH_URL = LIVE;
  const due = async () => storyDue(await getMemberSessionState('me'));
  assert.equal(await due(), 'story');
  assert.equal((await WhatsNew({ userId: 'me', step: 'story' })).props.age, true);

  // Seen already, in an app or on a website from before this, which didn't ask.
  await patch({ whatsNewSeen: true });
  assert.equal(await due(), 'age');
  assert.equal((await WhatsNew({ userId: 'me', step: 'age' })).props.step, 'age');
  assert.equal((await me()).ageConfirmed, false);

  // On the website or in the app: it counts for both.
  assert.equal((await patch({ ageConfirmed: true })).status, 200);
  assert.equal(await due(), 'guidelines', 'they’ve never agreed to those (test/guidelinesAgain.test.mjs)');
  await patch({ acceptTerms: true });
  assert.equal(await due(), null);
  assert.deepEqual([(await me()).ageConfirmed, (await me()).newMember], [true, false]);
});

test('said so before the end of the story: the rest is still theirs to see, and still an old member’s', async () => {
  await patch({ ageConfirmed: true });
  const { props } = await WhatsNew({ userId: 'me', step: 'story' });
  assert.deepEqual([props.age, props.newMember, props.support], [false, false, true]);
});

test('on dev and UAT it’s only for beta testers, like the story', async () => {
  await patch({ whatsNewSeen: true });
  process.env.NEXTAUTH_URL = 'https://uat.manchestergents.com';
  assert.equal(storyDue(await getMemberSessionState('me')), null);
  await db.user.update({ where: { id: 'me' }, data: { betaApprovedAt: NOW } });
  assert.equal(storyDue(await getMemberSessionState('me')), 'age');
  assert.equal(storyDue(null), null);
});

test('the date is ours, and the first one stays', async () => {
  const before = Date.now();
  assert.equal((await patch({ ageConfirmed: true, ageConfirmedAt: '2001-01-01T00:00:00Z' })).status, 200);
  const first = await dateKept();
  assert.ok(first.getTime() >= before && first.getTime() <= Date.now());

  await db.user.update({ where: { id: 'me' }, data: { ageConfirmedAt: JOINED } });
  await patch({ ageConfirmed: true });
  assert.equal((await dateKept()).getTime(), JOINED.getTime(), 'the first is kept');

  await db.user.update({ where: { id: 'me' }, data: { ageConfirmedAt: null } });
  await patch({ ageConfirmedAt: '2001-01-01T00:00:00Z' });
  assert.equal(await dateKept(), null, 'a date alone does nothing');
  assert.equal((await patch({ ageConfirmed: false })).status, 400);
  assert.equal((await patch({ ageConfirmed: 'yes' })).status, 400);
  assert.equal(await dateKept(), null);
  // The rest of what the website and app save here doesn't answer it for them.
  await patch({ whatsNewSeen: true, avatarPromptDone: true, emailNews: true, acceptTerms: true });
  assert.equal(await dateKept(), null);
});

test('18 or over: the app asks in the same way', () => {
  const [web] = storySlides({ step: 'age' });
  const [theirs] = app.storySlides({ step: 'age' });
  // The same words: the app only keeps "or over?" together, with a space that doesn't break.
  assert.deepEqual([theirs.key, theirs.scene, theirs.secs, theirs.title.replace('\u00a0', ' ')], [web.key, web.scene, web.secs, web.title]);
  assert.match(theirs.text, /for adults only\. We ask every member once\.$/);
  assert.deepEqual(app.sure, sure);
  const said = (answers) => answers.map(([title]) => title);
  for (const key of ['age', 'sure']) assert.deepEqual(said(app.ANSWERS[key]), said(ageAnswers[key]), 'the same answers, in the same order');
  assert.deepEqual(app.adultsOnly, adultsOnly);
});
