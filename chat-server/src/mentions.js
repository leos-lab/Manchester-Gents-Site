// @mentions: [{ userId, offset, length }] beside a message's body, offsets in
// UTF-16 code units over the body as stored (what JavaScript strings count
// in). Pure functions, no database; the hub checks who each one names.

// The most mentions one message can carry, and the most a request can ask for
// before the rest aren't even looked at.
export const MAX_MENTIONS = 20;
const MAX_ASKED = 100;
const MAX_LENGTH = 200;
// How many people `mention_candidates` answers with.
export const MAX_CANDIDATES = 8;

const isHigh = (code) => code >= 0xd800 && code <= 0xdbff;
const isLow = (code) => code >= 0xdc00 && code <= 0xdfff;

// The well-formed mentions in `asked` (anything at all, from a client), in
// order: each is a slice of body that starts with "@", doesn't cut an emoji in
// half and doesn't overlap the one before. The rest are dropped quietly.
// `lead`: how much was trimmed off the front of the text the offsets are for.
export function readMentions(asked, body, lead = 0) {
  if (!Array.isArray(asked) || !body) return [];
  const found = [];
  for (const m of asked.slice(0, MAX_ASKED)) {
    if (!m || typeof m.userId !== 'string' || !m.userId || m.userId.length > 64) continue;
    if (!Number.isInteger(m.offset) || !Number.isInteger(m.length)) continue;
    const offset = m.offset - lead;
    const end = offset + m.length;
    if (offset < 0 || m.length < 2 || m.length > MAX_LENGTH || end > body.length) continue;
    if (body[offset] !== '@') continue;
    if (isHigh(body.charCodeAt(end - 1)) && isLow(body.charCodeAt(end))) continue;
    found.push({ userId: m.userId, offset, length: m.length });
  }
  found.sort((a, b) => a.offset - b.offset);
  let last = 0;
  return found.filter((m) => {
    if (m.offset < last) return false;
    last = m.offset + m.length;
    return true;
  });
}

// An edit from an old app build, which doesn't send mentions: the ones whose
// words are still in the same place stay.
export function keptMentions(mentions, oldBody, newBody) {
  return shapeMentions(mentions).filter((m) => {
    const words = (oldBody || '').slice(m.offset, m.offset + m.length);
    return words && (newBody || '').slice(m.offset, m.offset + m.length) === words;
  });
}

// As stored, for sending out: always an array, one key order.
export function shapeMentions(stored) {
  return Array.isArray(stored) ? stored.map(({ userId, offset, length }) => ({ userId, offset, length })) : [];
}

export function sameMentions(a, b) {
  return a.length === b.length && a.every((m, i) => m.userId === b[i].userId && m.offset === b[i].offset && m.length === b[i].length);
}

export const mentionedIds = (mentions) => [...new Set(shapeMentions(mentions).map((m) => m.userId))];

// Names as they're matched: no accents or capitals, a hyphen counting as a
// space. The website and the app match the same way (their mentions.js); a
// website test runs both.
export function foldName(text) {
  return String(text ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[\s-]+/g, ' ');
}

// How well someone matches: 0 the start of their name, 1 the start of another
// word in it, 2 the start of their handle, -1 not at all. Only what members
// see is matched (the shown name, never a hidden surname).
export function matchRank({ name, handle }, q) {
  const wanted = foldName(q);
  const shown = foldName(name);
  if (shown.startsWith(wanted)) return 0;
  if (shown.includes(` ${wanted}`)) return 1;
  if (handle && foldName(handle).startsWith(wanted)) return 2;
  return -1;
}

export function pickCandidates(people, q, max = MAX_CANDIDATES) {
  return people
    .map((person) => ({ person, rank: matchRank(person, q) }))
    .filter((c) => c.rank !== -1)
    .sort((a, b) => a.rank - b.rank || a.person.name.localeCompare(b.person.name, 'en-GB', { sensitivity: 'base' }) || (a.person.id < b.person.id ? -1 : 1))
    .slice(0, max)
    .map((c) => c.person);
}
