// Why something is being reported (the same list on the website). Plain
// data, tested in Node (test/report.test.mjs).
export const REPORT_REASONS = [
  'Harassment or bullying',
  'Sexual or explicit content',
  'Hate or abuse',
  'Spam or scam',
  'Someone’s privacy',
  'Something else'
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
export function reportHref({ kind, targetId, eventId, name, what }) {
  const params = { kind, targetId: String(targetId) };
  if (what) params.what = what;
  if (eventId) params.eventId = String(eventId);
  if (name) params.name = name;
  return { pathname: '/report', params };
}
