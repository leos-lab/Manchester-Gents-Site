// Why something is being reported, on the website. The app's list is
// mobile/src/lib/report.js and the chat server's copies of UNDER_18, SEXUAL,
// REPORTED_BEFORE and REPORTED_AFTER are in chat-server/src/reports.js
// (test/reportReasons.test.mjs compares them).
export const UNDER_18 = 'Someone may be under 18';
export const SEXUAL = 'Sexual or explicit content';
export const REPORT_REASONS = [
  'Harassment or bullying',
  SEXUAL,
  UNDER_18,
  'Hate or abuse',
  'Spam or scam',
  'Someone’s privacy',
  'Something else'
];

// What was reported, for the team's alerts.
export const REPORTED = { MEMBER: 'a member', PHOTO: 'a photo', ROOM: 'a group chat', CHAT_MESSAGE: 'a chat message', CHAT_PHOTO: 'a photo in a chat' };

// The member's note follows the choice ("Someone may be under 18: …").
export const isUnder18 = (reason) => String(reason || '').startsWith(UNDER_18);
export const isSexual = (reason) => String(reason || '').startsWith(SEXUAL);
// How the reason begins when it was an admin who said so.
export const BY_AN_ADMIN = `${UNDER_18} (an admin`;

// One member's report can hold several reasons: what they say now, then what
// they'd said before ("Someone may be under 18. Reported before that: Spam or
// scam"). Under 18 is always first, as that's what a report goes by, so what
// they say after that follows it. (The chat server does the same: report in
// chat-server/src/store.js.)
export const REPORTED_BEFORE = '. Reported before that: ';
export const REPORTED_AFTER = '. Reported after that: ';
export const joinedReason = (now, before) =>
  isUnder18(before) && !isUnder18(now) ? [before, now].filter(Boolean).join(REPORTED_AFTER) : [now, before].filter(Boolean).join(REPORTED_BEFORE);
// The `first` of them, the `latest`, and the `rest`: all but the first, or null.
export function splitReason(reason) {
  const [start, ...after] = String(reason || '').split(REPORTED_AFTER);
  const at = start.indexOf(REPORTED_BEFORE);
  const first = (at < 0 ? start : start.slice(0, at)) || null;
  const before = at < 0 ? null : start.slice(at + REPORTED_BEFORE.length);
  return { first, latest: after.at(-1) || first, rest: after.reduce((all, each) => joinedReason(each, all), before) };
}

// All that alerts and emails say of a reason: the one picked from the list, and
// whether a note came with it. What the note says is only on the reports page,
// and so is a reason that's on neither list, as an older app may send. (The chat
// server's copy is in chat-server/src/reports.js.)
const PICKED = [...REPORT_REASONS, 'I’m in this photo and want it removed']; // that one is only in the app
export function pickedReason(reason) {
  const text = String(reason || '').trim();
  const picked = PICKED.find((each) => text === each || text.startsWith(`${each}:`)) || (isUnder18(text) ? UNDER_18 : null);
  return { picked, note: picked && /[^:\s]/.test(text.slice(picked.length)) ? 'They added a note.' : null };
}

// The alert on admins' phones: "Someone reported a photo: Someone’s privacy.
// They added a note."
export function alertWords(what, reason) {
  const { picked, note } = pickedReason(reason);
  return [`Someone reported ${what}${picked ? `: ${picked}` : ''}.`, note].filter(Boolean).join(' ');
}

// The alert on admins' phones when a photo is locked. It never says who, or
// quotes the note. (The chat server has the same words: chat-server/src/hub.js.)
export const UNDER_18_ALERT = {
  title: 'Urgent: a photo has been locked',
  body: 'A member says someone in it may be under 18. Don’t try to find or open it. Open the reports page to see what to do.'
};

// What the team is told is hidden while a report waits, by what was reported.
export const HIDDEN_SINCE = {
  PHOTO: 'It’s hidden until an admin decides.',
  MEMBER: 'Their profile photo is hidden until an admin decides.',
  ROOM: 'Its picture is hidden until an admin decides.'
};

// What an admin does about a photo locked for this reason. The app's copy is in
// mobile/src/lib/report.js.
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

// Who a locked photo came from. A gallery photo has only the name typed when it
// was added, which isn't anyone's account.
export function lockedFrom({ kind = 'chat', sender }) {
  const known = kind !== 'gallery' || sender.name === 'Not known' ? sender.name : `“${sender.name}”, the name typed when it was added`;
  return { label: kind === 'chat' ? 'Sent by' : 'Added by', text: sender.email ? `${known} (${sender.email})` : known };
}

export const UNDER_18_NOTE = 'Please don’t save, share or screenshot it. If a child is in danger now, call 999.';
// The same for a chat photo, a gallery photo, a profile photo and a group's picture.
export const PHOTO_HIDDEN_NOTE = 'The photo is hidden from everyone while the team looks into it, unless they’ve checked it before.';
// A picture hidden as soon as it was reported: the thank-you.
export const HIDDEN_NOW = 'Thanks. We’ve hidden the photo, and the team will look at it.';

// Is a picture hidden as soon as it's reported? A gallery photo is, whatever the
// reason. A profile photo or a group's picture only for these: a report about
// how someone behaves isn't about their photo, and hiding it would tell them.
//   kind  'photo' | 'member' | 'room' (or as the database has it, 'PHOTO')
export const ABOUT_THE_PICTURE = [SEXUAL, UNDER_18, 'Someone’s privacy'];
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
