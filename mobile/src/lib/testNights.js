// Test nights (Event.isTest): the e2e night and the nights the team makes on
// the dev and UAT copies to try things out. As the website's lib/testNights.js:
// they stay in lists, but never lead — not the overview's night, not the
// night reminders are about, not a cover nag. Plain functions, no React.

// The nights in a list that may lead (rows without isTest count as real).
export function realNights(events) {
  return (events || []).filter((event) => event && !event.isTest);
}

// The admin lists (GET /api/v1/admin/events, the overview's `upcoming`) only
// carry isTest once the server sends it; until then the flag comes from the
// members' list of nights (GET /api/v1/events, which has it). Adds
// isTest: true to each admin row whose id is in `testIds`.
export function markTestNights(events, testIds) {
  if (!testIds || !testIds.size) return events || [];
  return (events || []).map((event) => (event && testIds.has(event.id) && !event.isTest ? { ...event, isTest: true } : event));
}

// The ids of the test nights in a GET /api/v1/events response.
export function testNightIds(response) {
  return new Set((response?.events || []).filter((event) => event?.isTest).map((event) => event.id));
}
