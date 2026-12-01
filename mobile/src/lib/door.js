// The door list: ticking off members as they arrive on the night. Plain
// functions with no React or native imports, so test/door.test.mjs can run
// them in Node. app/(tabs)/admin/door.js uses them.

// Going members (CONFIRMED) from GET /api/v1/admin/events/:id, by name.
export function doorGuests(attendees = []) {
  return attendees
    .filter((a) => a.status === 'CONFIRMED')
    .map((a) => ({ ...a.member, checkedInAt: a.checkedInAt || null, specialRequests: a.specialRequests || null }))
    .sort((a, b) => (a.name || '').localeCompare(b.name || '', 'en-GB', { sensitivity: 'base' }));
}

export function doorCount(guests) {
  return { here: guests.filter((g) => g.checkedInAt).length, total: guests.length };
}

// "22 of 34 here", or "Nobody to tick off yet" before anyone's going.
export function doorCountLabel({ here, total }) {
  if (!total) return 'Nobody to tick off yet';
  return `${here} of ${total} here`;
}

// Optimistic ticks: `pending` maps a member id to { checkedInAt, seq } while
// the server call is in flight. The list shows pending values over the
// server's, so a reload mid-call doesn't flicker back.
export function withPending(guests, pending) {
  if (!pending || !Object.keys(pending).length) return guests;
  return guests.map((g) => (Object.prototype.hasOwnProperty.call(pending, g.id) ? { ...g, checkedInAt: pending[g.id].checkedInAt } : g));
}

export function markPending(pending, id, checkedInAt, seq) {
  return { ...pending, [id]: { checkedInAt, seq } };
}

// Drops a pending tick once its call has finished (succeeded or failed). A
// newer tap on the same member (a higher seq) stays in place.
export function settlePending(pending, id, seq) {
  if (!pending[id] || pending[id].seq !== seq) return pending;
  const next = { ...pending };
  delete next[id];
  return next;
}

// The server's answer replaces that member's time in the loaded list.
export function applyArrival(guests, id, checkedInAt) {
  return guests.map((g) => (g.id === id ? { ...g, checkedInAt: checkedInAt || null } : g));
}

// Search by name or @handle; `show` is 'all', 'waiting' (not here yet) or 'here'.
export function filterDoor(guests, q = '', show = 'all') {
  const term = q.trim().toLowerCase().replace(/^@/, '');
  return guests.filter((g) => {
    if (show === 'here' && !g.checkedInAt) return false;
    if (show === 'waiting' && g.checkedInAt) return false;
    if (!term) return true;
    return [g.name, g.firstName, g.lastName, g.preferredName, g.instagramHandle].some((v) => v && String(v).toLowerCase().includes(term));
  });
}

// "On the night": from 6 hours before the start until 10 hours after it.
const BEFORE = 6 * 3600 * 1000;
const AFTER = 10 * 3600 * 1000;
export function isDoorTime(startTime, now = Date.now()) {
  const start = new Date(startTime).getTime();
  return Number.isFinite(start) && now >= start - BEFORE && now <= start + AFTER;
}

// The event whose door list the admin home offers first, if one is on now.
export function doorEvent(events = [], now = Date.now()) {
  const on = events.filter((e) => e.published !== false && isDoorTime(e.startTime, now));
  on.sort((a, b) => Math.abs(new Date(a.startTime) - now) - Math.abs(new Date(b.startTime) - now));
  return on[0] || null;
}
