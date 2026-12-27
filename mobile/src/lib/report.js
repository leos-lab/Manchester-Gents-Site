// Why something is being reported (the same list on the website). Plain
// data, tested in Node (test/report.test.mjs). Choosing UNDER_18 for a chat
// photo locks it: the server looks for these words.
export const UNDER_18 = 'Someone may be under 18';
export const REPORT_REASONS = [
  'Harassment or bullying',
  'Sexual or explicit content',
  UNDER_18,
  'Hate or abuse',
  'Spam or scam',
  'Someone’s privacy',
  'Something else'
];

export const UNDER_18_NOTE = 'Please don’t save, share or screenshot it. If a child is in danger now, call 999.';
// The same for a chat photo, a gallery photo, a profile photo and a group's picture.
export const PHOTO_HIDDEN_NOTE = 'The photo is hidden from everyone while the team looks into it, unless they’ve checked it before.';
// A picture hidden as soon as it was reported: the thank-you.
export const HIDDEN_NOW = 'Thanks. We’ve hidden the photo, and the team will look at it.';

// Is a picture hidden as soon as it's reported? A gallery photo is, whatever the
// reason. A profile photo or a group's picture only for these: a report about
// how someone behaves isn't about their photo, and hiding it would tell them.
//   kind  'photo' | 'member' | 'room' (or as the database has it, 'PHOTO')
export const ABOUT_THE_PICTURE = ['Sexual or explicit content', UNDER_18, 'Someone’s privacy'];
export const hidesPicture = (kind, reason) => /^photo$/i.test(kind) || ABOUT_THE_PICTURE.some((each) => String(reason || '').startsWith(each));

// Said before a report is sent, once it's clear the picture will be hidden.
//   picture  whether the member or group has one
export function hidingNote(kind, reason, picture) {
  if (kind === 'photo') return PHOTO_HIDDEN_NOTE;
  if (!picture || !hidesPicture(kind, reason)) return null;
  const note = PHOTO_HIDDEN_NOTE.replace('The photo', kind === 'member' ? 'Their profile photo' : 'The picture');
  // For this one it's hidden even if they have.
  return reason.startsWith(UNDER_18) ? note.replace(/, unless .*/, '.') : note;
}

// For admins, about a picture that was hidden when it was reported (`picture`
// in the reports list): how things are, or null.
export function pictureState(picture) {
  if (!picture) return null;
  if (!picture.hidden) return 'An admin has checked this photo before and put it back, so it’s still showing.';
  if (!picture.ready) return NOT_DOWN_YET;
  return `Hidden from everyone since it was reported.${picture.canPutBack ? '' : ` ${picture.why || 'There’s no copy of this one, so it can’t be put back from here.'}`}`;
}

// And what one is asked first.
//   kind    'photo' | 'member' | 'room'
//   action  'dismiss' (put it back) | 'remove' (for good) | 'look'
export function pictureWords(kind, action) {
  const what = { photo: 'this photo', member: 'their profile photo', room: 'this group’s picture' }[kind];
  if (action === 'look') {
    return {
      title: `Look at ${what}?`,
      body: 'You can decide without seeing it. If anything suggests someone in it may be under 18, don’t look: choose “May be under 18” instead. We keep a note of who looked, and when.',
      action: 'Show the photo'
    };
  }
  if (action === 'remove') return { title: `Remove ${what} for good?`, body: 'It stays hidden from everyone, and can’t be put back from here afterwards.', action: 'Remove for good' };
  const where = {
    photo: 'It goes to the front of its gallery, and back everywhere else it showed.',
    member: 'Everyone can see it on their profile again, unless they’ve added a new one since.',
    room: 'Everyone in the chat can see it again, unless it’s been changed since.'
  }[kind];
  return { title: `Put ${what} back?`, body: where, action: 'Put it back' };
}

// What an admin does about a photo locked for this reason (the same on the website).
export const UNDER_18_STEPS = [
  'Don’t try to find, open, screenshot or send the photo, and don’t contact the member about it. It’s being kept as evidence.',
  'If a child may be in danger now, call 999.',
  'Report it today: online to the Internet Watch Foundation at report.iwf.org.uk, or to the police on 101. If it’s child sexual abuse, the club must also report it to the National Crime Agency, through its online reporting portal. That’s the law.',
  'Give them the photo reference shown here, then save the reference they give you. Do it the same day.'
];

// A locked photo the photo service hasn't been able to take down yet.
export const NOT_DOWN_YET = 'We’re still taking this one down. The site tries again every few minutes.';
// Its file couldn't be copied: it had gone, or wasn't on our own storage.
export const NOT_KEPT = 'There’s no copy of this one: the file couldn’t be kept. Say so when you report it.';

// What an admin is asked before locking the picture a report is about.
//   kind  'photo' | 'member' | 'room'
export function lockWords(kind, name) {
  const what = { photo: 'this photo', member: 'their profile photo', room: 'this group’s picture' }[kind];
  const poster = { member: ` ${name || 'They'} can’t post in any chat.`, room: ' If we know who added it, they can’t post in any chat.' }[kind] || '';
  return {
    title: `Lock ${what}?`,
    body: `Choose this if anyone in it may be under 18. Nobody can open it, admins included.${poster} You’ll see how to report it.`,
    action: 'Lock the photo'
  };
}

// What an admin is asked before a photo that was locked by mistake is put back.
// The answers to `how`, and what happens then, come from the server
// (lib/lockedByMistake.js).
export const MISTAKE = {
  title: 'Locked by mistake?',
  body: 'You can put it back if you know who’s in it and that they’re over 18. Not sure? Leave it locked and report it.',
  open: 'This was a mistake',
  ask: 'Put this photo back?',
  only: 'Only if you know who’s in it and that they’re over 18. Who posted it, or which night it was, doesn’t tell you that. You can’t look at it, and don’t use this if the report mentions anything sexual.',
  how: 'How do you know?',
  told: 'What did they tell you?',
  toldHint: 'Saved with your name and the time.',
  leave: 'Leave it locked',
  putBack: 'Put it back'
};
// What it says instead when there's nothing to ask. `photo` is as it is in the
// list of locked photos now: it may have been put back, or reported, since.
export const whyNotBack = (photo) => (photo ? photo.mistake?.why || 'This photo can’t be put back now.' : 'This photo isn’t locked any more.');

// Who a locked photo came from. A gallery photo has only the name typed when it
// was added, which isn't anyone's account.
export function lockedFrom({ kind = 'chat', sender }) {
  const known = kind !== 'gallery' || sender.name === 'Not known' ? sender.name : `“${sender.name}”, the name typed when it was added`;
  return { label: kind === 'chat' ? 'Sent by' : 'Added by', text: sender.email ? `${known} (${sender.email})` : known };
}

// A photo's reasons lead with the commonest one: the guidelines promise a
// photo comes down if you're in it and ask (M12).
export const PHOTO_OF_ME = 'I’m in this photo and want it removed';
export function reasonsFor(kind) {
  return kind === 'photo' ? [PHOTO_OF_ME, ...REPORT_REASONS] : REPORT_REASONS;
}

// The reason sent with a report: the choice, then the member's note if any.
export function reportReason(reason, note = '') {
  const extra = String(note || '').trim();
  return extra ? `${reason}: ${extra}` : reason;
}

// Where the report sheet opens (app/report.js).
//   kind  'member' | 'photo' | 'room' | 'message'
//   what  how the sheet refers to it ("this chat" for a night's chat)
//   hides a chat photo: it's hidden as soon as it's reported
//   picture the profile photo or group picture on screen, so a report is never
//         taken to be about one that's put there after it
export function reportHref({ kind, targetId, eventId, name, what, hides, picture }) {
  const params = { kind, targetId: String(targetId) };
  if (what) params.what = what;
  if (eventId) params.eventId = String(eventId);
  if (name) params.name = name;
  if (hides) params.hides = '1';
  if (picture) params.picture = picture;
  return { pathname: '/report', params };
}

// A reported chat photo is hidden already. Why it can't be put back, or null:
// a website from before `canPutBack` doesn't say, and checks for itself.
export const chatPhotoStays = (message) => (message.photo && message.canPutBack === false ? message.why || 'This one can’t be put back from here.' : null);
