// Over-the-air updates members can see (docs/ota-updates.md). Opening the app
// afresh: a full screen while the update downloads, then the app reopens
// (src/components/UpdateGate.js). Coming back to an app that was still open:
// a pop-up once it's ready (src/components/UpdateOffer.js). Plain functions,
// no React, so Node can test them (test/appUpdate.test.mjs).

// The longest the splash screen waits to hear whether there's an update.
export const CHECK_MS = 1500;
// Then the longest the update screen keeps them out: after that they go in,
// and the update is used the next time the app is opened.
export const GIVE_UP_MS = 10_000;
// At least long enough to read.
export const SHOW_MS = 1800;

const FIRST_GUESS_MS = 6000;

// `updates` is useUpdates(). 'wait' (splash screen), 'show' (the update
// screen), 'reopen' or 'open' (the app). Once 'open', it's never asked again.
export function launchStep({ updates, sinceOpen, sinceShown = null }) {
  // It has just reopened, perhaps for this: never twice in a row.
  if (updates.restartCount > 0) return 'open';
  const found = updates.isUpdatePending || updates.isUpdateAvailable || updates.isDownloading;
  if (sinceShown === null && !found) {
    if (updates.checkError || !updates.isStartupProcedureRunning) return 'open';
    return sinceOpen < CHECK_MS ? 'wait' : 'open';
  }
  if (updates.isUpdatePending) return (sinceShown ?? 0) < SHOW_MS ? 'show' : 'reopen';
  if (updates.downloadError || (sinceShown ?? 0) >= GIVE_UP_MS) return 'open';
  return 'show';
}

// How long it should take: as long as the last one did on this phone. (Expo's
// own progress counts files, not bytes, and one file is nearly all of it: it
// would sit at 98%.)
export function estimateFor(lastMs) {
  if (typeof lastMs !== 'number' || !Number.isFinite(lastMs)) return FIRST_GUESS_MS;
  return Math.min(GIVE_UP_MS, Math.max(2000, lastMs));
}

export function etaText({ elapsed, estimate }) {
  const seconds = Math.ceil((estimate - elapsed) / 1000);
  return seconds > 1 ? `About ${seconds} seconds left` : 'Nearly there';
}

export function barShown({ elapsed, estimate, ready = false }) {
  return ready ? 1 : Math.min(0.95, elapsed / estimate);
}

// Coming back to the app after a minute or more, at most every 10 minutes.
export const MIN_AWAY_MS = 60_000;
export const RECHECK_MS = 10 * 60_000;
export const dueOnReturn = ({ away, sinceCheck }) => away >= MIN_AWAY_MS && sinceCheck >= RECHECK_MS;

// "Later" is left alone for a day (opening the app afresh uses it anyway).
export const OFFER_AGAIN_MS = 24 * 60 * 60_000;

export function offerNow({ id, now, path, busy, active, offered }) {
  if (!id || !active || busy || !canInterrupt(path)) return false;
  return offered?.id !== id || now - offered.at >= OFFER_AGAIN_MS;
}

// Screens to read, which open again as they were. Not Admin, forms or sheets,
// where something may be half typed.
const TABS = '(?:home|events|members|chats|profile)';
const READING = new RegExp(`^/(?:${TABS}|(?:${TABS}/)?(?:event|gallery|member|chat)/[^/]+|${TABS}/(?:members|notifications))/?$`);
export const canInterrupt = (path) => READING.test(String(path || ''));

// Where they were, or were headed, kept while the app reopens.
export const PLACE_MS = 2 * 60_000;
export function placeToOpen(kept, now) {
  if (typeof kept?.path !== 'string' || !(now >= kept.at && now - kept.at <= PLACE_MS)) return null;
  return kept.path;
}
