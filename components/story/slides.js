import { isOpenBeforeEmailCheck } from '@/lib/emailCheck';

// The "what's new" story's slides, in order, for one member. Plain functions,
// no React (test/story.test.mjs). The app's are in mobile/src/lib/story.js.
//   scene   which picture (lib/storyScenes.js)
//   secs    how long it stays before moving on; 0 waits for an answer
//   step         'story'; or 'age' or 'guidelines' for those questions alone, or
//                'adults' for someone who's told us they're under 18
//   age          they've still to say they're 18 or over, so that comes first
//   guidelines   they haven't agreed to the community guidelines as they are now
//                (lib/guidelinesVersion.js), so that's next
//   newMember    they joined on this site, so nothing has changed for them
//   news         they haven't said yes to news emails, so the story asks
//   needsPhoto   no public photo yet, so the story asks for one
//   reference    the reference photo we hold can be shown to them
//   support      supporting is open, and they don't already
//   stores       { ios, android } links once the app is out, else null
export function storySlides({ step = 'story', age = false, guidelines = false, firstName, newMember = false, news = false, needsPhoto, reference, support, stores }) {
  if (step === 'adults') return adultsOnly;
  const adult = {
    key: 'age',
    scene: 'age',
    secs: 0,
    title: step === 'age' ? 'Are you 18 or over?' : 'First, are you 18 or over?',
    text: 'Manchester Gents nights, this website and the app are for adults only. We ask every member once.'
  };
  const guide = {
    key: 'guidelines',
    scene: 'guidelines',
    secs: 0,
    title: 'We’ve updated our community guidelines.',
    text: 'They help every gent feel safe and welcome, so you’ll need to agree to them to use the website. The short version only takes a minute.'
  };
  if (step === 'guidelines') return [guide];
  if (step === 'age') return guidelines ? [adult, guide] : [adult];
  const slides = [
    ...(age ? [adult] : []),
    ...(guidelines ? [guide] : []),
    {
      key: 'hello',
      scene: 'hello',
      secs: 5,
      title: newMember ? `Welcome${firstName ? `, ${firstName}` : ''}.` : `Good to see you again${firstName ? `, ${firstName}` : ''}.`,
      text: newMember
        ? 'It’s good to have you with us. Here’s how Manchester Gents works.'
        : 'Manchester Gents has a new home. Here’s what’s changed since you were last here.'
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
      secs: 7.5,
      title: 'And there’s an app.',
      text: stores
        ? 'Your nights, chats and photos, on your phone. Sign in with the same email and password.'
        : 'Your nights, chats and photos, on your phone. It’s on its way to the App Store and Google Play, and we’ll tell you when it’s there.'
    }
  ];
  // Only to those who haven't said yes already.
  if (news) {
    slides.push({
      key: 'news',
      scene: 'news',
      secs: 0,
      title: 'Shall we email you about new nights?',
      text: 'Now and then, with club news too. You can stop them any time. Emails about your account and the nights you’ve booked always arrive.'
    });
  }
  if (needsPhoto) {
    slides.push({
      key: 'photo',
      scene: reference ? 'photo' : 'initial',
      secs: 0,
      title: reference ? 'Use this as your profile photo?' : 'Now add your photo.',
      text: reference
        ? 'It’s your reference photo, which only the team can see for now. As your profile photo, every member sees it.'
        : 'Members see it on your profile and next to your messages.'
    });
  }
  if (support) {
    slides.push({
      key: 'support',
      scene: 'support',
      secs: 0,
      title: 'If the club means something to you, you can help look after it.',
      text: 'Keeping Manchester Gents going has a few costs, and some members like to chip in. If you’d rather not, nothing changes.'
    });
  }
  return slides;
}

// `mine` (Story.js) with nothing of theirs: for a question on its own.
export const NOBODY = { firstName: null, initial: null, night: null, met: [], photos: [] };

// The answers to "are you 18 or over?" and "are you sure?", and each one's
// button (components/ui/Button.js). Under 18 is always red; once they've said
// it, it's the main button, so nothing nudges them to change their answer.
export const ageAnswers = {
  age: [
    ['I’m 18 or over', 'gold'],
    ['I’m under 18', 'redLine']
  ],
  sure: [
    ['Yes, I’m under 18', 'red'],
    ['Go back', 'ghost']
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
// here too. The app says the same (mobile/src/lib/story.js).
export const leaving = [
  {
    key: 'leaving',
    scene: 'guidelines',
    secs: 0,
    title: 'Sign out?',
    text: 'You can sign back in and agree to the guidelines whenever you like. If you’d rather leave for good, you can delete your account.'
  }
];

// Then, and whenever they sign in again (app/adults-only): nothing to answer.
export const adultsOnly = [
  {
    key: 'adults',
    scene: 'age',
    secs: 0,
    title: 'Sorry, the club is for adults only.',
    text: 'You told us you’re under 18, so your account is blocked on the website and in the app. If that’s a mistake, or to ask about your account, email hello@manchestergents.com.'
  }
];

// Questions that need an answer, even if it's no: Skip stops at each one, and
// nothing turns past it. The slide's place, or -1 once they're all answered.
const QUESTIONS = ['age', 'sure', 'guidelines', 'leaving', 'news', 'photo'];
export const unanswered = (slides, answered) => slides.findIndex(({ key }) => QUESTIONS.includes(key) && !answered.includes(key));

// Answered, these are behind them: Back stops at the slide after.
const BEHIND = ['age', 'guidelines'];
export const firstAt = (slides, answered) => Math.max(0, slides.findIndex(({ key }) => !(BEHIND.includes(key) && answered.includes(key))));

// Pages the story waits behind: signing in and confirming, the notices, the
// guidelines themselves, deleting an account, supporting the club. It opens on
// the next page after them. It leaves an admin to their work too, unless they
// have guidelines to agree to.
export const storyWaits = (pathname, guidelines = false) =>
  isOpenBeforeEmailCheck(pathname) || /^\/offline(\/|$)/.test(pathname || '') || (!guidelines && /^\/admin(\/|$)/.test(pathname || ''));
