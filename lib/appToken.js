// The app's sign-in token (60 days, sent as "Authorization: Bearer ...").
// Signed with APP_TOKEN_SECRET, which only the website Worker holds, so the
// chat server (which has CHAT_TOKEN_SECRET) can't mint one. Until that secret
// is set on a test copy it falls back to CHAT_TOKEN_SECRET, as before; the
// live site never falls back (app sign-in is off until the secret is set).
// The app opens chat with a 1-hour chat token from /api/v1/chat/token.
import { createHash } from 'node:crypto';
import { signChatToken, verifyChatToken } from './chatToken';
import { stageFromHost } from './stage';

export const APP_TOKEN_TTL_SECONDS = 60 * 60 * 24 * 60; // "log everyone out" still works via the session version
// GET /api/v1/me hands back a fresh token (`refreshedToken`) once the one in
// use is this old, so a member who opens the app now and then stays signed in.
export const APP_TOKEN_REFRESH_AFTER_SECONDS = 60 * 60 * 24 * 30;

function isLiveSite() {
  try {
    return stageFromHost(new URL(process.env.NEXTAUTH_URL || '').host) === 'prod';
  } catch {
    return false;
  }
}

const secret = () => process.env.APP_TOKEN_SECRET || (isLiveSite() ? null : process.env.CHAT_TOKEN_SECRET);

export const appTokenConfigured = () => Boolean(secret());

// claims: { sub, sv, uv, sid }. `sid`: the id of their noted sign-in, if it has
// one (lib/analytics/signIns.js). It's only for counting: no check looks at it.
// `dates`: another token's { iat, exp }, to keep them; otherwise 60 days from now.
export function signAppToken({ sid, ...claims }, dates) {
  const all = { ...claims, ...(sid ? { sid } : {}), kind: 'app' };
  return dates ? signChatToken(all, secret(), dates.exp - dates.iat, dates.iat) : signChatToken(all, secret(), APP_TOKEN_TTL_SECONDS);
}

export function verifyAppToken(token) {
  if (!token || !secret()) return null;
  const claims = verifyChatToken(token, secret());
  return claims && claims.kind === 'app' ? claims : null;
}

// The sign-in id for a token from before sign-ins were noted: always the same for
// the same token, so requests made together agree on one. Shaped like a UUID.
// Only for the claims of a token that has been checked.
export function oldTokenSignInId({ sub, iat }) {
  const hash = createHash('sha256').update(`${sub}:${iat}`).digest('hex');
  return [hash.slice(0, 8), hash.slice(8, 12), hash.slice(12, 16), hash.slice(16, 20), hash.slice(20, 32)].join('-');
}

// A new token for the same member and session versions, or null if the caller can
// keep the one they have. `user` comes from getRequestUser (via: 'app' carries
// the token's claims), `signInId` is their noted sign-in, `now` is in seconds.
// - Issued more than APP_TOKEN_REFRESH_AFTER_SECONDS ago: 60 more days.
// - Its sign-in has only now been noted: the same token with that id, and the same
//   dates, so it lasts no longer than the old one and is refreshed no later.
export function refreshedAppToken(user, { signInId, now = Math.floor(Date.now() / 1000) } = {}) {
  if (user?.via !== 'app' || !secret() || typeof user.tokenIssuedAt !== 'number') return null;
  const claims = { sub: user.id, sv: user.globalSessionVersion, uv: user.sessionVersion, sid: signInId };
  if (now - user.tokenIssuedAt >= APP_TOKEN_REFRESH_AFTER_SECONDS) return signAppToken(claims);
  if (signInId && signInId !== user.signInId) return signAppToken(claims, { iat: user.tokenIssuedAt, exp: user.tokenExpiresAt });
  return null;
}
