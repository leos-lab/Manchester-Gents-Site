// Older notifications in the inbox were stored with the server's old titles
// ("RSVP: …", "Beta request"). Shown in the words the app uses now. Plain
// functions, no React (test/notifications.test.mjs).
const RENAMES = [
  [/^RSVP:\s*/i, 'Going to '],
  [/^RSVP cancelled:\s*/i, 'No longer going to '],
  [/^Beta request\b/i, 'App access request']
];

export function notificationTitle(title) {
  let text = String(title || '');
  for (const [pattern, words] of RENAMES) {
    if (pattern.test(text)) {
      text = text.replace(pattern, words);
      break;
    }
  }
  return text;
}
