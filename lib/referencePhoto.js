import { STILL_WORDS, isStillPhoto } from './photoUpload';

export const MAX_PHOTO_SIZE = 10 * 1024 * 1024;
export const TOO_BIG = 'Photos must be 10MB or smaller.';

// What's wrong with a chosen reference photo, in words, or null.
export function photoProblem(file) {
  if (file.size > MAX_PHOTO_SIZE) return TOO_BIG;
  return isStillPhoto(file) ? null : STILL_WORDS;
}

// The photo in a form sent to /api/profile/photo: { file, form } or { error }.
export async function referencePhotoFrom(request) {
  const form = await request.formData().catch(() => new FormData());
  const file = form.get('file');
  if (!file || typeof file.arrayBuffer !== 'function') return { error: 'No image provided.' };
  const error = photoProblem(file);
  return error ? { error } : { file, form };
}
