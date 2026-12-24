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
export function signAppToken({ sid, ...claims }) {
  return signChatToken({ ...claims, ...(sid ? { sid } : {}), kind: 'app' }, secret(), APP_TOKEN_TTL_SECONDS);
}

export function verifyAppToken(token) {
  if (!token || !secret()) return null;
  const claims = verifyChatToken(token, secret());
  return claims && claims.kind === 'app' ? claims : null;
}

// The sign-in id for a token without a `sid` (from before sign-ins were noted, or
// it couldn't be at the time): always the same for the same token, so nobody needs
// a new token just to have one. Shaped like a UUID.
export function oldTokenSignInId({ sub, iat }) {
  const hash = createHash('sha256').update(`${sub}:${iat}`).digest('hex');
  return [hash.slice(0, 8), hash.slice(8, 12), hash.slice(12, 16), hash.slice(16, 20), hash.slice(20, 32)].join('-');
}

// The sign-in id of a token that has been checked (verifyAppToken's claims).
export const tokenSignInId = (claims) => claims.sid || (typeof claims.iat === 'number' ? oldTokenSignInId(claims) : null);

// A new token for the same member, session versions and noted sign-in, if the
// caller's app token was issued more than APP_TOKEN_REFRESH_AFTER_SECONDS ago;
// else null. Never only to add a `sid`: the app stores whatever it's sent, even
// if the member has signed out meanwhile.
// `user` comes from getRequestUser (via: 'app' carries the token's claims).
export function refreshedAppToken(user, nowSeconds = Math.floor(Date.now() / 1000)) {
  if (user?.via !== 'app' || !secret() || typeof user.tokenIssuedAt !== 'number') return null;
  if (nowSeconds - user.tokenIssuedAt < APP_TOKEN_REFRESH_AFTER_SECONDS) return null;
  return signAppToken({ sub: user.id, sv: user.globalSessionVersion, uv: user.sessionVersion, sid: user.signInId });
}
