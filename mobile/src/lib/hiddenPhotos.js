// Gallery photos hidden from everyone since this phone loaded them: reporting
// that someone in one may be under 18 hides it at once. The gallery and the
// full-screen viewer that are open drop them too. Plain JS, tested in Node.
let hidden = new Set();
const listeners = new Set();

export const hiddenPhotos = () => hidden;

export function hidePhoto(id) {
  if (hidden.has(String(id))) return;
  hidden = new Set(hidden).add(String(id));
  for (const fn of listeners) fn();
}

// For useSyncExternalStore(onHiddenPhotos, hiddenPhotos).
export function onHiddenPhotos(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
