// What the app calls a chat. The club-wide room is "Community chat" in the
// app and on the website, whatever the chat server names it.
export function roomTitle(room) {
  if (room?.kind === 'COMMUNITY') return 'Community chat';
  return room?.title || 'Chat';
}
