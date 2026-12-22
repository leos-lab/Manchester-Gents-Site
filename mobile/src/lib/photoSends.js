import { api } from './api';
import { createPhotoQueue } from './photoQueue';

// The photos this phone is sending (src/lib/photoQueue.js). ChatContext tells
// it about the connection; the chat (src/screens/ChatRoom.js) adds and shows them.
export const photoSends = createPhotoQueue({ upload: api.uploadChatImage });
