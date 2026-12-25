// Why something is being reported, on the website. The app's list is
// mobile/src/lib/report.js and the chat server's copy of UNDER_18 is in
// chat-server/src/reports.js (test/reportReasons.test.mjs compares them).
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

// What was reported, for the team's alerts.
export const REPORTED = { MEMBER: 'a member', PHOTO: 'a photo', ROOM: 'a group chat', CHAT_MESSAGE: 'a chat message', CHAT_PHOTO: 'a photo in a chat' };

// The member's note follows the choice ("Someone may be under 18: …").
export const isUnder18 = (reason) => String(reason || '').startsWith(UNDER_18);

// The alert on admins' phones when a photo is locked. It never says who, or
// quotes the note. (The chat server has the same words: chat-server/src/hub.js.)
export const UNDER_18_ALERT = {
  title: 'Urgent: a photo has been locked',
  body: 'A member says someone in it may be under 18. Don’t try to find or open it. Open the reports page to see what to do.'
};

// What an admin does about a photo locked for this reason. The app's copy is in
// mobile/src/lib/report.js.
export const UNDER_18_STEPS = [
  'Don’t try to find, open, screenshot or send the photo, and don’t contact the member about it. It’s being kept as evidence.',
  'If a child may be in danger now, call 999.',
  'Report it today: online to the Internet Watch Foundation at report.iwf.org.uk, or to the police on 101. The club may also have to tell the National Crime Agency.',
  'Give them the photo reference shown here, then save the reference they give you.'
];

export const UNDER_18_NOTE = 'Please don’t save, share or screenshot it. If a child is in danger now, call 999.';
export const PHOTO_HIDDEN_NOTE = 'The photo is hidden from the chat straight away, while the team looks into it.';
