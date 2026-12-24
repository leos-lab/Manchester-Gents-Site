// Nights, and who can be reached. Pure sums: no database here. The rows are
// already without test members and others who aren't counted.
//
// A night's numbers include the guests an admin added without an account
// (placeholders), as the admin pages do. First-timers and "came back" are about
// members only.
import { daysUntil, nightPhase } from '../../tonight';

// As the site has it, "tonight" lasts until 6am the next morning (UK time).
const isOver = (event, now) => daysUntil(event, now) < 0 && nightPhase(event, now) !== 'tonight' && !(event.endTime > now);

export function nightSums({ events, signups, now }) {
  const byEvent = new Map();
  for (const signup of signups) byEvent.set(signup.eventId, [...(byEvent.get(signup.eventId) || []), signup]);

  const real = events.filter((e) => e.published && !e.isTest).sort((a, b) => a.startTime - b.startTime);
  const nights = real.map((event) => {
    const rows = byEvent.get(event.id) || [];
    const going = rows.filter((s) => s.status === 'CONFIRMED');
    const arrived = going.filter((s) => s.checkedInAt);
    const over = isOver(event, now);
    return {
      event,
      over,
      places: going.length,
      waiting: rows.filter((s) => s.status === 'WAITLISTED').length,
      // Nobody ticked off: the door list wasn't used, so we can't say.
      arrived: over && arrived.length ? arrived.length : null,
      // Members who were there: those ticked off, or all with a place without a list.
      there: (arrived.length ? arrived : going).filter((s) => !s.user.isPlaceholder).map((s) => s.user.id)
    };
  });

  const past = nights.filter((night) => night.over);
  const seen = new Set();
  for (const night of past) {
    night.firstTimers = night.there.filter((id) => !seen.has(id)).length;
    for (const id of night.there) seen.add(id);
  }
  // Newest first, gathering who was at anything since.
  const since = new Set();
  for (const [i, night] of [...past].reverse().entries()) {
    night.cameBack = i ? night.there.filter((id) => since.has(id)).length : null;
    for (const id of night.there) since.add(id);
  }

  // Every night that has happened, any in progress, and the next one to come.
  const ahead = nights.filter((night) => !night.over);
  const next = ahead.findIndex((night) => night.event.startTime > now);
  return [...past, ...(next < 0 ? ahead : ahead.slice(0, next + 1))]
    .sort((a, b) => b.event.startTime - a.event.startTime)
    .map(({ event, places, waiting, arrived, firstTimers = null, cameBack = null }) => ({
      id: event.id,
      slug: event.slug,
      title: event.title,
      date: event.startTime.toISOString(),
      places,
      waiting,
      turnedUp: arrived,
      noShows: arrived === null ? null : places - arrived,
      firstTimers,
      cameBack
    }));
}

export function reachSums({ members }) {
  return {
    push: members.filter((m) => m._count.pushTokens || m._count.webPushSubscriptions).length,
    emailNews: members.filter((m) => m.emailNews).length,
    members: members.length
  };
}
