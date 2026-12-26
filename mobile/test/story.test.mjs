// The "what's new" story (src/lib/story.js): who sees it, and its slides.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ANSWERS, adultsOnly, asksAgain, firstAt, isBlocked, leaving, needsAge, needsGuidelines, needsPhoto, storySlides, sure, unanswered, whatsNewStep } from '../src/lib/story.js';
import { SCENES } from '../src/lib/storyScenes.js';
import { shortGuidelines } from '../src/lib/shortGuidelines.js';

const SEEN = '2027-01-01T10:00:00Z';
const JAN = new Date('2027-01-05T12:00:00Z');
const all = { firstName: 'Alfie', needsPhoto: true, reference: true, now: JAN };
const keys = (options) => storySlides({ ...all, ...options }).map((slide) => slide.key);

test('the story once, then only the photo question, then nothing', () => {
  assert.equal(whatsNewStep({ whatsNewSeenAt: null, avatarPromptDoneAt: null, avatarUrl: null }), 'story');
  assert.equal(whatsNewStep({ whatsNewSeenAt: null, avatarPromptDoneAt: SEEN, avatarUrl: 'x' }), 'story');
  assert.equal(whatsNewStep({ whatsNewSeenAt: SEEN, avatarPromptDoneAt: null, avatarUrl: null }), 'photo');
  assert.equal(whatsNewStep({ whatsNewSeenAt: SEEN, avatarPromptDoneAt: null, avatarUrl: 'x' }), null);
  assert.equal(whatsNewStep({ whatsNewSeenAt: SEEN, avatarPromptDoneAt: SEEN, avatarUrl: null }), null);
});

test('a website from before the story never sends it', () => {
  assert.equal(whatsNewStep({ avatarPromptDoneAt: SEEN, avatarUrl: null }), null);
  assert.equal(whatsNewStep({ avatarPromptDoneAt: null, avatarUrl: null }), 'photo');
  assert.equal(whatsNewStep(null), null);
});

test('the order, ending on their photo; only the photo when that’s all that’s left', () => {
  assert.deepEqual(keys(), ['hello', 'night', 'chat', 'photos', 'people', 'app', 'photo']);
  assert.equal(keys({ needsPhoto: false }).at(-1), 'app');
  assert.deepEqual(keys({ step: 'photo' }), ['photo']);
  for (const slide of storySlides(all)) assert.equal(SCENES[slide.scene].length, 9, slide.key);
  assert.equal(storySlides(all).at(-1).secs, 0);
});

test('the words: their name, first on the app until February, their own photo', () => {
  const slide = (key, options) => storySlides({ ...all, ...options }).find((each) => each.key === key);
  assert.equal(slide('hello').title, 'Good to see you again, Alfie.');
  assert.equal(slide('hello', { firstName: null }).title, 'Good to see you again.');
  assert.equal(slide('app').title, 'You’re one of the first on the\u00a0app.');
  assert.equal(slide('app', { now: new Date('2027-02-01T09:00:00Z') }).title, 'The app goes where you go.');
  assert.equal(slide('photo').title, 'Use this as your profile photo?');
  assert.equal(slide('photo', { reference: false }).title, 'Now add your photo.');
  assert.equal(slide('photo', { reference: false, step: 'photo' }).title, 'Add your photo.');
});

test('Apple’s rules: never a word about supporting the club, or paying', () => {
  const words = [all, { ...all, reference: false }, { ...all, now: new Date('2027-03-01') }, { ...all, newMember: true }].flatMap((o) => storySlides(o).flatMap((s) => [s.title, s.text])).join(' ');
  assert.doesNotMatch(words, /support|chip in|£|donat|\bpay/i);
});

test('someone who’s just joined: a welcome, with nothing about before', () => {
  const said = storySlides({ ...all, newMember: true }).flatMap((slide) => [slide.title, slide.text]).join(' ');
  assert.match(said, /^Welcome, Alfie\. /);
  assert.doesNotMatch(said, /again|changed|moved|used to|new home|profiles now|one of the first|early/);
});

test('the photo question: not twice for someone who answered it while joining', () => {
  assert.equal(needsPhoto({ newMember: true, avatarPromptDoneAt: SEEN, avatarUrl: null }), false);
  assert.equal(needsPhoto({ newMember: true, avatarPromptDoneAt: null, avatarUrl: null }), true);
  assert.equal(needsPhoto({ newMember: false, avatarPromptDoneAt: SEEN, avatarUrl: null }), true);
  assert.equal(needsPhoto({ avatarPromptDoneAt: null, avatarUrl: 'x' }), false);
});

test('Skip and Android’s Back go to the next question they haven’t answered, and leave once there are none', () => {
  const stops = (options, answered = []) => {
    const slides = storySlides({ ...all, news: true, ...options });
    return slides[unanswered(slides, answered)]?.key ?? null;
  };
  assert.equal(stops(), 'news');
  assert.equal(stops({}, ['news']), 'photo');
  assert.equal(stops({}, ['news', 'photo']), null);
  assert.equal(stops({ step: 'photo' }), 'photo');
  assert.equal(stops({ news: false, needsPhoto: false }), null);
});

test('18 or over: first in the story, alone for someone who’s seen it, and not again', () => {
  assert.equal(whatsNewStep({ whatsNewSeenAt: null, ageConfirmed: false, avatarUrl: 'x' }), 'story');
  assert.equal(whatsNewStep({ whatsNewSeenAt: SEEN, ageConfirmed: false, avatarUrl: 'x' }), 'age');
  assert.equal(whatsNewStep({ whatsNewSeenAt: SEEN, ageConfirmed: false, avatarPromptDoneAt: null, avatarUrl: null }), 'age', 'before the photo question');
  assert.equal(whatsNewStep({ whatsNewSeenAt: SEEN, ageConfirmed: true, avatarUrl: 'x' }), null);
  assert.deepEqual(keys({ age: true }), ['age', ...keys()]);
  assert.deepEqual(keys({ step: 'age' }), ['age']);
  // The space in "or over" doesn't break, so "over?" is never left on a line of its own.
  assert.equal(storySlides({ ...all, age: true })[0].title, 'First, are you 18 or\u00a0over?');
  assert.equal(storySlides({ step: 'age' })[0].title, 'Are you 18 or\u00a0over?');
  assert.equal(storySlides({ step: 'age' })[0].secs, 0);
});

test('18 or over: a website from before the question says nothing about it, so it isn’t asked', () => {
  assert.equal(needsAge({ whatsNewSeenAt: SEEN }), false);
  assert.equal(needsAge(null), false);
  assert.equal(needsAge({ ageConfirmed: false }), true);
  assert.equal(whatsNewStep({ whatsNewSeenAt: SEEN, avatarUrl: 'x' }), null);
});

test('18 or over: neither Skip nor Android’s Back gets past it, or past “are you sure?”', () => {
  const slides = storySlides({ ...all, news: true, age: true });
  assert.equal(unanswered(slides, []), 0);
  assert.equal(slides[unanswered(slides, ['age'])].key, 'news');
  assert.equal(unanswered(storySlides({ step: 'age' }), []), 0);
  assert.equal(unanswered(sure, []), 0);
  for (const { scene } of [slides[0], sure[0], adultsOnly[0]]) assert.equal(SCENES[scene].length, 9);
});

test('under 18: signing in says their account is blocked, on a screen that asks nothing', () => {
  assert.deepEqual(storySlides({ step: 'adults' }), adultsOnly);
  assert.equal(unanswered(adultsOnly, []), -1, 'Android’s Back closes it');
  assert.match(`${adultsOnly[0].title} ${adultsOnly[0].text}`, /adults only.*under 18.*blocked.*hello@manchestergents\.com/);
  assert.equal(isBlocked({ status: 403, code: 'adults_only' }), true);
  for (const error of [null, { status: 401 }, { status: 403 }, { status: 403, code: 'email_unverified' }]) assert.equal(isBlocked(error), false);
});

// A link or a notification opens its screen over the question, or in its place.
test('the 18-or-over question can’t be left behind', () => {
  const old = { emailVerified: true, ageConfirmed: false, whatsNewSeenAt: null };
  for (const path of ['/home', '/events', '/events/event/spring-social', '/chats', '/chat/12', '/notifications', '/']) assert.equal(asksAgain(old, path), true, path);
  // Seen the story, or not, it's the same question.
  assert.equal(asksAgain({ ...old, whatsNewSeenAt: '2026-12-20T10:00:00Z' }, '/home'), true);
  // It's up already, they've just been told, or they're finishing something from an email.
  for (const path of ['/whats-new', '/adults-only', '/verify-email', '/reset-password', '/unsubscribe']) assert.equal(asksAgain(old, path), false, path);
});

test('nobody else is asked again', () => {
  for (const me of [null, undefined, { emailVerified: true, ageConfirmed: true, whatsNewSeenAt: null }, { emailVerified: true, whatsNewSeenAt: null }, { emailVerified: false, ageConfirmed: false, whatsNewSeenAt: null }]) {
    assert.equal(asksAgain(me, '/home'), false, JSON.stringify(me));
  }
});

// ---------- New community guidelines ----------

test('new community guidelines: after 18 or over, before the photo, and with that first question if both are due', () => {
  const seen = { whatsNewSeenAt: SEEN, ageConfirmed: true, avatarUrl: 'x', guidelinesDue: true };
  assert.equal(whatsNewStep(seen), 'guidelines');
  assert.equal(whatsNewStep({ ...seen, avatarUrl: null, avatarPromptDoneAt: null }), 'guidelines');
  assert.equal(whatsNewStep({ ...seen, ageConfirmed: false }), 'age');
  assert.equal(whatsNewStep({ ...seen, whatsNewSeenAt: null }), 'story');
  assert.equal(whatsNewStep({ ...seen, guidelinesDue: false }), null, 'once they’ve agreed');
  assert.deepEqual(keys({ age: true, guidelines: true }).slice(0, 3), ['age', 'guidelines', 'hello']);
  assert.deepEqual(keys({ step: 'age', guidelines: true }), ['age', 'guidelines']);
  assert.deepEqual(keys({ step: 'guidelines' }), ['guidelines']);
  assert.equal(SCENES.guidelines.length, 9);
});

test('new community guidelines: a website from before them says nothing, so they aren’t asked', () => {
  assert.equal(needsGuidelines({ whatsNewSeenAt: SEEN }), false);
  assert.equal(needsGuidelines(null), false);
});

test('new community guidelines: Skip and Android’s Back stop there, and nothing goes back past an answer', () => {
  const slides = storySlides({ ...all, news: true, age: true, guidelines: true });
  assert.equal(slides[unanswered(slides, ['age'])].key, 'guidelines');
  assert.equal(slides[unanswered(slides, ['age', 'guidelines'])].key, 'news');
  assert.deepEqual([[], ['age'], ['age', 'guidelines'], ['age', 'guidelines', 'news']].map((answered) => firstAt(slides, answered)), [0, 1, 2, 2]);
  assert.equal(firstAt(sure, []), 0);
  assert.deepEqual(ANSWERS.guidelines, [['See the short version', 'primary'], ['Sign out', null]], 'no “Not now”, and they agree at the end of the short version, not here');
  assert.match(leaving.text, /delete your account/, 'offered once they tap “Sign out”');
});

test('new community guidelines: the question can’t be left behind either, but for what stays open without agreeing', () => {
  const due = { emailVerified: true, ageConfirmed: true, whatsNewSeenAt: SEEN, guidelinesDue: true };
  for (const path of ['/home', '/events/event/spring-social', '/chat/12', '/notifications', '/profile', '/edit-profile', '/rsvp', '/']) assert.equal(asksAgain(due, path), true, path);
  for (const path of ['/whats-new', '/info/guidelines-short', '/info/guidelines', '/info/privacy', '/info/photography', '/delete-account', '/forgot-password', '/reset-password', '/verify-email', '/unsubscribe', '/adults-only']) assert.equal(asksAgain(due, path), false, path);
  assert.equal(asksAgain({ ...due, guidelinesDue: false }, '/home'), false);
  assert.equal(asksAgain({ ...due, emailVerified: false }, '/home'), false, 'their email first');
  // 18 or over is only ever answered on its own screen.
  assert.equal(asksAgain({ ...due, ageConfirmed: false }, '/info/guidelines-short'), true);
});

test('the short version: from the website, or its five promises if that’s older', () => {
  const short = { intro: 'i', points: [{ title: 't', text: 'x' }], note: 'n' };
  assert.equal(shortGuidelines({ guidelinesShort: short, guidelines: [] }), short);
  assert.deepEqual(shortGuidelines({ guidelines: [{ key: 'k', title: 'Respect', description: 'I’ll be kind.' }] }).points, [{ title: 'Respect', text: 'I’ll be kind.' }]);
  assert.equal(shortGuidelines({ guidelines: [] }), null);
  assert.equal(shortGuidelines(null), null);
});

test('under 18: outlined in red, then the main button once they’re asked if they’re sure', () => {
  assert.deepEqual(ANSWERS.age, [
    ['I’m 18 or over', 'primary'],
    ['I’m under 18', 'dangerOutline']
  ]);
  assert.deepEqual(ANSWERS.sure, [
    ['Yes, I’m under 18', 'dangerPrimary'],
    ['Go back', 'outline']
  ]);
  // The quiet answers stay plain words.
  assert.deepEqual([ANSWERS.adults[1], ANSWERS.news[1]], [['Close', null], ['No thanks', null]]);
});
