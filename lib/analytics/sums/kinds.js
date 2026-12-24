// Who's signed in where. Pure sums: no database here.
const MONTH_MS = 30 * 24 * 60 * 60 * 1000;

// Not ended, and used in the last 30 days. A website cookie lasts 30 days from
// signing in (page views don't renew it), so an older one only counts if it was
// used after that: it was renewed after all.
export function inUse(row, now) {
  if (row.endedAt || now - row.lastUsedAt > MONTH_MS) return false;
  return row.kind !== 'WEB' || now - row.signedInAt <= MONTH_MS || row.lastUsedAt - row.signedInAt >= MONTH_MS;
}

// Members, not sign-ins: each is web only, app only or both.
export function kindTotals(rows, now) {
  const members = new Map();
  for (const row of rows) {
    if (!inUse(row, now)) continue;
    const member = members.get(row.userId) || {};
    member[row.kind === 'WEB' ? 'web' : 'app'] = true;
    members.set(row.userId, member);
  }
  const totals = { webOnly: 0, appOnly: 0, both: 0 };
  for (const { web, app } of members.values()) totals[web && app ? 'both' : web ? 'webOnly' : 'appOnly'] += 1;
  return totals;
}
