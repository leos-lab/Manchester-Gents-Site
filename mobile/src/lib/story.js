// The "what's new" story: who sees it, and its slides. Plain functions, no
// React (test/story.test.mjs). The website's are in components/story/slides.js.
// The app never mentions supporting the club here (App Store rules).

// What to open after signing in: the story once each, on the website or here,
// then the photo question if it's still unanswered. A website from before the
// story sends no `whatsNewSeenAt` at all: no story, then.
export function whatsNewStep(me) {
  if (!me) return null;
  if (me.whatsNewSeenAt === null) return 'story';
  return !me.avatarUrl && !me.avatarPromptDoneAt ? 'photo' : null;
}

// Has the photo question still to be asked? People who've just joined answered
// it while signing up.
export const needsPhoto = (me) => !me?.avatarUrl && !(me?.newMember && me?.avatarPromptDoneAt);

// Questions that need an answer, even if it's no: Skip stops at each one, and
// nothing turns past it. The slide's place, or -1 once they're all answered.
const QUESTIONS = ['news', 'photo'];
export const unanswered = (slides, answered) => slides.findIndex(({ key }) => QUESTIONS.includes(key) && !answered.includes(key));

// After this they aren't the first any more.
const EARLY_UNTIL = Date.parse('2027-02-01T00:00:00Z');

// In order, for one member.
//   scene   which picture (storyScenes.js)
//   secs    how long it stays before moving on; 0 waits for an answer
//   step         'story', or 'photo' for the photo question alone
//   newMember    they joined on the new site, so nothing has changed for them
//   news         they haven't said yes to news emails, so the story asks
//   needsPhoto   no public photo yet
//   reference    we hold a reference photo to offer them
export function storySlides({ step = 'story', firstName, newMember = false, news = false, needsPhoto, reference, now = new Date() }) {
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
  const early = !newMember && now.getTime() < EARLY_UNTIL;
  return [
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
