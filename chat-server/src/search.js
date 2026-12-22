// Search inside a chat (`search`): the rules for what's typed. Pure
// functions, no database; the store runs the query.

// The fewest and most characters a search can have (whole characters, so an
// emoji counts as one). Longer ones are cut.
export const MIN_QUERY = 2;
export const MAX_QUERY = 100;
// The most messages one answer has; the rest come by paging.
export const SEARCH_PAGE = 30;

// What a client typed, as it's searched for: trimmed, without the NUL
// Postgres can't take, composed (é as one character, as phones send it) and
// cut to length. Null when it's too short, or isn't text at all.
export function readQuery(q) {
  if (typeof q !== 'string') return null;
  // Cut roughly first, so a huge string isn't worked on.
  const text = [...q.slice(0, MAX_QUERY * 20).replaceAll('\0', '').normalize('NFC').trim()].slice(0, MAX_QUERY).join('').trimEnd();
  return [...text].length >= MIN_QUERY ? text : null;
}

// The LIKE patterns that find it anywhere in a message. %, _ and \ are
// ordinary characters. iPhones type ’ where others type ', so an apostrophe
// matches either (all of one kind or the other: a second pattern, only when
// there is one).
export function likePatterns(q) {
  const pattern = (text) => `%${text.replace(/[\\%_]/g, '\\$&')}%`;
  return [...new Set([q, q.replace(/[’‘]/g, "'"), q.replace(/['‘]/g, '’')])].map(pattern);
}
