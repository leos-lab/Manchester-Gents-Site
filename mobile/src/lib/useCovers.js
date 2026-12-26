// Covers for screens that get nights without one resolved (the admin API's
// nights): the same cover members see, worked out as src/lib/useNights.js
// and the website do it (src/lib/cover.js). The nights it borrows from (the
// published ones members see) and the club cover are loaded once and shared,
// and refreshed at most once a minute when a screen asks for them, or when a
// photo is hidden (it may be one of them).
//   const coverOf = useCoverResolver();
//   <CoverImage cover={coverOf(event)} … />
import { useCallback, useEffect, useSyncExternalStore } from 'react';
import { api } from './api';
import { loadContent } from './content';
import { clubCoverFromHero, coverFor } from './cover';
import { hiddenPhotos, onHiddenPhotos } from './hiddenPhotos';

const FRESH_MS = 60_000;
let state = { candidates: [], club: null, loadedAt: 0, gone: null };
let pending = null;
const listeners = new Set();

function load() {
  const gone = hiddenPhotos();
  if (pending || (state.gone === gone && Date.now() - state.loadedAt < FRESH_MS)) return pending;
  pending = Promise.all([
    api.events('upcoming').catch(() => ({ events: [] })),
    api.events('past').catch(() => ({ events: [] })),
    loadContent().catch(() => null)
  ])
    .then(([up, past, content]) => {
      state = { candidates: [...(up.events || []), ...(past.events || [])], club: clubCoverFromHero(content?.hero), loadedAt: Date.now(), gone };
      listeners.forEach((listener) => listener());
    })
    .finally(() => {
      pending = null;
    });
  return pending;
}

function subscribe(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

// A function from a night to its cover (or null for the placeholder). A
// cover the night already carries (`event.cover`) wins.
export function useCoverResolver() {
  const current = useSyncExternalStore(subscribe, () => state);
  useEffect(() => {
    load();
    return onHiddenPhotos(load);
  }, []);
  return useCallback(
    (event) => {
      if (!event) return null;
      if (event.cover?.url) return event.cover;
      return coverFor(event, { candidates: current.candidates, club: current.club });
    },
    [current]
  );
}
