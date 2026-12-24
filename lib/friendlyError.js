// Turn an error (or an API's error text) into words a member or organiser can
// act on. Our own messages ("Add a first name.") pass through; a browser's
// network failure or a validator's built-in text ("Expected string, received
// null") never reaches the screen.

export const OFFLINE = 'Couldn’t reach the site. Check your connection and try again.';
export const DIDNT_SAVE = 'That didn’t work. Check the details and try again.';

const NETWORK = /^(Failed to fetch|NetworkError|Load failed|fetch failed|Network request failed|The network connection was lost|The Internet connection appears to be offline)/i;

// Zod's (and JSON.parse's, and the platform's) own wording: never ours.
const RAW = [
  /^Expected .+, received /i,
  /^Required$/i,
  /^Invalid (input|type|enum value|literal value|option|string|number:|email|url|uuid|cuid|date|datetime|ISO |key in|value in|payload|arguments|discriminator|union)/i,
  /^(String|Number|Array|Set|BigInt|Date) must /i,
  /^Unrecognized key/i,
  /^Too (small|big)/i,
  /^Unexpected (token|end of JSON)/i,
  /is not valid JSON/i,
  /^(TypeError|SyntaxError|ReferenceError|RangeError|Error):/,
  /\bundefined\b|Cannot read propert|is not a function|is not defined/i,
  /^Internal Server Error$/i,
  /^HTTP \d{3}/i,
  /^\d{3}\b/
];

export function isRawError(text) {
  const s = String(text || '').trim();
  if (!s) return true;
  return RAW.some((re) => re.test(s));
}

export function friendlyError(error, fallback = DIDNT_SAVE) {
  const text = String(typeof error === 'string' ? error : error?.message || '').trim();
  if (NETWORK.test(text)) return OFFLINE;
  if (error?.name === 'AbortError') return OFFLINE;
  if (isRawError(text)) return fallback;
  return text;
}
