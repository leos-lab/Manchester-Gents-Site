// Agreeing to the community guidelines (npm run test:unit): nobody uses the
// website or the app until they've agreed to them as they are now, at the end of
// the short version; what's saved; what stays open; and that a place they've
// already booked is never touched. How it looks is checked in a browser and in
// the app.
import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { cookie, db, load, reset } from './helpers/site.mjs';

const { GUIDELINES_VERSION, agreedToGuidelines, guidelinesDue } = await load('lib/guidelinesVersion.js');
const { SCENES } = await load('lib/storyScenes.js');
const { firstAt, leaving, storySlides, storyWaits, unanswered } = await load('components/story/slides.js');
const { default: Story } = await load('components/story/Story.js');
const { default: WhatsNew } = await load('components/story/WhatsNew.js');
const { default: Guidelines } = await load('app/guidelines/page.js');
const { default: ShortVersion } = await load('app/guidelines/short/page.js');
const { default: DeleteAccountPage } = await load('app/delete-account/page.js');
const { guidelinesSections } = await load('lib/guidelinesContent.js');
const { guidelinesShort } = await load('lib/guidelinesShort.js');
const { default: CommunityTerms } = await load('components/profile/CommunityTerms.js');
const { getMemberSessionState, storyDue } = await load('lib/sessionVersion.js');
const { GET, PATCH } = await load('app/api/v1/me/route.js');
const { PATCH: saveProfile } = await load('app/api/profile/route.js');
const { POST: register } = await load('app/api/register/route.js');
const { createRsvp } = await load('lib/rsvp.js');
const { GET: content } = await load('app/api/v1/content/route.js');
const { termsChecklist } = await load('lib/consentContent.js');
const app = await load('mobile/src/lib/story.js');

const PROMISES = ['termsConsentCulture', 'termsSafeSpace', 'termsNoHate', 'termsPrivacy', 'termsGuidelines'];
const promised = Object.fromEntries(PROMISES.map((key) => [key, true]));
const FIRST = new Date('2025-11-01T10:00:00Z');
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

test('who’s asked: every member, until they agree to the guidelines as they are now', () => {
  assert.equal(guidelinesDue(EARLIER), true);
  assert.equal(guidelinesDue({ ...EARLIER, guidelinesVersion: '2020-01' }), true);
  assert.equal(guidelinesDue({ termsAgreed: false }), true, 'and someone who never has');
  assert.equal(guidelinesDue({ ...EARLIER, guidelinesVersion: GUIDELINES_VERSION }), false);
  assert.equal(agreedToGuidelines({ ...EARLIER, guidelinesVersion: GUIDELINES_VERSION }), true);
  assert.equal(agreedToGuidelines({ termsAgreed: false, guidelinesVersion: GUIDELINES_VERSION }), false);
  assert.equal(guidelinesDue(null), false);
});

test('“Not now” is gone: copies of the app that still send it get no error, and are asked again', async () => {
  // As the last version saved it.
  await set({ guidelinesLaterAt: new Date() });
  assert.equal(await due(), 'guidelines');
  const res = await patch({ guidelinesLater: true });
  assert.equal(res.status, 200);
  assert.deepEqual([(await res.json()).me.guidelinesDue, (await me()).guidelinesDue], [true, true]);
  assert.equal(await due(), 'guidelines');
  assert.equal((await me()).termsAgreed, false);
  assert.equal((await row()).guidelinesVersion ?? null, null);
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
  await db.user.create({ data: { id: 'held', email: 'held@example.com', instagramHandle: 'held.place', isPlaceholder: true, createdAt: FIRST, guidelinesVersion: '2020-01' } });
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
    assert.equal(guidelinesDue(joined), false);
    assert.equal((await getMemberSessionState(joined.id)).guidelinesDue, false);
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
});

test('where they are doesn’t matter, except the pages that stay open to everyone', () => {
  const open = ['/guidelines/short', '/guidelines', '/privacy', '/photo-notice', '/delete-account', '/support-the-club', '/login', '/forgot-password', '/reset-password', '/verify-email', '/offline'];
  for (const path of open) assert.equal(storyWaits(path, true), true, path);
  for (const path of ['/', '/dashboard', '/profile', '/events/social', '/chat', '/chat/12', '/members', '/notifications', '/admin', '/admin/members']) assert.equal(storyWaits(path, true), false, path);
  // Once they've agreed, the rest of the story leaves an admin to their work, as before.
  assert.equal(storyWaits('/admin'), true);
});

test('what the page is given, and that it asks even if the story can’t be loaded', async (t) => {
  const props = async (step, guidelines) => (await WhatsNew({ userId: 'me', step, guidelines }))?.props;
  await set({ whatsNewSeenAt: null, ageConfirmedAt: null });
  assert.equal((await props('story', true)).guidelines, true);
  assert.deepEqual([(await props('age', true)).step, (await props('age', true)).guidelines], ['age', true]);
  assert.deepEqual([(await props('guidelines', true)).step, (await props('guidelines', true)).guidelines], ['guidelines', true]);
  assert.equal((await props('story', false)).guidelines, false);
  assert.equal((await props('age', false)).guidelines, false);
  t.mock.method(console, 'error', () => {});
  t.mock.method(db.user, 'findUnique', async () => Promise.reject(new Error('down')));
  assert.equal((await props('age', false)).step, 'age');
  assert.equal((await props('story', true)).step, 'guidelines');
  assert.equal(await props('story', false), undefined, 'nothing to insist on');
});

test('the question: the short version or signing out, and nothing else', () => {
  const mine = { firstName: null, initial: null, night: null, met: [], photos: [] };
  const markup = renderToStaticMarkup(createElement(Story, { step: 'guidelines', guidelines: true, mine }));
  const [slide] = storySlides({ step: 'guidelines' });
  assert.equal(slide.title, 'We’ve updated our community guidelines.');
  assert.equal(slide.text, 'They help every gent feel safe and welcome, so you’ll need to agree to them to use the website. The short version only takes a minute.');
  assert.equal(slide.secs, 0, 'waits for an answer');
  assert.equal(SCENES[slide.scene].length, 9);
  assert.match(markup, /<a[^>]*href="\/guidelines\/short\?next=%2F"[^>]*>See the short version<\/a>/, 'and back to the page they were on');
  assert.equal(markup.match(/<button[^>]*class="([^"]*)"[^>]*>Sign out/)?.[1], 'quiet');
  assert.doesNotMatch(words(markup), /I agree|Not now|Skip|[Dd]elete/);

  const slides = storySlides({ age: true, guidelines: true, news: true });
  assert.equal(slides[unanswered(slides, ['age'])].key, 'guidelines');
  assert.equal(slides[unanswered(slides, ['age', 'guidelines'])].key, 'news');
  // Nor does Back return to either once it's answered.
  assert.deepEqual([[], ['age'], ['age', 'guidelines'], ['age', 'guidelines', 'news']].map((answered) => firstAt(slides, answered)), [0, 1, 2, 2]);
  assert.equal(unanswered(leaving, []), 0, 'Escape doesn’t pass “Sign out?” either');
});

test('the app asks in the same words, but for “the app”', () => {
  const [web] = storySlides({ step: 'guidelines' });
  assert.deepEqual(app.storySlides({ step: 'guidelines' }), [{ ...web, text: web.text.replace('the website', 'the app') }]);
  assert.deepEqual([app.leaving.title, app.leaving.text], [leaving[0].title, leaving[0].text]);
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
  await patch({ acceptTerms: true });
  assert.equal((await book()).status, 'CONFIRMED');
});

test('a place they’ve already booked stays theirs, agreed or not', async () => {
  await assert.rejects(book([{ userId: 'me' }]), /already going/, 'not told to agree to something');
});

// ---------- The short version, with “I agree” at the end ----------

const LEAD = 'The important bits. Every gent agrees to these.';
const NOTE = 'This is the short version. Tapping “I agree” means you agree to the full guidelines too.';
const show = async (Page, next) => renderToStaticMarkup(await Page({ searchParams: Promise.resolve({ next }) }));

test('the short version: as the club wrote it', () => {
  assert.deepEqual(guidelinesShort, {
    intro: LEAD,
    points: [
      { title: 'Be kind, and take no for an answer', text: 'If it isn’t a clear yes, it’s a no.' },
      { title: 'Keep it clean, and legal', text: 'Nothing sexual, explicit or illegal in chats, photos or profiles.' },
      { title: 'No hate, no harassment', text: 'That includes racism, homophobia, transphobia and kink shaming. How you treat members outside the club counts too.' },
      { title: 'Ask before you share a photo', text: 'Take it down if you’re asked. If someone shares a private one of you, tell us and we’ll take it down within 48 hours.' },
      { title: 'Adults only', text: 'The club is for people aged 18 and over. We report child sexual abuse to the National Crime Agency.' },
      { title: 'Tell us if something’s wrong', text: 'Use Report. We aim to look within 24 hours, and always within 48. We won’t tell them it was you.' },
      { title: 'If someone breaks these', text: 'We can remove what they posted, stop them using the chats, close their account or turn them away from nights. They can appeal.' }
    ],
    note: NOTE
  });
});

test('the page: every point, what agreeing means, the full guidelines, then “I agree”', async () => {
  const asked = await show(ShortVersion, '/events/x');
  const said = words(asked);
  const order = [LEAD, ...guidelinesShort.points.flatMap(({ title, text }) => [title, text]), 'This is the short version.', 'Read the full guidelines'].map((line) => said.indexOf(line));
  assert.ok(order.every((place, n) => place >= 0 && (n === 0 || place > order[n - 1])), order.join());
  assert.match(asked, /<a[^>]*href="\/guidelines\?next=%2Fevents%2Fx"[^>]*>Read the full guidelines<\/a>/);
  assert.equal(asked.match(/<button[^>]*>I agree<\/button>/g).length, 1);
  assert.ok(asked.indexOf('>I agree</button>') > asked.indexOf('Read the full guidelines'));

  await patch({ acceptTerms: true });
  const agreed = await show(ShortVersion);
  assert.doesNotMatch(agreed, /I agree/);
  assert.match(words(agreed), /You agreed to these on /);
  assert.match(agreed, /href="\/guidelines"[^>]*>Read the full guidelines/);
});

test('the full guidelines: nothing to agree to there, and the way back to the short version', async () => {
  const asked = await show(Guidelines, '/events/x');
  assert.match(words(asked), /We’ve updated these since you agreed to them on 1 November 2025\./);
  assert.doesNotMatch(asked, /I agree/);
  assert.ok(asked.indexOf('href="/guidelines/short?next=%2Fevents%2Fx"') > asked.indexOf(`id="${guidelinesSections.at(-1).id}"`), 'below all of it');
  await patch({ acceptTerms: true });
  assert.doesNotMatch(await show(Guidelines), /Back to the short version/);
  assert.match(words(await show(Guidelines)), /You agreed to these on /);
});

test('neither page asks a visitor, or someone who hasn’t confirmed their email', async () => {
  for (const session of [null, { user: { id: 'me', role: 'MEMBER', emailVerified: false } }]) {
    cookie.session = session;
    for (const Page of [Guidelines, ShortVersion]) assert.doesNotMatch(renderToStaticMarkup(await Page({})), /I agree|updated these|Back to the short version/);
    assert.match(renderToStaticMarkup(await Guidelines({})), /id="protecting-children"/);
  }
});

test('“I agree” comes back only to a page of ours', async () => {
  assert.match(await show(ShortVersion, 'https://evil.example'), /href="\/guidelines\?next=%2Fguidelines%2Fshort"/);
});

const root = new URL('../', import.meta.url);
const source = (path) => readFileSync(new URL(path, root), 'utf8');

test('nothing else on the website or in the app can agree for them', () => {
  const saying = ['app', 'components', 'mobile/app', 'mobile/src']
    .flatMap((folder) => readdirSync(fileURLToPath(new URL(folder, root)), { recursive: true }).map((file) => `${folder}/${file}`))
    .filter((path) => path.endsWith('.js') && !path.startsWith('app/api/') && /acceptTerms/.test(source(path)));
  assert.deepEqual(saying, ['app/guidelines/AgreeButton.js', 'mobile/app/info/[page].js']);
});

test('nobody is asked to say they’ve read them', () => {
  assert.doesNotMatch(JSON.stringify([guidelinesShort, termsChecklist]), /I’ve read|I have read/);
});

test('the app gets both, and the five promises older copies of it show as people join', async () => {
  db.event = { ...db.event, findMany: async () => [] };
  const sent = await (await content(new Request('https://x/api/v1/content'))).json();
  assert.deepEqual(sent.guidelinesShort, guidelinesShort);
  assert.deepEqual(sent.guidelinesSections, guidelinesSections);
  assert.deepEqual(sent.guidelines.map(({ key }) => key), PROMISES);
});

test('joining, on the website and in the app: the short version, and the full one a tap away', () => {
  const web = source('components/AuthForm.js');
  assert.match(web, /<GuidelinesShort \/>[\s\S]*href="\/guidelines" target="_blank">\s*Read the full guidelines[\s\S]*step === GUIDELINES_STEP \? 'I agree'/);
  assert.match(source('mobile/app/register.js'), /<ShortGuidelines short=\{short\} asks \/>[\s\S]*step === GUIDELINES \? 'I agree'/);
});

test('someone who’d rather leave can still delete their account', async () => {
  const markup = renderToStaticMarkup(await DeleteAccountPage());
  assert.match(markup, /<button[^>]*>Delete your account<\/button>/, 'here, as their profile is behind the question');
  cookie.session = null;
  assert.match(renderToStaticMarkup(await DeleteAccountPage()), /href="\/login\?redirect=%2Fdelete-account"/);
});

// ---------- Their profile ----------

const terms = (user) => renderToStaticMarkup(createElement(CommunityTerms, { user: { ...promised, ...user } }));

test('the profile: the way to the short version; then both dates', () => {
  const again = terms({ termsAgreed: false, termsSignedAt: FIRST.toISOString() });
  assert.match(words(again), /We’ve updated these since you agreed to them on 1 November 2025\./);
  assert.match(again, /<a[^>]*href="\/guidelines\/short\?next=\/profile%23community-terms"[^>]*>See the short version<\/a>/);

  const both = terms({ termsAgreed: true, termsSignedAt: FIRST.toISOString(), guidelinesAgreedAt: '2027-01-02T10:00:00Z' });
  assert.match(words(both), /You agreed to them on 2 January 2027, and first on 1 November 2025\./);
  assert.match(both, /href="\/guidelines\/short"[^>]*>Read them again/);
  const once = words(terms({ termsAgreed: true, termsSignedAt: '2027-01-02T10:00:00Z', guidelinesAgreedAt: '2027-01-02T10:00:00Z' }));
  assert.match(once, /You agreed to them on 2 January 2027\./);

  const never = terms({ termsAgreed: false, termsSignedAt: null });
  assert.doesNotMatch(never, /updated/);
  assert.match(never, /See the short version/);
});
