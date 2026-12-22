// The messages on screen without someone just blocked: theirs go, and their
// words in other people's replies are hidden, as the chat server does for a
// chat opened from now on. The same list when there's nothing to hide.
export function hideBlocked(list, userId) {
  const theirs = (m) => m.sender?.id === userId;
  const quotes = (m) => Boolean(m.replyTo) && !m.replyTo.blocked && m.replyTo.sender?.id === userId;
  if (!list.some((m) => theirs(m) || quotes(m))) return list;
  return list
    .filter((m) => !theirs(m))
    .map((m) => (quotes(m) ? { ...m, replyTo: { ...m.replyTo, text: null, imageUrl: null, blocked: true } } : m));
}
