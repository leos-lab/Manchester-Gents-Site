// The "what's new" story (src/lib/story.js): who sees it, and its slides.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { needsPhoto, storySlides, unanswered, whatsNewStep } from '../src/lib/story.js';
import { SCENES } from '../src/lib/storyScenes.js';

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
