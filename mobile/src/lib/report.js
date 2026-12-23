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

// What an admin does about a photo locked for this reason (the same on the website).
export const UNDER_18_STEPS = [
  'Don’t try to find, open, screenshot or send the photo, and don’t contact the member about it. It’s being kept as evidence.',
  'If a child may be in danger now, call 999.',
  'Report it today: online to the Internet Watch Foundation at report.iwf.org.uk, or to the police on 101. The club may also have to tell the National Crime Agency.',
  'Give them the photo reference shown here, then save the reference they give you.'
];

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
export function reportHref({ kind, targetId, eventId, name, what, hides }) {
  const params = { kind, targetId: String(targetId) };
  if (what) params.what = what;
  if (eventId) params.eventId = String(eventId);
  if (name) params.name = name;
  if (hides) params.hides = '1';
  return { pathname: '/report', params };
}
