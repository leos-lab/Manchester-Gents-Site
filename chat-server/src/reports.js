// The reason that locks a photo: nobody, the club's admins included, can open
// it again. The same words as lib/reportReasons.js on the website.
export const UNDER_18 = 'Someone may be under 18';
export const isUnder18 = (reason) => String(reason || '').startsWith(UNDER_18);
// Also the website's: a photo with a report that says this is never put back
// once it's locked (lib/lockedByMistake.js), and what comes between a reason and
// the one the same member gave before it.
export const SEXUAL = 'Sexual or explicit content';
export const REPORTED_BEFORE = '. Reported before that: ';
export const REPORTED_AFTER = '. Reported after that: ';

// What the alert on admins' phones says, the same as the website's own alerts
// (lib/reportReasons.js; test/reportReasons.test.mjs there compares them): what
// was reported, the reason if it was picked from the list, and whether there's a
// note. What the note says is only on the reports page.
export const CHAT_MESSAGE = 'a chat message';
export const CHAT_PHOTO = 'a photo in a chat';
const PICKED = [
  'Harassment or bullying',
  SEXUAL,
  UNDER_18,
  'Hate or abuse',
  'Spam or scam',
  'Someone’s privacy',
  'Something else',
  'I’m in this photo and want it removed'
];
export function alertWords(what, reason) {
  const text = String(reason || '').trim();
  const picked = PICKED.find((each) => text === each || text.startsWith(`${each}:`)) || (isUnder18(text) ? UNDER_18 : null);
  const note = picked && /[^:\s]/.test(text.slice(picked.length)) ? 'They added a note.' : null;
  return [`Someone reported ${what}${picked ? `: ${picked}` : ''}.`, note].filter(Boolean).join(' ');
}
