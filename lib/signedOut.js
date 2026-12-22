import { getToken } from 'next-auth/jwt';
import { getMemberSessionState } from './sessionVersion';

// getRequestUser found nobody: is that because they're signed out? NextAuth
// gives no session when its database lookup fails, just as it does for a
// session that has ended. So with a sign-in cookie that's still good, the
// member is looked up again here, and they're signed out only if that says so,
// for the reasons in lib/auth.js (its `session` callback: keep them the same).
// It only says which refusal to send: it never signs anyone in.
export async function isSignedOut(request) {
  // The app: its lookup throws when it fails, so nobody means signed out.
  if ((request.headers.get('authorization') || '').startsWith('Bearer ')) return true;
  const cookie = await getToken({ req: request, secret: process.env.NEXTAUTH_SECRET });
  if (!cookie) return true;
  let state;
  try {
    state = await getMemberSessionState(cookie.id || cookie.sub);
  } catch {
    return false;
  }
  if (!state || state.userVersion !== (cookie.userSessionVersion ?? 0)) return true;
  // A cookie without the global version is given today's.
  if (cookie.sessionVersion && cookie.sessionVersion !== state.globalVersion) return true;
  // Still signed in: the database was only away for the first look.
  return false;
}
