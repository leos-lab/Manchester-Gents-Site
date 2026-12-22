import { File, Paths } from 'expo-file-system';
import { api } from './api';
import { createPhotoQueue } from './photoQueue';

// The photos this phone is sending (src/lib/photoQueue.js). ChatContext tells
// it about the connection; the chat (src/screens/ChatRoom.js) adds and shows them.
export const photoSends = createPhotoQueue({ upload: api.uploadChatImage });

// Photos that failed are still there after an urgent update starts the app
// again (src/components/UrgentUpdates.js): written down just before, and read
// once, here. Their pictures are in the app's cache, which it leaves alone.
const keptFile = () => new File(Paths.cache, 'mg-unsent-photos.json');

// Whether it's safe to start again.
export function keepUnsentPhotos() {
  try {
    const kept = photoSends.keep();
    if (kept.length) keptFile().writeSync(JSON.stringify(kept));
    return true;
  } catch (e) {
    console.warn('Couldn’t keep the unsent photos', e?.message);
    return false;
  }
}

// It didn't start again after all: they're still in the queue.
export function forgetKeptPhotos() {
  try {
    const file = keptFile();
    if (file.exists) file.delete();
  } catch {}
}

try {
  const file = keptFile();
  if (file.exists) {
    const kept = JSON.parse(file.textSync());
    file.delete();
    photoSends.restore(kept);
  }
} catch (e) {
  console.warn('Couldn’t bring back the unsent photos', e?.message);
}
