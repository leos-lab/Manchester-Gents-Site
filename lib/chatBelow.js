// A copy of the app's mobile/src/lib/chatBelow.js, shared by the website chat.
// test/chatBelow.test.mjs runs the app's cases against both copies: change both together.
//
// What has arrived below the part of a chat on screen: the count on the
// "latest messages" button, and when the chat may be marked read. The chat
// server marks all of a chat read at once, so that's only once every new
// message has been on screen. Plain JS with no React Native imports so it can
// be tested in Node. `w` is the chat's window (chatWindow.js).
//
// `seen` is the place ({ createdAt, id }) of the newest message that has been
// on screen: null until the chat has opened, START in one with none yet. It
// only moves on.

export const START = { createdAt: '', id: '' };

const isAfter = (m, place) => !place || (m.createdAt !== place.createdAt ? m.createdAt > place.createdAt : m.id > place.id);
const placeOf = (m) => ({ createdAt: m.createdAt, id: m.id });

// Other people's messages that haven't been on screen. Not the chat's own
// lines ("Alex joined") or deleted ones: there's nothing in them to miss.
export function unseen(w, seen, myId) {
  if (!seen) return 0;
  const loaded = new Set(w.messages.map((m) => m.id));
  return [...w.messages, ...w.waiting.filter((m) => !loaded.has(m.id))].filter((m) => !m.status && !m.deleted && m.kind !== 'SYSTEM' && m.sender?.id !== myId && isAfter(m, seen)).length;
}

// Where `seen` is now. `shows(message)` says whether it's on screen: all of
// them are, for a list at its newest end. One still being sent has this
// device's time, not the server's, so it doesn't count.
export function seenNow(w, seen, shows) {
  for (let i = w.messages.length - 1; i >= 0; i -= 1) {
    const m = w.messages[i];
    if (m.status) continue;
    if (seen && !isAfter(m, seen)) return seen;
    if (shows(m)) return placeOf(m);
  }
  return seen;
}

export const countText = (n) => (n > 99 ? '99+' : String(n));

// What the button is called, for a screen reader.
export const latestLabel = (n) => `Go to the latest messages${n ? `, ${countText(n)} new` : ''}`;
