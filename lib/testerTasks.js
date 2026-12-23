// What testers are asked to try on /selected-beta-tester. Pure, so the page, the
// admin list, the emails and the tests all share it. The keys are saved with
// each tick and each piece of feedback: change the words freely, never a key.
export const TESTER_PATH = '/selected-beta-tester';

// Google's page for joining the Android test. Testers normally go straight to the
// store listing (the Android app link); this is for anyone it turns away.
export const ANDROID_JOIN_URL = 'https://play.google.com/apps/testing/com.manchestergents.app.uat';

export const TASK_GROUPS = [
  {
    title: 'Getting in',
    hint: 'Start here',
    where: 'app',
    tasks: [
      { key: 'sign-in-app', title: 'Sign in to the app', text: 'New to the club? Join in the app and confirm your email instead.' },
      { key: 'notifications', title: 'Allow notifications', text: 'Say yes when it asks, so you hear about messages.' },
      { key: 'profile-photo', title: 'Set your profile photo', text: 'Go to Profile, then edit it.' }
    ]
  },
  {
    title: 'Nights',
    hint: 'The 2027 nights are in there',
    where: 'app',
    tasks: [
      { key: 'rsvp', title: 'Say you’re coming to a night', text: 'Open one under What’s on and tap Count me in.' },
      { key: 'calendar', title: 'Add it to your calendar', text: 'Check the date, time and place are right.' }
    ]
  },
  {
    title: 'Chat',
    hint: 'Best with another tester',
    where: 'app',
    tasks: [
      { key: 'community-chat', title: 'Say hello in the community chat', text: 'Everyone testing can see it.' },
      { key: 'night-photo', title: 'Send a photo in a night’s chat', text: 'You’ll be in it once you’ve said you’re coming.' },
      { key: 'private-message', title: 'Message another tester privately', text: 'Did their phone tell them?' },
      { key: 'group-chat', title: 'Start a group, then leave it', text: 'Add at least one other tester.' },
      { key: 'report', title: 'Report a written message', text: 'Choose Something else and write “test”, so we know it isn’t real.' }
    ]
  },
  {
    title: 'Photos',
    hint: 'The morning after',
    where: 'app',
    tasks: [{ key: 'night-gallery', title: 'Look through a past night', text: 'Open the photos, then save one to your phone.' }]
  },
  {
    title: 'The website',
    hint: 'On a computer if you can',
    where: 'website',
    tasks: [
      { key: 'website', title: 'Look round the website', text: 'Try the nights, members and chat.' },
      { key: 'support', title: 'Support the club with a test card', text: 'Card 4242 4242 4242 4242, any future date and any three numbers. Never your own card.' }
    ]
  },
  {
    title: 'Before you go',
    hint: 'Do these last',
    where: 'app',
    tasks: [
      { key: 'give-back', title: 'Give your place back', text: 'Cancel the night you said yes to.' },
      { key: 'reset-password', title: 'Reset your password', text: 'Sign out, choose Forgot password, then sign back in.' }
    ]
  }
];

export const TASKS = TASK_GROUPS.flatMap((group) => group.tasks.map((task) => ({ ...task, where: group.where })));
const BY_KEY = new Map(TASKS.map((task) => [task.key, task]));
export const isTask = (key) => BY_KEY.has(key);

// What a piece of feedback is about. A line since taken off the list still reads.
export const taskTitle = (key) => (key ? BY_KEY.get(key)?.title || 'Something no longer on the list' : 'Anything else');

// Ticks for lines still on the list, so "9 of 15" is never "16 of 15".
export const currentTicks = (keys) => [...new Set(keys)].filter(isTask);

export const FEEDBACK_KINDS = [
  { value: 'STOPPED', label: 'It stopped me' },
  { value: 'ANNOYING', label: 'It’s annoying' },
  { value: 'IDEA', label: 'Just an idea' }
];
export const kindLabel = (kind) => FEEDBACK_KINDS.find((k) => k.value === kind)?.label || null;

export const FEEDBACK_STATUSES = [
  { value: 'NEW', label: 'New' },
  { value: 'LOOKING', label: 'Looking into it' },
  { value: 'FIXED', label: 'Fixed' }
];

// A first guess at "Where were you?", from the browser. Safari doesn't say which
// iPhone it is, so they can add that.
export function deviceGuess(userAgent = '', where = 'app') {
  const ua = String(userAgent);
  const phone = /iPhone/.test(ua) ? 'iPhone' : /iPad/.test(ua) ? 'iPad' : /Android/.test(ua) ? 'Android phone' : null;
  if (where === 'website') return `${phone || (/Macintosh/.test(ua) ? 'Mac' : /Windows/.test(ua) ? 'Windows computer' : 'Computer')}, website`;
  // On a computer while testing the app: we can't know the phone.
  return phone ? `${phone}, app` : '';
}
