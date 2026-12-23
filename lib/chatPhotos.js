// Shared with the app: keep in sync with mobile/src/lib/chatPhotos.js.
// Photos go in the nights' chats and the community chat, never in one-to-one
// chats or members' own groups (safeguarding). The chat server is what
// refuses them (chat-server/src/hub.js); this is what members are told.
const PRIVATE = new Set(['DIRECT', 'GROUP']);
export const canSendPhotos = (roomKind) => Boolean(roomKind) && !PRIVATE.has(roomKind);

export const PHOTOS_OFF_TITLE = 'Private chats are photo-free';
export const PHOTOS_OFF_TEXT =
  'It’s part of how we look after each other: nobody gets a picture they didn’t ask for. Share your photos in the night and community chats. For anything more personal, swap them in another app everyone’s happy with.';
