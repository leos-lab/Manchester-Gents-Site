// "Your place at a night changed" (Count me in, giving a place back), so
// every screen showing nights reloads at once: Home, What's on, Profile and
// the night's page. A sheet closing doesn't always refocus the screen under
// it, and Home keeps the lead night's details apart from the list, so
// focus-based reloading alone left Home saying "Count me in" after booking.
import { useEffect, useRef } from 'react';
import { onHiddenPhotos } from './hiddenPhotos.js';

const listeners = new Set();

export function notifyNightsChanged(eventId) {
  listeners.forEach((listener) => listener(eventId));
}

export function onNightsChanged(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

// A gallery photo hidden from everyone may be a night's cover or one of its
// featured photos, or borrowed by another night: they all reload.
onHiddenPhotos(() => notifyNightsChanged());

export function useNightsChanged(callback) {
  const latest = useRef(callback);
  latest.current = callback;
  useEffect(() => onNightsChanged((eventId) => latest.current?.(eventId)), []);
}
