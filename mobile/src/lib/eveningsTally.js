// Pure counting for src/lib/evenings.js (tested in Node: test/nights.test.mjs).

// Past nights the member had a confirmed place at, newest first.
export function nightsBeenTo(pastEvents) {
  return (pastEvents || [])
    .filter((e) => e?.myRsvp === 'CONFIRMED' || e?.myRsvp?.status === 'CONFIRMED')
    .sort((a, b) => new Date(b.startTime) - new Date(a.startTime));
}

// Everyone who was at one of `nights` with the member, most nights shared
// first (then by name): [{ member, nights, eventIds }].
// `details` maps event id -> the event's detail (with `attendees`).
export function tallyGentsMet(nights, details, myId) {
  const met = new Map();
  for (const night of nights || []) {
    const attendees = details?.get?.(night.id)?.attendees || [];
    for (const member of attendees) {
      if (!member?.id || member.id === myId) continue;
      const entry = met.get(member.id) || { member, nights: 0, eventIds: [] };
      entry.nights += 1;
      entry.eventIds.push(night.id);
      met.set(member.id, entry);
    }
  }
  return [...met.values()].sort((a, b) => b.nights - a.nights || String(a.member.name).localeCompare(String(b.member.name)));
}

// "4 nights" / "1 night".
export function nightsCount(n) {
  return `${n} ${n === 1 ? 'night' : 'nights'}`;
}
