// The "what's new" story: who sees it, and its slides. Plain functions, no
// React (test/story.test.mjs). The website's are in components/story/slides.js.
// The app never mentions supporting the club here (App Store rules).

import { needsEmailCheck } from './emailCheck.js';
import { LINK_SCREENS } from './emailLinks.js';

// Members from the old site are asked once, on the website or here, whether
// they're 18 or over (people who join now say so as they sign up). Only an
// explicit `false`: a website from before this says nothing about it.
export const needsAge = (me) => me?.ageConfirmed === false;

// They haven't agreed to the community guidelines as they are now. A website from
// before this says nothing about it.
export const needsGuidelines = (me) => me?.guidelinesDue === true;

// Signing in, someone who's told us they're under 18 is refused: app/adults-only.js.
export const isBlocked = (error) => error?.status === 403 && error?.code === 'adults_only';

// What to open after signing in: the story once each, on the website or here,
// then the questions still unanswered, one at a time: 18 or over (with the next
// one, if that's due too), the community guidelines, then their photo. A
// website from before the story sends no `whatsNewSeenAt` at all: no story, then.
export function whatsNewStep(me) {
  if (!me) return null;
  if (me.whatsNewSeenAt === null) return 'story';
  if (needsAge(me)) return 'age';
  if (needsGuidelines(me)) return 'guidelines';
  return !me.avatarUrl && !me.avatarPromptDoneAt ? 'photo' : null;
}

// Is the app open somewhere else with either of those first two questions
// unanswered? A link or a notification can open its screen in place of them, so
// they come back over that (app/_layout.js). The rest of the story can wait for
// another day.
const NOT_OVER = ['/whats-new', '/adults-only', ...LINK_SCREENS];
// Nor does the second come over what's open to someone who hasn't agreed: the
// guidelines, where they do it, the notices, and deleting their account.
const OPEN = ['/info/guidelines-short', '/info/guidelines', '/info/privacy', '/info/photography', '/delete-account', '/forgot-password'];
export const asksAgain = (me, pathname) =>
  !needsEmailCheck(me) && !NOT_OVER.includes(pathname) && (needsAge(me) || (needsGuidelines(me) && !OPEN.includes(pathname)));

// Has the photo question still to be asked? People who've just joined answered
// it while signing up.
export const needsPhoto = (me) => !me?.avatarUrl && !(me?.newMember && me?.avatarPromptDoneAt);

// Questions that need an answer, even if it's no: Skip stops at each one, and
// nothing turns past it. The slide's place, or -1 once they're all answered.
const QUESTIONS = ['age', 'sure', 'guidelines', 'news', 'photo'];
export const unanswered = (slides, answered) => slides.findIndex(({ key }) => QUESTIONS.includes(key) && !answered.includes(key));

// Answered, these are behind them: Back stops at the slide after.
const BEHIND = ['age', 'guidelines'];
export const firstAt = (slides, answered) => Math.max(0, slides.findIndex(({ key }) => !(BEHIND.includes(key) && answered.includes(key))));

// The slides with two answers, and each one's button (components/Button.js);
// with none it's plain words. Under 18 is always red; once they've said it, it's
// the main button, so nothing nudges them to change their answer.
export const ANSWERS = {
  age: [
    ['I’m 18 or over', 'primary'],
    ['I’m under 18', 'dangerOutline']
  ],
  sure: [
    ['Yes, I’m under 18', 'dangerPrimary'],
    ['Go back', 'outline']
  ],
  adults: [
    ['Email the club', 'primary'],
    ['Close', null]
  ],
  guidelines: [
    ['See the short version', 'primary'],
    ['Sign out', null]
  ],
  news: [
    ['Yes, email me', 'primary'],
    ['No thanks', null]
  ]
};

// "I'm under 18": asked once if they're sure, as it blocks their account.
export const sure = [
  {
    key: 'sure',
    scene: 'age',
    secs: 0,
    title: 'Are you sure you’re under 18?',
    text: 'The club is for adults only, so your account will be blocked and you’ll be signed out.'
  }
];

// "Sign out" in place of agreeing to the guidelines: the way to leave for good is
// here too (app/whats-new.js). In the website's words.
export const leaving = {
  title: 'Sign out?',
  text: 'You can sign back in and agree to the guidelines whenever you like. If you’d rather leave for good, you can delete your account.'
};

// Then, and whenever they sign in again (app/adults-only.js): nothing to answer.
export const adultsOnly = [
  {
    key: 'adults',
    scene: 'age',
    secs: 0,
    title: 'Sorry, the club is for adults only.',
    text: 'You told us you’re under 18, so your account is blocked on the website and in the app. If that’s a mistake, or to ask about your account, email hello@manchestergents.com.'
  }
];

// After this they aren't the first any more.
const EARLY_UNTIL = Date.parse('2027-02-01T00:00:00Z');

// In order, for one member.
//   scene   which picture (storyScenes.js)
//   secs    how long it stays before moving on; 0 waits for an answer
//   step         'story'; or 'age', 'guidelines' or 'photo' for those questions
//                alone, or 'adults' for someone who's told us they're under 18
//   age          they've still to say they're 18 or over, so that comes first
//   guidelines   they haven't agreed to the community guidelines as they are now,
//                so that's next
//   newMember    they joined on the new site, so nothing has changed for them
//   news         they haven't said yes to news emails, so the story asks
//   needsPhoto   no public photo yet
//   reference    we hold a reference photo to offer them
export function storySlides({ step = 'story', age = false, guidelines = false, firstName, newMember = false, news = false, needsPhoto, reference, now = new Date() }) {
  if (step === 'adults') return adultsOnly;
  const photo = {
    key: 'photo',
    scene: reference ? 'photo' : 'initial',
    secs: 0,
    title: reference ? 'Use this as your profile photo?' : step === 'photo' ? 'Add your photo.' : 'Now add your photo.',
    text: reference
      ? 'It’s your reference photo, which only the team can see for now. As your profile photo, every member sees it.'
      : 'Members see it on your profile and next to your messages.'
  };
  if (step === 'photo') return [photo];
  const adult = {
    key: 'age',
    scene: 'age',
    secs: 0,
    // The space in "or over" doesn't break, so "over?" is never left on a line of its own.
    title: step === 'age' ? 'Are you 18 or\u00a0over?' : 'First, are you 18 or\u00a0over?',
    text: 'Manchester Gents nights, the website and this app are for adults only. We ask every member once.'
  };
  const guide = {
    key: 'guidelines',
    scene: 'guidelines',
    secs: 0,
    title: 'We’ve updated our community guidelines.',
    text: 'They help every gent feel safe and welcome, so you’ll need to agree to them to use the app. The short version only takes a minute.'
  };
  if (step === 'guidelines') return [guide];
  if (step === 'age') return guidelines ? [adult, guide] : [adult];
  const early = !newMember && now.getTime() < EARLY_UNTIL;
  return [
    ...(age ? [adult] : []),
    ...(guidelines ? [guide] : []),
    {
      key: 'hello',
      scene: 'hello',
      secs: 5,
      title: newMember ? `Welcome${firstName ? `, ${firstName}` : ''}.` : `Good to see you again${firstName ? `, ${firstName}` : ''}.`,
      text: newMember
        ? 'It’s good to have you with us. Here’s how Manchester Gents works.'
        : 'Manchester Gents has a new home, and you’ve just walked in. Here’s what’s changed.'
    },
    {
      key: 'night',
      scene: 'night',
      secs: 7,
      title: 'Every night has its own page.',
      text: 'See how long there is to go, who’s coming, and your place on the list. If you can’t make it, give your place back there too.'
    },
    {
      key: 'chat',
      scene: 'chat',
      secs: 7,
      title: newMember ? 'Say hello before you arrive.' : 'Our chats have moved here.',
      text: newMember
        ? 'Each night has its own chat, which opens once you’ve booked, and there’s one for the whole club.'
        : 'They used to be on Instagram. Now each night has its own chat, which opens once you’ve booked, and there’s one for the whole club.'
    },
    {
      key: 'photos',
      scene: 'photos',
      secs: 6.5,
      title: 'The photos, the morning after.',
      text: 'Every night keeps its photos in one place. Look through them, and save the ones you like.'
    },
    {
      key: 'people',
      scene: 'people',
      secs: 6.5,
      title: 'Remember who you’ve met.',
      text: newMember
        ? 'After your first night, your profile shows you the people you shared it with.'
        : 'Members have profiles now, and yours shows you the people you’ve shared a night with.'
    },
    {
      key: 'app',
      scene: 'app',
      secs: 7,
      title: early ? 'You’re one of the first on the\u00a0app.' : 'The app goes where you go.',
      text: `${early ? 'Thanks for getting in early. ' : ''}You’ll hear about new messages and nights right here, and everything’s on the website too, with the same email and password.`
    },
    ...(news
      ? [
          {
            key: 'news',
            scene: 'news',
            secs: 0,
            title: 'Shall we email you about new nights?',
            text: 'Now and then, with club news too. You can stop them any time. Emails about your account and the nights you’ve booked always arrive.'
          }
        ]
      : []),
    ...(needsPhoto ? [photo] : [])
  ];
}
