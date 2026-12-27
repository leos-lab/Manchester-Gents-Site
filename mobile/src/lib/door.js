// The door list: ticking off members as they arrive on the night. Plain
// functions with no React or native imports, so test/door.test.mjs can run
// them in Node. app/(tabs)/home/admin/door.js uses them.

// Going members (CONFIRMED) from GET /api/v1/admin/events/:id, by name.
export function doorGuests(attendees = []) {
  return attendees
    .filter((a) => a.status === 'CONFIRMED')
    .map((a) => ({ ...a.member, checkedInAt: a.checkedInAt || null, specialRequests: a.specialRequests || null }))
    .sort((a, b) => (a.name || '').localeCompare(b.name || '', 'en-GB', { sensitivity: 'base' }));
}

// Adding gents to a night: who's on its list already, id -> status. Only
// those going (CONFIRMED) are left out of the search: a gent on the waiting
// list, or who gave his place back, can be added (he's moved to going). Nor can
// anyone who's blocked.
export function listStatuses(attendees = []) {
  return new Map(attendees.map((a) => [a.member.id, a.status]));
}

export function addableMembers(members = [], statuses = new Map()) {
  return members.filter((m) => !m.blocked && statuses.get(m.id) !== 'CONFIRMED');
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

// A reload that was already on its way when someone was ticked (or whose
// server read may have come before the tick landed) must not undo the tick.
// `touched` maps a member id to the step (a counter shared with loads) at
// which his latest tick finished, or started while still in flight; a load
// records the step it started at. Members touched since then keep the time
// the list already shows; everyone else, and anyone new, comes from the load.
export function keepNewerTicks(fresh, current, touched = {}, loadStartedAt = 0) {
  if (!current) return fresh;
  const now = new Map(current.map((g) => [g.id, g]));
  return fresh.map((g) => ((touched[g.id] ?? -Infinity) > loadStartedAt && now.has(g.id) ? { ...g, checkedInAt: now.get(g.id).checkedInAt } : g));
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

// "On the night", when the door list is the main thing: from 6 hours before
// the start until 10 hours after it.
const BEFORE = 6 * 3600 * 1000;
const AFTER = 10 * 3600 * 1000;
export function isDoorTime(startTime, now = Date.now()) {
  const start = new Date(startTime).getTime();
  return Number.isFinite(start) && now >= start - BEFORE && now <= start + AFTER;
}

// When a night's door list can be used: from 7 days before it starts until
// 7 days after it ends (after the start, when it has no end time).
// The website has the same rule (lib/doorWindow.js; its test checks they agree).
const WEEK = 7 * 24 * 3600 * 1000;
export function doorWindow(event) {
  const start = new Date(event?.startTime ?? NaN).getTime();
  const end = new Date(event?.endTime ?? NaN).getTime();
  return { opens: start - WEEK, closes: (end > start ? end : start) + WEEK };
}
export function isDoorOpen(event, now = Date.now()) {
  const { opens, closes } = doorWindow(event);
  return Number(now) >= opens && Number(now) <= closes;
}

// The night whose door list "On the door" opens: the published one nearest
// to now whose list is open, or null.
export function doorEvent(events = [], now = Date.now()) {
  const away = (e) => Math.abs(new Date(e.startTime).getTime() - Number(now));
  return events.filter((e) => e.published !== false && isDoorOpen(e, now)).sort((a, b) => away(a) - away(b))[0] || null;
}
