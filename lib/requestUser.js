import { getServerSession } from 'next-auth';
import { authOptions } from './auth';
import { tokenSignInId, verifyAppToken } from './appToken';
import { appTokenAllowed, getMemberSessionState } from './sessionVersion';
import { appAbout } from './analytics/appAbout';
import { appCountingOn } from './analytics/settings';
import { noteUse } from './analytics/signIns';

// The website signs in with a NextAuth cookie; the iOS/Android app sends
// "Authorization: Bearer <app token>". Routes that both use call this.
export async function getRequestUser(request) {
  const header = request?.headers?.get?.('authorization') || '';
  if (header.startsWith('Bearer ')) {
    const claims = verifyAppToken(header.slice(7));
    if (!claims) return null;
    // One query for the global version, the member's own version and role.
    const state = await getMemberSessionState(claims.sub);
    // Tokens from before per-member versions carry no uv (treated as 0).
    if (!state || claims.sv !== state.globalVersion || (claims.uv ?? 0) !== state.userVersion) return null;
    if (!appTokenAllowed(state)) return null;
    // Only ever from the token we signed.
    const signInId = appCountingOn() ? tokenSignInId(claims) : null;
    noteUse({ id: signInId, userId: claims.sub, app: appAbout(request.headers) });
    return {
      id: claims.sub,
      role: state.role,
      emailVerified: state.emailVerified,
      sessionVersion: state.userVersion,
      globalSessionVersion: state.globalVersion,
      tokenIssuedAt: typeof claims.iat === 'number' ? claims.iat : null,
      signInId,
      signInNoted: Boolean(claims.sid), // else GET /api/v1/me sees to it
      via: 'app'
    };
  }
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return null;
  return {
    id: session.user.id,
    role: session.user.role,
    emailVerified: session.user.emailVerified === true,
    sessionVersion: session.user.sessionVersion ?? 0,
    signInId: session.signInId || null,
    via: 'web'
  };
}
