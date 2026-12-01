// Photo counts for the app API's event cards, without ever holding a reply up
// for long: each count is one small Pinstripe request, cached for five
// minutes and shared with the website page that shows the same count.
import { galleryTotals } from '@/app/events/_lib/nights';
import { nightPhotoCount } from './memberNights';

// How many past nights get a photo count in one reply (as the website's
// What's on shelf).
export const COUNTED_PAST_NIGHTS = 12;
const WAIT_MS = 2500;

function within(promise, ms, fallback) {
  let timer;
  return Promise.race([
    promise.catch(() => fallback),
    new Promise((resolve) => {
      timer = setTimeout(() => resolve(fallback), ms);
    })
  ]).finally(() => clearTimeout(timer));
}

// Map of eventId -> count (or null) for the first COUNTED_PAST_NIGHTS of
// `events` that have started, as the website's What's on page counts them
// (galleryTotals). Gives up after 2.5 seconds with an empty map.
export function shelfPhotoCounts(events, now = new Date()) {
  const past = (events || []).filter((e) => e?.startTime && new Date(e.startTime) < now).slice(0, COUNTED_PAST_NIGHTS);
  if (!past.length) return Promise.resolve(new Map());
  return within(galleryTotals(past), WAIT_MS, new Map());
}

// The same for "Your evenings", as the website's dashboard counts them
// (nightPhotoCount: 2.5 second timeout each).
export async function eveningPhotoCounts(events) {
  const list = (events || []).slice(0, COUNTED_PAST_NIGHTS);
  const counts = await Promise.all(list.map((event) => nightPhotoCount(event).catch(() => null)));
  return new Map(list.map((event, i) => [event.id, counts[i]]));
}
