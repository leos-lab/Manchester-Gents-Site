// How far app updates have got. Pure sums: no database here.
const MONTH_MS = 30 * 24 * 60 * 60 * 1000;
// An iPhone and an Android update this close, with the same message, are one.
const PAIR_MS = 60 * 60 * 1000;
const LISTED = 10;
const PLATFORMS = ['ios', 'android'];

// Updates only follow on from others for the same platform and runtime version.
const track = (row) => `${row.platform} ${row.runtimeVersion}`;
const share = (on, of) => ({ on, of, percent: of ? Math.round((on / of) * 100) : null });

// key -> the most recently published update with it.
function newestBy(updates, key) {
  const newest = new Map();
  for (const update of updates) {
    if (!(newest.get(key(update))?.publishedAt >= update.publishedAt)) newest.set(key(update), update);
  }
  return newest;
}

// Oldest first, each update joins the nearest line that has its message and
// still lacks its platform.
function lines(updates) {
  const out = [];
  for (const update of [...updates].sort((a, b) => a.publishedAt - b.publishedAt)) {
    let best;
    for (const line of out) {
      if (line.message !== update.message || line[update.platform]) continue;
      const other = line.ios || line.android;
      const apart = update.publishedAt - other.publishedAt;
      if (apart <= PAIR_MS && (!best || apart < best.apart)) best = { line, apart };
    }
    if (best) best.line[update.platform] = update;
    else out.push({ message: update.message, publishedAt: update.publishedAt, [update.platform]: update });
  }
  return out;
}

// When each runtime first appeared: its first publish, or the first phone seen
// with it. Runtime versions are fingerprints, so this is the only order they
// have. A phone's firstSeenAt stays when a store update moves it to another
// runtime, so one that has run another runtime's update dates nothing.
function runtimeStarts(installs, byId, history) {
  const starts = new Map();
  const note = (row, date) => {
    if (!(starts.get(track(row)) <= date)) starts.set(track(row), date);
  };
  for (const update of byId.values()) note(update, update.publishedAt);
  for (const install of installs) {
    const moved = (history.get(install.id) || []).some((id) => byId.has(id) && track(byId.get(id)) !== track(install));
    if (!moved) note(install, install.firstSeenAt);
  }
  return starts;
}

export function updateSums({ installs, reached, updates, now }) {
  const seen = installs.filter((install) => now - install.lastSeenAt <= MONTH_MS);
  const byId = new Map(updates.map((update) => [update.id, update]));
  const history = new Map();
  for (const { installId, updateId } of reached) history.set(installId, [...(history.get(installId) || []), updateId]);

  // The publish time of the furthest each phone has got, on its own track.
  const got = new Map();
  for (const install of seen) {
    let newest = -Infinity;
    for (const id of [install.updateId, ...(history.get(install.id) || [])]) {
      const update = byId.get(id);
      if (update && track(update) === track(install)) newest = Math.max(newest, update.publishedAt.getTime());
    }
    got.set(install.id, newest);
  }
  const has = (install, update) => got.get(install.id) >= update.publishedAt.getTime();

  const latestOf = newestBy(updates, track);
  const newestOf = newestBy(updates, (update) => update.platform); // whatever the runtime

  const latest = { on: 0, of: 0 };
  for (const install of seen) {
    const update = latestOf.get(track(install));
    if (!update) continue;
    latest.of += 1;
    // Rolled back: since the newest was published, the phone has been told the
    // built-in version is the one to be on, or that the newest it runs isn't.
    const rolledBack = install.builtIn && install.onLatest && install.lastSeenAt >= update.publishedAt;
    const withdrawn = install.updateId === update.id && !install.onLatest;
    if (rolledBack || (has(install, update) && !withdrawn)) latest.on += 1;
  }

  // Needs the store: on a runtime older than the newest update's. One message
  // published to two runtimes within the hour is one fix, and both have it.
  const starts = runtimeStarts(installs, byId, history);
  const needsStore = {};
  for (const platform of PLATFORMS) {
    const newest = newestOf.get(platform);
    const current = new Set(
      updates.filter((u) => u.platform === platform && u.message === newest?.message && newest.publishedAt - u.publishedAt <= PAIR_MS).map(track)
    );
    const since = Math.max(...[...current].map((key) => starts.get(key)));
    needsStore[platform] = seen.filter((i) => i.platform === platform && !current.has(track(i)) && starts.get(track(i)) < since).length;
  }

  const takeUp = (update) => {
    if (!update) return null;
    const phones = seen.filter((install) => track(install) === track(update));
    return share(phones.filter((install) => has(install, update)).length, phones.length);
  };
  const list = lines(updates)
    .sort((a, b) => b.publishedAt - a.publishedAt)
    .slice(0, LISTED)
    .map((line) => {
      const ids = [line.ios?.id, line.android?.id];
      return {
        message: line.message,
        publishedAt: line.publishedAt.toISOString(),
        ios: takeUp(line.ios),
        android: takeUp(line.android),
        failed: seen.filter((install) => install.failedUpdateIds.some((id) => ids.includes(id))).length
      };
    });

  return { latestPercent: share(latest.on, latest.of).percent, latest, needsStore, list };
}
