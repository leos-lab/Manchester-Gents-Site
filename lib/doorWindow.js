// When a night's door list can be used: from 7 days before it starts until
// 7 days after it ends (after the start, when it has no end time).
// The app has the same rule (mobile/src/lib/door.js; test/doorWindow.test.mjs
// checks they agree).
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
