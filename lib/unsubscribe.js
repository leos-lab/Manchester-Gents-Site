// One-click unsubscribe from emails about nights and club news (PECR).
// The link carries a signed token for that member, so it works without
// signing in; it only ever turns emailNews off.
import { signChatToken, verifyChatToken } from './chatToken';
import { getBaseUrl } from './appUrl';

const KIND = 'email-unsubscribe';
const TTL_SECONDS = 60 * 60 * 24 * 365 * 3; // old emails' links keep working

export function unsubscribeUrl(userId) {
  if (!userId || !process.env.NEXTAUTH_SECRET) return null;
  const token = signChatToken({ sub: userId, kind: KIND }, process.env.NEXTAUTH_SECRET, TTL_SECONDS);
  return `${getBaseUrl()}/api/email/unsubscribe?t=${encodeURIComponent(token)}`;
}

export function unsubscribeUserId(token) {
  if (!token || !process.env.NEXTAUTH_SECRET) return null;
  const claims = verifyChatToken(token, process.env.NEXTAUTH_SECRET);
  return claims?.kind === KIND && claims.sub ? claims.sub : null;
}
