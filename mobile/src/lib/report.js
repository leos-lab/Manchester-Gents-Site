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

// The reason sent with a report: the choice, then the member's note if any.
export function reportReason(reason, note = '') {
  const extra = String(note || '').trim();
  return extra ? `${reason}: ${extra}` : reason;
}

// Where the report sheet opens (app/report.js).
//   kind  'member' | 'photo' | 'room' | 'message'
export function reportHref({ kind, targetId, eventId, name }) {
  const params = { kind, targetId: String(targetId) };
  if (eventId) params.eventId = String(eventId);
  if (name) params.name = name;
  return { pathname: '/report', params };
}
