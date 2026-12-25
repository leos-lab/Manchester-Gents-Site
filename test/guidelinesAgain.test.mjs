// Asking members to agree again when the community guidelines change (npm run
// test:unit): who's asked and where, what's saved, and that a place they've
// already booked is never touched. How it looks is checked in a browser and
// in the app.
import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { cookie, db, load, reset } from './helpers/site.mjs';

const { GUIDELINES_VERSION, agreedToGuidelines, guidelinesDue } = await load('lib/guidelinesVersion.js');
const { SCENES } = await load('lib/storyScenes.js');
const { firstAt, storySlides, storyWaits, unanswered } = await load('components/story/slides.js');
const { default: Story } = await load('components/story/Story.js');
const { default: WhatsNew } = await load('components/story/WhatsNew.js');
const { default: CommunityTerms } = await load('components/profile/CommunityTerms.js');
const { getMemberSessionState, storyDue } = await load('lib/sessionVersion.js');
const { GET, PATCH } = await load('app/api/v1/me/route.js');
const { PATCH: saveProfile } = await load('app/api/profile/route.js');
const { POST: register } = await load('app/api/register/route.js');
const { createRsvp } = await load('lib/rsvp.js');
const app = await load('mobile/src/lib/story.js');

const PROMISES = ['termsConsentCulture', 'termsSafeSpace', 'termsNoHate', 'termsPrivacy', 'termsGuidelines'];
const promised = Object.fromEntries(PROMISES.map((key) => [key, true]));
const FIRST = new Date('2025-11-01T10:00:00Z');
const HOUR = 3_600_000;
// As every member was before this: they've agreed, to the guidelines as they were.
const EARLIER = { ...promised, termsAgreed: true, termsSignedAt: FIRST, consentUpdatedAt: FIRST };

const row = () => db.user.findUnique({ where: { id: 'me' } });
const set = (data) => db.user.update({ where: { id: 'me' }, data });
const patch = (body) => PATCH(new Request('https://x/api/v1/me', { method: 'PATCH', body: JSON.stringify(body) }));
const me = async () => (await (await GET(new Request('https://x/api/v1/me'))).json()).me;
const due = async () => storyDue(await getMemberSessionState('me'));
const words = (markup) => markup.replaceAll('&#x27;', '’').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');

beforeEach(async () => {
  reset();
  process.env.NEXTAUTH_URL = 'https://www.manchestergents.com';
  await db.user.create({
    data: { id: 'me', firstName: 'Freddie', lastName: 'Test', shareFirstName: true, email: 'me@example.com', emailVerifiedAt: FIRST, createdAt: FIRST, ageConfirmedAt: new Date(), whatsNewSeenAt: new Date(), avatarUrl: 'https://cdn.example/a.jpg', ...EARLIER }
  });
  cookie.session = { user: { id: 'me', role: 'MEMBER', emailVerified: true } };
});

test('who’s asked: members who agreed to an earlier version, until they agree to this one', () => {
  assert.equal(guidelinesDue(EARLIER), true);
  assert.equal(guidelinesDue({ ...EARLIER, guidelinesVersion: '2020-01' }), true);
  assert.equal(guidelinesDue({ ...EARLIER, guidelinesVersion: GUIDELINES_VERSION }), false);
  assert.equal(agreedToGuidelines({ ...EARLIER, guidelinesVersion: GUIDELINES_VERSION }), true);
  assert.equal(agreedToGuidelines({ termsAgreed: false, guidelinesVersion: GUIDELINES_VERSION }), false);
  // Someone who never has is asked as they book, as before: nothing was "updated" for them.
  assert.equal(guidelinesDue({ termsAgreed: false }), false);
  assert.equal(guidelinesDue(null), false);
});

test('“Not now”: left alone for 12 hours, then asked the next time they’re here', async () => {
  const now = new Date();
  assert.equal(guidelinesDue({ ...EARLIER, guidelinesLaterAt: new Date(now - 11 * HOUR) }, now), false);
  assert.equal(guidelinesDue({ ...EARLIER, guidelinesLaterAt: new Date(now - 13 * HOUR) }, now), true);

  assert.equal(await due(), 'guidelines');
  assert.equal((await patch({ guidelinesLater: true })).status, 200);
  assert.equal(await due(), null, 'on the website');
  assert.equal((await me()).guidelinesDue, false, 'and in the app');
  assert.equal((await me()).termsAgreed, false, 'which isn’t agreeing');
  assert.equal((await row()).guidelinesVersion ?? null, null);
  await set({ guidelinesLaterAt: new Date(Date.now() - 13 * HOUR) });
  assert.equal(await due(), 'guidelines');
  assert.equal((await patch({ guidelinesLater: false })).status, 400);
});

test('agreeing: the first date stays, with the new date and version beside it', async () => {
  const before = Date.now();
  assert.equal((await patch({ acceptTerms: true, guidelinesVersion: 'mine', guidelinesAgreedAt: '2001-01-01T00:00:00Z' })).status, 200);
  const saved = await row();
  assert.equal(saved.termsSignedAt.getTime(), FIRST.getTime());
  assert.equal(saved.guidelinesVersion, GUIDELINES_VERSION, 'ours, not the phone’s');
  assert.ok(saved.guidelinesAgreedAt.getTime() >= before);
  assert.equal(await due(), null);
  const theirs = await me();
  assert.deepEqual([theirs.termsAgreed, theirs.guidelinesDue, theirs.termsSignedAt], [true, false, FIRST.toISOString()]);
  assert.equal(theirs.guidelinesAgreedAt, saved.guidelinesAgreedAt.toISOString());

  // Again (an old page, or two phones): the date they agreed to this version stays too.
  await set({ guidelinesAgreedAt: new Date('2027-01-02T10:00:00Z') });
  await patch({ acceptTerms: true });
  assert.equal((await row()).guidelinesAgreedAt.toISOString(), '2027-01-02T10:00:00.000Z');
});

test('agreeing for the first time ever: both dates are now', async () => {
  await set({ ...Object.fromEntries(PROMISES.map((key) => [key, false])), termsAgreed: false, termsSignedAt: null });
  await patch({ acceptTerms: true });
  const saved = await row();
  assert.ok(saved.termsSignedAt);
  assert.equal(saved.termsSignedAt.getTime(), saved.guidelinesAgreedAt.getTime());
  for (const key of [...PROMISES, 'termsAgreed']) assert.equal(saved[key], true, key);
});

test('saving anything else never agrees for them', async () => {
  await patch({ whatsNewSeen: true, ageConfirmed: true, emailNews: true, photoNoticeAgreed: true });
  // The profile form sends the five promises with every save.
  const form = { firstName: 'Freddie', lastName: 'Test', shareFirstName: true, phoneNumber: '07700 900123', ...promised };
  assert.equal((await saveProfile(new Request('https://x/api/profile', { method: 'PATCH', body: JSON.stringify(form) }))).status, 200);
  const saved = await row();
  assert.equal(saved.phoneNumber, '07700 900123');
  assert.equal(saved.guidelinesVersion ?? null, null);
  assert.equal(saved.termsSignedAt.getTime(), FIRST.getTime());
  assert.equal(await due(), 'guidelines');
});

test('joining here: they agree as they sign up, so they’re never asked', async () => {
  await db.user.create({ data: { id: 'held', email: 'held@example.com', instagramHandle: 'held.place', isPlaceholder: true, createdAt: FIRST, guidelinesVersion: '2020-01', guidelinesLaterAt: new Date() } });
  for (const [email, instagramHandle] of [['fresh@example.com', 'fresh.face'], ['claimed@example.com', 'held.place']]) {
    const res = await register(
      new Request('https://www.manchestergents.com/api/register', {
        method: 'POST',
        headers: { host: 'www.manchestergents.com', 'cf-connecting-ip': '198.51.100.7' },
        body: JSON.stringify({
          email, instagramHandle, password: 'a-long-password', confirmPassword: 'a-long-password', firstName: 'Bertie', lastName: 'New', shareFirstName: true,
          phoneNumber: '07700900123', preferredContactMethod: 'Email', profilePhotoUrl: 'pinstripe:p', profilePhotoOriginalUrl: 'pinstripe:o', avatarChoice: 'none',
          ...promised, photoNoticeAgreed: true, ageConfirmed: true
        })
      })
    );
    assert.equal(res.status, 201);
    const joined = await db.user.findUnique({ where: { email } });
    assert.equal(joined.guidelinesVersion, GUIDELINES_VERSION);
    assert.equal(joined.guidelinesAgreedAt.getTime(), joined.termsSignedAt.getTime());
    assert.equal(joined.guidelinesLaterAt, null);
    assert.equal(guidelinesDue(joined), false);
    assert.equal((await WhatsNew({ userId: joined.id, step: 'story' })).props.guidelines, false);
  }
});

test('where it comes: in the story, straight after 18 or over; else alone, or with that question', async () => {
  const step = async (data) => {
    await set(data);
    return due();
  };
  assert.equal(await step({ whatsNewSeenAt: null, ageConfirmedAt: null }), 'story');
  assert.equal(await step({ whatsNewSeenAt: FIRST }), 'age');
  assert.equal(await step({ ageConfirmedAt: new Date() }), 'guidelines');
  assert.equal(await step({ emailVerifiedAt: null }), null, 'their email first');

  const keys = (options) => storySlides({ firstName: 'Alfie', needsPhoto: false, ...options }).map((slide) => slide.key);
  assert.deepEqual(keys({ age: true, guidelines: true }).slice(0, 3), ['age', 'guidelines', 'hello']);
  assert.deepEqual(keys({ guidelines: true }).slice(0, 2), ['guidelines', 'hello']);
  assert.deepEqual(keys({ step: 'age', guidelines: true }), ['age', 'guidelines'], 'both at once, not on two visits');
  assert.deepEqual(keys({ step: 'age' }), ['age']);
  assert.deepEqual(keys({ step: 'guidelines' }), ['guidelines']);
  assert.ok(!keys().includes('guidelines'));
  assert.equal(storyWaits('/guidelines'), true, 'they can read the page it links to');
});

test('what the page is given', async (t) => {
  const props = async (step) => (await WhatsNew({ userId: 'me', step }))?.props;
  await set({ whatsNewSeenAt: null, ageConfirmedAt: null });
  assert.equal((await props('story')).guidelines, true);
  assert.deepEqual([(await props('age')).step, (await props('age')).guidelines], ['age', true]);
  assert.equal((await props('guidelines')).step, 'guidelines');
  await patch({ acceptTerms: true });
  assert.equal((await props('story')).guidelines, false);
  assert.equal((await props('age')).guidelines, false);
  // Whatever happens, 18 or over is still asked.
  t.mock.method(db.user, 'findUnique', async () => Promise.reject(new Error('down')));
  assert.deepEqual([(await props('age')).step, (await props('age')).guidelines], ['age', false]);
});

test('the slide: what’s new, the full page in a new tab, and both answers; Skip stops at it', () => {
  const mine = { firstName: null, initial: null, night: null, met: [], photos: [] };
  const markup = renderToStaticMarkup(createElement(Story, { step: 'guidelines', mine }));
  const [slide] = storySlides({ step: 'guidelines' });
  assert.equal(slide.title, 'We’ve updated our community guidelines.');
  assert.equal(slide.text, 'There’s more on reports, private photos and complaints.');
  assert.equal(slide.secs, 0, 'waits for an answer');
  assert.equal(SCENES[slide.scene].length, 9);
  assert.match(markup, /<a[^>]*href="\/guidelines"[^>]*target="_blank"[^>]*>Read the full guidelines<\/a>/);
  for (const answer of ['I agree', 'Not now']) assert.ok(words(markup).includes(answer), answer);
  assert.equal(markup.match(/<button[^>]*class="([^"]*)"[^>]*>Not now/)?.[1], 'quiet');
  assert.doesNotMatch(markup, />Skip</);

  const slides = storySlides({ age: true, guidelines: true, news: true });
  assert.equal(slides[unanswered(slides, ['age'])].key, 'guidelines');
  assert.equal(slides[unanswered(slides, ['age', 'guidelines'])].key, 'news');
  // Nor does Back return to either once it's answered.
  assert.deepEqual([[], ['age'], ['age', 'guidelines'], ['age', 'guidelines', 'news']].map((answered) => firstAt(slides, answered)), [0, 1, 2, 2]);
});

test('the app asks in the same words', () => {
  assert.deepEqual(app.storySlides({ step: 'guidelines' }), storySlides({ step: 'guidelines' }));
});

// ---------- Booking ----------

const NIGHT = { id: 'night', slug: 'social', title: 'Social', published: true, signupDeadline: null, capacity: null, isTest: true };
const book = (attendees = []) => {
  db.event = { ...db.event, findUnique: async () => ({ ...NIGHT, attendees }) };
  db.eventSignup = { ...db.eventSignup, upsert: async ({ create }) => ({ id: 's', status: 'CONFIRMED', ...create }), count: async () => attendees.length };
  return createRsvp({ userId: 'me', eventId: 'night' });
};

test('a new booking asks them to agree first; then it goes through', async () => {
  await assert.rejects(book(), /latest community guidelines/);
  await patch({ guidelinesLater: true });
  await assert.rejects(book(), /latest community guidelines/, '“Not now” isn’t agreeing');
  await patch({ acceptTerms: true });
  assert.equal((await book()).status, 'CONFIRMED');
});

test('a place they’ve already booked stays theirs, agreed or not', async () => {
  await assert.rejects(book([{ userId: 'me' }]), /already going/, 'not told to agree to something');
});

// ---------- Their profile ----------

const terms = (user) => renderToStaticMarkup(createElement(CommunityTerms, { user: { ...promised, ...user } }));

test('the profile: one button to agree again, not the five ticks; then both dates', () => {
  const again = terms({ termsAgreed: false, termsSignedAt: FIRST.toISOString() });
  assert.match(words(again), /We’ve updated these since you agreed/);
  assert.match(again, /href="\/guidelines"/);
  assert.match(words(again), /I agree/);
  assert.doesNotMatch(again, /type="checkbox"/);

  const both = words(terms({ termsAgreed: true, termsSignedAt: FIRST.toISOString(), guidelinesAgreedAt: '2027-01-02T10:00:00Z' }));
  assert.match(both, /You agreed to them on 2 January 2027, and first on 1 November 2025\./);
  const once = words(terms({ termsAgreed: true, termsSignedAt: '2027-01-02T10:00:00Z', guidelinesAgreedAt: '2027-01-02T10:00:00Z' }));
  assert.match(once, /You agreed to them on 2 January 2027\./);

  const never = terms({ termsAgreed: false, termsSignedAt: null, termsNoHate: false });
  assert.equal(never.match(/type="checkbox"/g).length, 5);
});
