// The app's sign-in token (60 days, sent as "Authorization: Bearer ...").
// Signed with APP_TOKEN_SECRET, which only the website Worker holds, so the
// chat server (which has CHAT_TOKEN_SECRET) can't mint one. Until that secret
// is set on a test copy it falls back to CHAT_TOKEN_SECRET, as before; the
// live site never falls back (app sign-in is off until the secret is set).
// The app opens chat with a 1-hour chat token from /api/v1/chat/token.
import { signChatToken, verifyChatToken } from './chatToken';
import { stageFromHost } from './stage';

export const APP_TOKEN_TTL_SECONDS = 60 * 60 * 24 * 60; // "log everyone out" still works via the session version

function isLiveSite() {
  try {
    return stageFromHost(new URL(process.env.NEXTAUTH_URL || '').host) === 'prod';
  } catch {
    return false;
  }
}

const secret = () => process.env.APP_TOKEN_SECRET || (isLiveSite() ? null : process.env.CHAT_TOKEN_SECRET);

export const appTokenConfigured = () => Boolean(secret());

// claims: { sub, sv, uv }
export function signAppToken(claims) {
  return signChatToken({ ...claims, kind: 'app' }, secret(), APP_TOKEN_TTL_SECONDS);
}

export function verifyAppToken(token) {
  if (!token || !secret()) return null;
  const claims = verifyChatToken(token, secret());
  return claims && claims.kind === 'app' ? claims : null;
}
