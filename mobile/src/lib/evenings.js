// "Your evenings": the nights a member has been to and the gents they've met
// there, from GET /api/v1/me/evenings (worked out on the server, as the
// website's dashboard does). Kept for a few minutes, so the Profile tab and
// the members wall don't ask twice.
import { api } from './api';

const KEEP_MS = 3 * 60 * 1000;

let cache = null; // { userId, at, promise }

export function forgetEvenings() {
  cache = null;
}

// { nights: [event card…] newest first (photoCount on the latest 12 when
//   known), nightsCount, gentsMet: [{ member, nights }…] most first (at most
//   24), gentsMetCount }
export function loadEvenings(userId, { fresh = false } = {}) {
  if (!userId) return Promise.resolve({ nights: [], nightsCount: 0, gentsMet: [], gentsMetCount: 0 });
  if (!fresh && cache && cache.userId === userId && Date.now() - cache.at < KEEP_MS) return cache.promise;
  const promise = api.evenings().then((reply) => ({
    nights: reply.nightsAttended || [],
    nightsCount: reply.nightsAttendedCount ?? (reply.nightsAttended || []).length,
    gentsMet: reply.gentsMet || [],
    gentsMetCount: reply.gentsMetCount ?? (reply.gentsMet || []).length
  }));
  cache = { userId, at: Date.now(), promise };
  promise.catch(() => {
    if (cache?.promise === promise) cache = null;
  });
  return promise;
}
