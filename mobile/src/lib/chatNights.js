import { useEffect, useMemo, useState } from 'react';
import { api } from './api';
import { nightsKey } from './chatList';

// Night rooms' extras: each night's cover (with the website's fallbacks), its
// start time and venue, from /api/v1/me/chat-nights. Until that endpoint is on
// the server, a room's own fields stand in (coverImageUrl from the room list;
// the venue from /api/v1/events/:id when the "Tonight" banner needs it).
// Kept for the session, a few minutes at a time.
const KEEP_MS = 5 * 60 * 1000;
const cache = new Map(); // eventId -> { at, night, own }, own being its own cover in the list then
let endpointMissing = false;

async function fetchNights(eventIds) {
  if (endpointMissing || !eventIds.length) return {};
  try {
    const { nights } = await api.chatNights(eventIds);
    return nights || {};
  } catch (e) {
    if (e.status === 404) endpointMissing = true;
    return {};
  }
}

// { [eventId]: { title, startTime, location, going, cover } } for the rooms' nights.
export function useChatNights(rooms) {
  const key = useMemo(() => nightsKey(rooms.filter((r) => r.kind === 'EVENT')), [rooms]);
  const [nights, setNights] = useState({});
  useEffect(() => {
    const covers = new Map(JSON.parse(key)); // each night's own
    const list = [...covers.keys()];
    if (!list.length) return undefined;
    let cancelled = false;
    // Its cover may have been taken down since.
    const fresh = (id) => cache.has(id) && Date.now() - cache.get(id).at < KEEP_MS && cache.get(id).own === covers.get(id);
    const missing = list.filter((id) => !fresh(id));
    fetchNights(missing).then((found) => {
      for (const [id, night] of Object.entries(found)) cache.set(id, { at: Date.now(), night, own: covers.get(id) });
      if (!cancelled) setNights(Object.fromEntries(list.filter((id) => cache.has(id)).map((id) => [id, cache.get(id).night])));
    });
    return () => {
      cancelled = true;
    };
  }, [key]);
  return nights;
}

// One night room's night: { title, startTime, location, cover? }.
export async function nightForRoom(eventId) {
  if (!eventId) return null;
  const hit = cache.get(eventId);
  if (hit && Date.now() - hit.at < KEEP_MS) return hit.night;
  const found = (await fetchNights([eventId]))[eventId];
  if (found) {
    cache.set(eventId, { at: Date.now(), night: found });
    return found;
  }
  const { event } = await api.event(eventId);
  const night = { title: event.title, startTime: event.startTime, location: event.location, coverImageUrl: event.coverImageUrl, coverFocus: event.coverFocus, going: event.attendeeCount };
  cache.set(eventId, { at: Date.now(), night });
  return night;
}
