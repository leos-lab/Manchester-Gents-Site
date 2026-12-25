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
export const PHOTO_HIDDEN_NOTE = 'The photo is hidden from the chat straight away, while the team looks into it.';
// A picture hidden as soon as it was reported: the thank-you.
export const HIDDEN_NOW = 'Thanks. The photo is hidden from everyone now, and the team will look at it.';

// What an admin does about a photo locked for this reason (the same on the website).
export const UNDER_18_STEPS = [
  'Don’t try to find, open, screenshot or send the photo, and don’t contact the member about it. It’s being kept as evidence.',
  'If a child may be in danger now, call 999.',
  'Report it today: online to the Internet Watch Foundation at report.iwf.org.uk, or to the police on 101. If it’s child sexual abuse, the club must also report it to the National Crime Agency, through its online reporting portal. That’s the law.',
  'Give them the photo reference shown here, then save the reference they give you.'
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
    body: `Choose this if anyone in it may be under 18. Nobody can open it again, admins included.${poster} You’ll see how to report it. This can’t be undone.`,
    action: 'Lock the photo'
  };
}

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
