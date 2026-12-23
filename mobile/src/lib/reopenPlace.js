import { placeToOpen } from './appUpdate.js';

// What the app remembers while an update starts it again: the screen to open
// (iPhone forgets the link or notification that opened it), and how long the
// last download took, for the time left. In the app's cache.
//
// expo-file-system is required here, not imported: app/+native-intent.js reads
// this before any screen has loaded, and Node tests that file without it.
function file(name) {
  const { File, Paths } = require('expo-file-system');
  return new File(Paths.cache, name);
}

function read(name) {
  try {
    const kept = file(name);
    return kept.exists ? JSON.parse(kept.textSync()) : null;
  } catch {
    return null;
  }
}

function write(name, value) {
  try {
    file(name).writeSync(JSON.stringify(value));
  } catch {}
}

function remove(name) {
  try {
    const kept = file(name);
    if (kept.exists) kept.delete();
  } catch {}
}

const PLACE = 'mg-reopen-place.json';
const TIME = 'mg-update-time.json';

export const keepPlace = (path) => (path ? write(PLACE, { path, at: Date.now() }) : remove(PLACE));
export const forgetPlace = () => remove(PLACE);

// Once: the next start is an ordinary one.
export function takePlace() {
  const kept = read(PLACE);
  if (kept) remove(PLACE);
  return placeToOpen(kept, Date.now());
}

export const lastDownloadMs = () => read(TIME)?.ms ?? null;
export const rememberDownload = (ms) => write(TIME, { ms });

// The link that opened the app this time, as it came.
let openedBy = null;
export const noteOpenedBy = (link) => {
  openedBy = link;
};
export const openedByLink = () => openedBy;
