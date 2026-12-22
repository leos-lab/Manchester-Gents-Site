// "Apply now" for over-the-air updates (docs/ota-updates.md). Updates
// normally take effect at the next cold start. One published with --urgent
// (manifest metadata.urgent === true) is applied sooner: when the app comes
// back to the front after at least 30 s away, unless a message is being
// written (unsent drafts would be lost by the reload).
export const URGENT_MIN_AWAY_MS = 30_000;

export const isUrgentManifest = (manifest) => manifest?.metadata?.urgent === true;

// One app state change. `awaySince` is when the app left the front (null
// while it's active); returns the new awaySince and whether to reload now.
export function urgentUpdateStep({ awaySince, nextState, now, isUpdatePending, manifest, hasDrafts = false, minAwayMs = URGENT_MIN_AWAY_MS }) {
  if (nextState !== 'active') return { awaySince: awaySince ?? now, reload: false };
  const away = awaySince == null ? 0 : now - awaySince;
  const reload = Boolean(isUpdatePending) && isUrgentManifest(manifest) && away >= minAwayMs && !hasDrafts;
  return { awaySince: null, reload };
}
