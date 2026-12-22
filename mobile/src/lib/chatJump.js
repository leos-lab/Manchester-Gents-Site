// A message to open a chat at, picked on another screen (app/chat-search.js):
// { roomId, messageId }. The chat takes it up when it's in front again, which
// on the iPhone Duo can be another copy of it than the search was opened from
// (folded or unfolded meanwhile), so it's kept until a chat has got there.
// Forgotten after a while, so a chat opened later isn't sent back in time.
const KEPT_MS = 15_000;

let wanted = null;

export function askJump({ roomId, messageId }, now = Date.now()) {
  wanted = { roomId, messageId, until: now + KEPT_MS };
}

// The message to open this chat at, or null.
export function pendingJump(roomId, now = Date.now()) {
  if (wanted && now >= wanted.until) wanted = null;
  return wanted && wanted.roomId === roomId ? wanted.messageId : null;
}

// It's there (or can't be found).
export function jumpDone(messageId) {
  if (wanted?.messageId === messageId) wanted = null;
}
