// A copy of the app's mobile/src/lib/chatDetails.js, shared by the website chat.
// test/chatDetails.test.mjs checks that they're the same: change both together.
//
// What an open chat knows about itself, beside its messages: its name and
// picture, whether you can post in it, who runs it, its receipts. It's learnt
// on joining, and can change while the chat is out of sight (chat info or a
// profile on top, no connection), when nothing live reaches it. So each reply
// to joining it again brings them all up to date, not just some.
const DETAILS = ['title', 'photoUrl', 'canPost', 'closed', 'closesAt', 'canManage', 'regarding', 'muted', 'audience', 'readReceiptsFrom'];

// `room` with the details in `reply` (`joined`). What an older server leaves
// out stays as it was; so does a chat the reply isn't about.
export function withDetails(room, reply) {
  if (!room || room.roomId !== reply?.roomId) return room;
  const next = { ...room };
  for (const key of DETAILS) if (reply[key] !== undefined) next[key] = reply[key];
  return next;
}

// Renamed, or its picture changed or taken down (`room_updated`).
export function withUpdate(room, update) {
  if (!room || room.roomId !== update.roomId) return room;
  return { ...room, ...(update.title ? { title: update.title } : {}), ...('photoUrl' in update ? { photoUrl: update.photoUrl } : {}) };
}

// You've just blocked `userId`: in a chat with only them, neither of you can
// post now, and there are no receipts. Any other chat stays as it is.
export const isWith = (room, userId) => room?.kind === 'DIRECT' && room.otherUserId === userId;
export const afterBlocking = (room, userId) => (isWith(room, userId) ? { ...room, canPost: false, audience: 0 } : room);
