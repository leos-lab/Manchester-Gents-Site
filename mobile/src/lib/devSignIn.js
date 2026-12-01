// The simulator sign-in link for testers: mcrgents.dev://dev-sign-in?token=…
// (scripts/sim-sign-in.sh at the repo root sends it). Development builds
// only: UAT and store builds must never accept a token from a link, so they
// go straight home. Pure, so the guard is tested in Node (test/devSignIn.test.mjs).
//
// Returns { action: 'home' } or { action: 'validate', token }.
export function devSignInDecision({ isDevBuild, token }) {
  if (isDevBuild !== true) return { action: 'home' };
  const value = Array.isArray(token) ? token[0] : token;
  if (typeof value !== 'string') return { action: 'home' };
  const trimmed = value.trim();
  // App tokens are long opaque strings; anything else isn't worth a request.
  if (trimmed.length < 20 || trimmed.length > 4096 || /\s/.test(trimmed)) return { action: 'home' };
  return { action: 'validate', token: trimmed };
}
