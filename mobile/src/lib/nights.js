// The app's side of "Tonight + the cover": small pure helpers around
// src/lib/tonight.js (the website's copy) for the Home, Events, event,
// profile and chat screens. No React Native imports, so it's tested in Node
// (test/nights.test.mjs).
import { currentNight, londonParts, nightDateLabel, nightPhase, nightShortDate, venueShortName } from './tonight.js';

// Upcoming and past lists from /api/v1/events, as one list without repeats.
// (A night that started an hour ago is already in "past".)
export function mergeNights(...lists) {
  const seen = new Map();
  for (const list of lists) for (const event of list || []) if (event?.id && !seen.has(event.id)) seen.set(event.id, event);
  return [...seen.values()];
}

// The night a screen leads with, and the nights around it.
//   lead   { event, phase } (currentNight) or null
//   later  upcoming nights after the lead, soonest first
//   past   nights that have started, newest first (not the lead)
export function nightsOverview(upcoming, past, now = new Date()) {
  const all = mergeNights(upcoming, past);
  const lead = currentNight(all, now);
  const leadId = lead?.event?.id;
  const time = (e) => new Date(e.startTime).getTime();
  const later = all.filter((e) => e.id !== leadId && time(e) > now.getTime()).sort((a, b) => time(a) - time(b));
  const pastNights = all.filter((e) => e.id !== leadId && time(e) <= now.getTime()).sort((a, b) => time(b) - time(a));
  return { lead, later, past: pastNights };
}

// The member's own place: 'CONFIRMED' | 'WAITLISTED' | null. Lists carry a
// string, an event's detail carries { status }.
export function rsvpStatus(event) {
  const value = event?.myRsvp;
  const status = typeof value === 'string' ? value : value?.status || null;
  return status === 'CANCELLED' ? null : status;
}

// "12 places left", "No places left", or null when there's no limit.
export function placesLine(event) {
  if (event?.spotsLeft == null) return null;
  if (event.spotsLeft === 0) return 'No places left';
  return `${event.spotsLeft} ${event.spotsLeft === 1 ? 'place' : 'places'} left`;
}

// "112 photos", or null.
export function photosLine(total) {
  if (!Number.isInteger(total) || total <= 0) return null;
  return `${total} ${total === 1 ? 'photo' : 'photos'}`;
}

// "4 nights" / "1 night".
export function nightsCount(n) {
  return `${n} ${n === 1 ? 'night' : 'nights'}`;
}

// A shelf cover's corner: its photo count, else "You were there".
export function shelfDetail(event) {
  return photosLine(event?.photoCount) || (rsvpStatus(event) === 'CONFIRMED' ? 'You were there' : null);
}

// "34 going" / "One gent going".
export function goingLine(count) {
  if (!count) return null;
  return `${count} going`;
}

// "Friday 24 January at Albert’s Schloss" (the year only when it isn't this year).
export function nightWhere(event, now = new Date()) {
  const p = londonParts(event?.startTime);
  if (!p) return '';
  const date = nightDateLabel(event, { time: false, year: p.year !== londonParts(now)?.year });
  const venue = venueShortName(event?.location);
  return venue ? `${date} at ${venue}` : date;
}

// "Thursday 16 January, from 7pm, at The Lodge, Spinningfields" (the event page's line).
export function nightWhen(event, now = new Date()) {
  const p = londonParts(event?.startTime);
  if (!p) return '';
  const date = nightDateLabel(event, { year: p.year !== londonParts(now)?.year });
  return event?.location ? `${date}, at ${event.location}` : date;
}

// "16 Jan" on shelf covers, with the year once it's not this year.
export function shelfDate(event, now = new Date()) {
  const p = londonParts(event?.startTime);
  return nightShortDate(event, { year: Boolean(p) && p.year !== londonParts(now)?.year });
}

// Directions in the phone's maps app: Apple Maps on iOS, Google Maps elsewhere.
export function directionsUrl(location, os = 'ios') {
  if (!location) return null;
  const q = encodeURIComponent(location);
  return os === 'ios' ? `https://maps.apple.com/?q=${q}` : `https://www.google.com/maps/search/?api=1&query=${q}`;
}

// The cover's buttons, the one thing to do now first (at most two), as on the
// website's event page. Keys: rsvp, chat, calendar, directions, photos.
//   phase    nightPhase(event)
//   status   rsvpStatus(event)
//   canChat  the member may open the night's chat
export function coverActions(event, { now = new Date(), status = rsvpStatus(event), canChat = false } = {}) {
  if (!event?.startTime) return [];
  const phase = nightPhase(event, now);
  const started = new Date(event.startTime) <= now;
  const going = status === 'CONFIRMED';
  const closed = Boolean(event.signupDeadline) && new Date(event.signupDeadline) < now;
  const full = event.spotsLeft === 0;
  const actions = [];
  if (!started) {
    if (going) {
      if (canChat) actions.push({ key: 'chat', label: 'Open the event chat' });
      if (phase === 'tonight' && event.location) actions.push({ key: 'directions', label: 'Directions' });
      else actions.push({ key: 'calendar', label: 'Add to calendar' });
    } else if (!status && !closed && !full) {
      actions.push({ key: 'rsvp', label: 'Count me in' });
    }
  } else {
    if (phase === 'tonight') {
      if (canChat) actions.push({ key: 'chat', label: 'Open the chat' });
      if (event.location) actions.push({ key: 'directions', label: 'Directions' });
    }
    actions.push({ key: 'photos', label: 'See the photos' });
  }
  return actions.slice(0, 2);
}

// The right-hand side of a later night's strip ({ title, text, highlight }).
export function stripStatus(event) {
  const status = rsvpStatus(event);
  if (status === 'CONFIRMED') return { title: 'You’re going', highlight: true };
  if (status === 'WAITLISTED') return { title: 'On the waiting list' };
  if (!event?.location) return { title: 'Save the date', text: 'Venue to be announced' };
  const places = placesLine(event);
  return places ? { title: places } : null;
}

// "Who you’ll see on Thursday" / "tomorrow" / "tonight".
export function whoYoullSee(event, now = new Date()) {
  const start = londonParts(event?.startTime);
  const today = londonParts(now);
  const ahead = start && today ? start.dayNumber - today.dayNumber : null;
  if (ahead === 0) return 'Who you’ll see tonight';
  if (ahead === 1) return 'Who you’ll see tomorrow';
  return `Who you’ll see on ${start?.weekday || 'the night'}`;
}

// The cover's aside: where things stand ({ title, text } or null).
export function coverAside(event, { now = new Date(), status = rsvpStatus(event), photos = null } = {}) {
  if (!event?.startTime) return null;
  const going = event.attendeeCount || 0;
  const started = new Date(event.startTime) <= now;
  if (started) {
    const count = photosLine(photos);
    if (!going && !count) return null;
    return { title: going ? `${going} came` : count, text: going ? count : null };
  }
  if (status === 'CONFIRMED') return { title: 'You’re going', text: going ? `${going} going` : null };
  if (status === 'WAITLISTED') return { title: 'You’re on the waiting list', text: going ? `${going} going` : null };
  if (going) return { title: `${going} going`, text: placesLine(event) };
  if (placesLine(event)) return { title: placesLine(event), text: 'Be the first to say you’re coming' };
  return null;
}

// The last earlier night at the same venue ("Last time here"), from a list.
export function lastTimeHere(event, nights) {
  const venue = normaliseVenue(event?.location);
  if (!venue) return null;
  const start = new Date(event.startTime).getTime();
  return (
    (nights || [])
      .filter((n) => n.id !== event.id && normaliseVenue(n.location) === venue && new Date(n.startTime).getTime() < start)
      .sort((a, b) => new Date(b.startTime) - new Date(a.startTime))[0] || null
  );
}

function normaliseVenue(location) {
  return (venueShortName(location) || '').toLowerCase().replace(/[’‘]/g, "'").trim();
}

// Does a night's chat get the "Tonight" banner right now?
export function isTonight(event, now = new Date()) {
  return nightPhase(event, now) === 'tonight';
}
