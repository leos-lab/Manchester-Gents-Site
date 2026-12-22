import { Directory, Paths } from 'expo-file-system';

// Chat photos downloaded to save or share (app/chat-photo.js), in the app's
// own cache.
const folder = () => new Directory(Paths.cache, 'mg-chat-photos');

export function chatPhotoFolder() {
  const dir = folder();
  dir.create({ idempotent: true });
  return dir;
}

// Signing out: they're private to the member who was signed in. Never throws,
// so it can't stop the sign-out.
export function clearChatPhotos() {
  try {
    const dir = folder();
    if (dir.exists) dir.delete();
  } catch (e) {
    console.warn('Couldn’t clear the chat photos', e?.message);
  }
}
