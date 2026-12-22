// A copy of the app's mobile/src/lib/mentions.js, shared by the website chat.
// test/chatMentions.test.mjs runs the app's cases against both copies: change both together.
//
// @mentions in the message box and in bubbles.
// Plain JS with no React Native imports so it can be tested in Node.
//
// What's being written is a draft: { text, mentions }, mentions being
// [{ userId, offset, length }] in order, offsets in UTF-16 code units over
// text (what JavaScript strings count in, and what the chat server stores).
// A mention's slice is the "@Display Name" that was put in; the record stays
// with it as the text around it changes, and goes when it's changed.

export const EMPTY_DRAFT = { text: '', mentions: [] };

// The most rows the picker shows, and how many people the server answers with
// (fewer means that's everyone who matches).
export const PICKER_ROWS = 6;
export const MAX_CANDIDATES = 8;
const QUERY_MAX = 40;

// Chats with mentions: groups, nights and the community chat (as WhatsApp).
export const canMention = (roomKind) => Boolean(roomKind) && roomKind !== 'DIRECT';

const list = (mentions) => (Array.isArray(mentions) ? mentions : []);

// Is this a character a word or an address ends with? "@" straight after one
// ("leo@example.com") isn't the start of a mention. An emoji isn't one.
const joinsWord = (ch) => Boolean(ch) && (/[0-9_.@/+-]/.test(ch) || ch.toLowerCase() !== ch.toUpperCase());

// The "@…" being typed at the caret: { start, query }, or null. It starts a
// word, isn't a mention already put in, and holds no line break.
export function mentionQuery({ text, mentions }, caret) {
  if (!Number.isInteger(caret) || caret < 1 || caret > text.length) return null;
  const start = text.lastIndexOf('@', caret - 1);
  if (start === -1 || caret - start - 1 > QUERY_MAX) return null;
  if (joinsWord(text[start - 1])) return null;
  if (list(mentions).some((m) => start >= m.offset && start < m.offset + m.length)) return null;
  const query = text.slice(start + 1, caret);
  if (/^\s|[\r\n]/.test(query)) return null;
  return { start, query };
}

// Puts a chosen person in place of the "@…" from start to the caret:
// "@Display Name " (one space after it, not two). { text, mentions, caret },
// or null if the message would be longer than max.
export function insertMention({ text, mentions }, { start, caret }, person, max = Infinity) {
  const words = `@${person.name.replace(/\s+/g, ' ').trim()}`;
  const after = text.slice(caret);
  const space = after[0] === ' ' ? '' : ' ';
  const next = `${text.slice(0, start)}${words}${space}${after}`;
  if (next.length > max) return null;
  const moved = moveMentions(list(mentions), start, caret, words.length + space.length);
  const added = { userId: person.id, offset: start, length: words.length };
  return {
    text: next,
    mentions: [...moved, added].sort((a, b) => a.offset - b.offset),
    caret: start + words.length + 1
  };
}

// The mentions after text[from..to) became `inserted` characters: those before
// it stay, those after it move, any it touched go.
function moveMentions(mentions, from, to, inserted) {
  const shift = inserted - (to - from);
  return mentions
    .filter((m) => m.offset + m.length <= from || m.offset >= to)
    .map((m) => (m.offset >= to ? { ...m, offset: m.offset + shift } : m));
}

// What changed between two versions of the text: text[from..to) became
// `inserted` characters, leaving the cursor at `caret`. The same change can
// often be read more than one way (one of two "@Sam"s deleted), and `carets`
// are the places the cursor may have ended up, likeliest first. The smallest
// change that fits is the one that was made: a wrong place makes it look as
// if the characters beside it were replaced too.
function changedRange(text, next, carets) {
  const shorter = Math.min(text.length, next.length);
  let same = 0;
  while (same < shorter && text[same] === next[same]) same += 1;
  let tail = 0;
  while (tail < shorter - same && text[text.length - 1 - tail] === next[next.length - 1 - tail]) tail += 1;
  const size = (r) => r.to - r.from + r.inserted;
  const smallest = (a, b) => (a && size(a) <= size(b) ? a : b);
  const guess = carets
    .filter((caret) => Number.isInteger(caret) && caret >= 0 && caret <= next.length && text.endsWith(next.slice(caret)))
    .map((caret) => {
      const to = text.length - (next.length - caret);
      const from = Math.min(same, to, caret);
      return { from, to, inserted: caret - from, caret };
    })
    .reduce(smallest, null);
  const plain = { from: same, to: text.length - tail, inserted: next.length - tail - same };
  return { ...smallest(guess, plain), caret: guess ? guess.caret : plain.from + plain.inserted };
}

// The text in the box changed to nextText (typed, pasted, dictated, deleted).
// { text, mentions, caret, adjusted }: deleting any part of a mention takes
// all of it (iMessage), so text can be shorter than nextText: then
// `adjusted` is true and the caret belongs at `caret`. Typing inside one
// leaves the words as plain text.
export function changeDraft({ text, mentions }, nextText, carets = []) {
  const had = list(mentions);
  if (nextText === text) return { text, mentions: had, caret: carets[0] ?? text.length, adjusted: false };
  const { from, to, inserted, caret } = changedRange(text, nextText, carets);
  const touched = had.filter((m) => m.offset < to && m.offset + m.length > from);
  if (inserted === 0 && touched.length) {
    const start = Math.min(from, touched[0].offset);
    const last = touched[touched.length - 1];
    const end = Math.max(to, last.offset + last.length);
    const rest = text.slice(0, start) + text.slice(end);
    return { text: rest, mentions: moveMentions(had, start, end, 0), caret: start, adjusted: rest !== nextText };
  }
  return { text: nextText, mentions: moveMentions(had, from, to, inserted), caret, adjusted: false };
}

// Where the caret may be after a change in the app, whose text field says
// what the text is before (iOS) or after (Android, at times) it says where
// the caret went: from the last selection heard of.
export const caretGuesses = (selection, text, nextText) => [selection.end + nextText.length - text.length, selection.end];

// The draft as it's sent: spaces and lines trimmed off both ends, as the
// server does, and the offsets with them.
export function trimDraft({ text, mentions }) {
  const lead = text.length - text.trimStart().length;
  const body = text.trim();
  return {
    body,
    mentions: list(mentions)
      .map(({ userId, offset, length }) => ({ userId, offset: offset - lead, length }))
      .filter((m) => m.offset >= 0 && m.offset + m.length <= body.length)
  };
}

// A message to edit, as a draft.
export function draftOf(message) {
  return { text: message?.body || '', mentions: readable(message?.body, message?.mentions) };
}

export function sameMentions(a, b) {
  const [x, y] = [list(a), list(b)];
  return x.length === y.length && x.every((m, i) => m.userId === y[i].userId && m.offset === y[i].offset && m.length === y[i].length);
}

// The mentions that fit the words (all of them, from a working server).
function readable(body, mentions) {
  let last = 0;
  return list(mentions).filter((m) => {
    const ok = Boolean(body) && m.offset >= last && m.length > 1 && m.offset + m.length <= body.length && body[m.offset] === '@';
    if (ok) last = m.offset + m.length;
    return ok;
  });
}

// A message's words cut at its mentions: [{ text }, { text, userId }, …].
export function mentionParts(body, mentions) {
  const text = body || '';
  const parts = [];
  let last = 0;
  for (const m of readable(text, mentions)) {
    if (m.offset > last) parts.push({ text: text.slice(last, m.offset) });
    last = m.offset + m.length;
    parts.push({ text: text.slice(m.offset, last), userId: m.userId });
  }
  if (last < text.length) parts.push({ text: text.slice(last) });
  return parts;
}

export const mentionsMember = (message, userId) => Boolean(userId) && !message?.deleted && list(message?.mentions).some((m) => m.userId === userId);

// Names as they're matched, and who matches: the chat server's own rules
// (chat-server/src/mentions.js), so a list already here can be narrowed
// without asking again.
export function foldName(text) {
  return String(text ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[\s-]+/g, ' ');
}

function rank({ name, handle }, wanted) {
  const shown = foldName(name);
  if (shown.startsWith(wanted)) return 0;
  if (shown.includes(` ${wanted}`)) return 1;
  if (handle && foldName(handle).startsWith(wanted)) return 2;
  return -1;
}

export function matching(people, q) {
  const wanted = foldName(q);
  return people
    .map((person, i) => ({ person, i, rank: rank(person, wanted) }))
    .filter((c) => c.rank !== -1)
    .sort((a, b) => a.rank - b.rank || a.i - b.i)
    .map((c) => c.person);
}

// The answer for q from earlier answers (a Map of folded query -> people), or
// null if the server has to be asked: an earlier, shorter query that got
// fewer than a full list named everyone who could match.
export function knownAnswer(answers, q) {
  const wanted = foldName(q);
  if (answers.has(wanted)) return answers.get(wanted);
  for (let end = wanted.length - 1; end >= 0; end -= 1) {
    const people = answers.get(wanted.slice(0, end));
    if (people && people.length < MAX_CANDIDATES) return matching(people, q);
  }
  return null;
}

// What a screen reader says as the picker opens, and whenever who's in it changes.
export const pickerSays = (people) =>
  people.length ? `${people.length} ${people.length === 1 ? 'person' : 'people'} to mention: ${people.map((p) => p.name).join(', ')}` : '';

// The chat list. A muted chat isn't "unread", unless someone in it mentions you.
export const isWaiting = (room) => (room.unread > 0 && !room.muted) || room.unreadMentions > 0;

// What a screen reader adds to a chat's name in the list.
export function roomStates(room) {
  return [
    room.unread > 0 ? `${room.unread} unread` : null,
    room.unreadMentions > 0 ? 'you were mentioned' : null,
    room.muted ? 'muted' : null
  ].filter(Boolean);
}

// A mute or unmute, from here or another device.
export function applyMuted(rooms, { roomId, muted }) {
  return rooms.some((r) => r.id === roomId && Boolean(r.muted) !== muted) ? rooms.map((r) => (r.id === roomId ? { ...r, muted } : r)) : rooms;
}
