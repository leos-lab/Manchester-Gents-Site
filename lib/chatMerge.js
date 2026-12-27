// A copy of the app's mobile/src/lib/chatMerge.js, shared by the website chat.
// test/chatMerge.test.mjs runs the app's cases against both copies: change both together.
//
// Pure helpers that fold live chat events into a room's state (ChatRoom).
// Plain JS with no React Native imports so it can be tested in Node.
//
// - `messages` is oldest -> newest, as ChatRoom keeps it (it reverses the
//   list itself for the inverted FlatList).
// - `readStates` is newest read first, as the server's `joined` sends it.
// - Inputs are never changed. When an event changes nothing, the same array
//   comes back, so memoised lists don't re-render.
// - Messages from older servers or history may lack `reactions`, `replyTo`,
//   `preview` or `editedAt`: they count as no reactions and null.

const QUOTE_LENGTH = 200;

export function emptyReactions() {
  return { counts: [], total: 0, mine: null };
}

const time = (iso) => {
  const t = Date.parse(iso);
  return Number.isNaN(t) ? 0 : t;
};

const same = (a, b) => a === b || JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

// Replaces the message with this id by `change(message)`; the same array
// when it isn't there, is deleted, or `change` gives back the same object.
function updateMessage(messages, id, change) {
  const list = messages || [];
  const i = list.findIndex((m) => m.id === id);
  if (i === -1 || list[i].deleted) return list;
  const next = change(list[i]);
  if (next === list[i]) return list;
  const out = list.slice();
  out[i] = next;
  return out;
}

// A `reaction` event: the server's summary replaces whatever the phone had,
// optimistic guesses included, so nothing is counted twice.
export function applyReaction(messages, { messageId, reactions }) {
  return updateMessage(messages, messageId, (m) => (same(m.reactions, reactions) ? m : { ...m, reactions: reactions ?? emptyReactions() }));
}

// An `edited` message (event, or the reply to your own edit). Everything but
// the reactions and the card comes from the server: the event carries no
// reactions, and its preview can be out of date (only `preview` events and
// reloads change a card). Local-only fields (localUri) are kept. An edit
// older than the one shown is ignored (two phones editing at once: the
// later edit wins, whichever arrives last).
export function applyEdit(messages, message) {
  if (!message?.id) return messages || [];
  return updateMessage(messages, message.id, (m) => {
    if (m.editedAt && (!message.editedAt || time(message.editedAt) < time(m.editedAt))) return m;
    const { reactions: _reactions, preview: _preview, status: _status, ...fields } = message;
    if (Object.keys(fields).every((key) => same(m[key], fields[key])) && 'reactions' in m && 'preview' in m) return m;
    return { ...m, ...fields, reactions: m.reactions ?? emptyReactions(), preview: m.preview ?? null };
  });
}

// A `preview` event: the message's link card, or null when it's gone.
export function applyPreview(messages, { messageId, preview }) {
  return updateMessage(messages, messageId, (m) => (same(m.preview, preview) ? m : { ...m, preview: preview ?? null }));
}

// Your own reaction, shown before the server answers. `previousMine` is what
// you had (defaults to the summary's own). Most used first, as the server
// sorts; a new emoji goes after others with the same count.
export function optimisticReaction(summary, myEmoji, previousMine = summary?.mine ?? null) {
  const current = summary || emptyReactions();
  const mine = myEmoji || null;
  const before = previousMine || null;
  if (mine === before) return current;
  let counts = current.counts.map((c) => ({ ...c }));
  // Only what was really counted comes off the total: a previousMine that
  // isn't in the counts (an out-of-date guess) takes nothing off.
  let removed = 0;
  if (before) {
    const found = counts.find((c) => c.emoji === before);
    if (found) {
      found.count -= 1;
      removed = 1;
    }
    counts = counts.filter((c) => c.count > 0);
  }
  if (mine) {
    const found = counts.find((c) => c.emoji === mine);
    if (found) found.count += 1;
    else counts.push({ emoji: mine, count: 1 });
  }
  counts.sort((a, b) => b.count - a.count);
  const total = Math.max(0, (current.total || 0) - removed + (mine ? 1 : 0));
  return { counts, total, mine };
}

// Newest first; ties by member id, as the server orders them.
function placeReadState(list, entry) {
  const i = list.findIndex((s) => time(s.at) < time(entry.at) || (time(s.at) === time(entry.at) && s.userId > entry.userId));
  const out = list.slice();
  out.splice(i === -1 ? out.length : i, 0, entry);
  return out;
}

// A `read_state` event ({ userId, at }): replaces that member's read, keeping
// their name and photo; `at` null removes it; an older `at` is ignored (reads
// never go backwards).
export function applyReadState(readStates, { userId, at }) {
  const list = readStates || [];
  const i = list.findIndex((s) => s.userId === userId);
  if (at === null || at === undefined) return i === -1 ? list : dropReadState(list, userId);
  if (i === -1) return placeReadState(list, { userId, at });
  if (time(at) <= time(list[i].at)) return list;
  return placeReadState(
    list.filter((_, j) => j !== i),
    { ...list[i], at }
  );
}

// Takes one member's read out (you've just blocked them).
export function dropReadState(readStates, userId) {
  const list = readStates || [];
  return list.some((s) => s.userId === userId) ? list.filter((s) => s.userId !== userId) : list;
}

// A member's profile photo was taken down (`avatar_gone`): whatever shows them
// here shows their initial instead. For messages (`sender`), the chat list
// (`other`), `readStates` and who's in a group.
export function dropAvatar(items, userId) {
  const list = items || [];
  const drop = (item) => {
    if ((item.userId === userId || item.id === userId) && item.photoUrl) return { ...item, photoUrl: null };
    const key = ['sender', 'other'].find((k) => item[k]?.id === userId && item[k].photoUrl);
    return key ? { ...item, [key]: { ...item[key], photoUrl: null } } : item;
  };
  const out = list.map(drop);
  return out.some((item, i) => item !== list[i]) ? out : list;
}

// Oldest first by createdAt, then by id.
function before(a, b) {
  const at = a.createdAt || '';
  const bt = b.createdAt || '';
  if (at !== bt) return at < bt;
  return String(a.id) < String(b.id);
}

// A live message (`message` event or `sent` reply) in its place by time. It
// replaces the optimistic copy with the same clientId, or the copy with the
// same id, so it's never shown twice. Also fine for your own optimistic
// message (its status is kept).
export function insertMessage(messages, message) {
  const list = messages || [];
  const matches = (m) => m.id === message.id || (message.clientId && m.clientId === message.clientId);
  const existing = list.filter(matches);
  if (existing.length === 1 && existing[0] === message) return list;
  const rest = existing.length ? list.filter((m) => !matches(m)) : list.slice();
  let i = rest.length;
  while (i > 0 && before(message, rest[i - 1])) i -= 1;
  rest.splice(i, 0, message);
  return rest;
}

// The first 200 characters as people see them (whole emoji).
function firstGraphemes(text, max = QUOTE_LENGTH) {
  if (!text) return null;
  const parts = typeof Intl !== 'undefined' && Intl.Segmenter ? Array.from(new Intl.Segmenter().segment(text), (s) => s.segment) : Array.from(text);
  return parts.slice(0, max).join('');
}

// What a reply quotes, built from the phone's copy of the original in the
// shape the server sends (`replyTo`, chat-server/src/store.js shapeReplyTo):
// the first 200 graphemes of its words (a photo's caption; none for a
// location). The server's own replaces it on `sent`.
export function buildReplyTo(original) {
  const deleted = Boolean(original.deleted);
  return {
    id: original.id,
    kind: original.kind,
    sender: original.sender ? { id: original.sender.id, name: original.sender.name } : null,
    text: deleted || original.kind === 'LOCATION' ? null : firstGraphemes(original.body),
    imageUrl: deleted ? null : original.imageUrl || null,
    deleted,
    blocked: false
  };
}

// The older name (Task 9).
export const quoteOf = buildReplyTo;

// Keeps the quotes of a message in step when it's edited or deleted live:
// `original` is the `edited` message, or { id, deleted: true }. A quote
// hidden from you (blocked) stays hidden; it only learns it was deleted.
export function applyQuotedChange(messages, original) {
  const list = messages || [];
  if (!original?.id) return list;
  let changed = false;
  const out = list.map((m) => {
    const q = m.replyTo;
    if (!q || q.id !== original.id || m.deleted) return m;
    const fresh = original.deleted
      ? { ...q, text: null, imageUrl: null, deleted: true }
      : q.blocked || q.deleted
        ? q
        : { ...buildReplyTo(original), sender: q.sender ?? buildReplyTo(original).sender };
    if (same(fresh, q)) return m;
    changed = true;
    return { ...m, replyTo: fresh };
  });
  return changed ? out : list;
}
