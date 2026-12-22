// A photo file's type from its name, for Android's share sheet: apps choose
// whether they take it by this. No React or native imports (test/fit.test.mjs).
const TYPES = { png: 'image/png', webp: 'image/webp', gif: 'image/gif', heic: 'image/heic', heif: 'image/heif' };

export function photoType(uri) {
  const ext = String(uri || '').split(/[?#]/)[0].match(/\.(\w+)$/)?.[1]?.toLowerCase();
  return TYPES[ext] || 'image/jpeg';
}
