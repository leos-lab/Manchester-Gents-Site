// "Your evenings": the nights a member has been to, the gents they've met
// there, and the nights they've shared with another member.
//
// The app API has no endpoint for these yet (the website works them out on
// the server, lib/memberNights.js), so they're built from what it does have:
// past nights from /api/v1/events?scope=past (with this member's RSVP), and
// each of those nights' guest lists from /api/v1/events/:id (shown to members
// who were going). Only the latest MAX_NIGHTS nights are read, and the result
// is kept for a few minutes.
import { api } from './api';
import { tallyGentsMet, nightsBeenTo } from './eveningsTally';

const MAX_NIGHTS = 16;
const KEEP_MS = 3 * 60 * 1000;

let cache = null; // { userId, at, promise }

export function forgetEvenings() {
  cache = null;
}

// { nights: [event…] newest first, gentsMet: [{ member, nights, eventIds }…], details: Map }
export function loadEvenings(userId, { fresh = false } = {}) {
  if (!userId) return Promise.resolve({ nights: [], gentsMet: [], details: new Map() });
  if (!fresh && cache && cache.userId === userId && Date.now() - cache.at < KEEP_MS) return cache.promise;
  const promise = (async () => {
    const { events } = await api.events('past');
    const nights = nightsBeenTo(events);
    const details = new Map();
    // Read the guest lists a few at a time.
    const queue = nights.slice(0, MAX_NIGHTS);
    const workers = Array.from({ length: 4 }, async () => {
      while (queue.length) {
        const night = queue.shift();
        try {
          const { event } = await api.event(night.id);
          details.set(night.id, event);
        } catch {
          // a night we can't read just doesn't count
        }
      }
    });
    await Promise.all(workers);
    return { nights, gentsMet: tallyGentsMet(nights, details, userId), details };
  })();
  cache = { userId, at: Date.now(), promise };
  promise.catch(() => {
    if (cache?.promise === promise) cache = null;
  });
  return promise;
}

// The nights two members have both been to, newest first (from loadEvenings).
export function nightsTogether(evenings, memberId) {
  if (!evenings || !memberId) return [];
  const met = evenings.gentsMet.find((g) => g.member.id === memberId);
  if (!met) return [];
  return evenings.nights.filter((n) => met.eventIds.includes(n.id));
}
