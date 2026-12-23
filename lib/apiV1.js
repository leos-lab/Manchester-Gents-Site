import { getRequestUser } from './requestUser';
import { isDatabaseDown, isMaintenanceSwitchOn, MAINTENANCE_MESSAGE } from './health';
import { friendlyError } from './friendlyError';
import { EMAIL_UNVERIFIED, EMAIL_UNVERIFIED_MESSAGE } from './emailCheck';

// The app shows its maintenance screen for this reply (see mobile/src/lib/api.js).
export function maintenanceResponse() {
  return Response.json({ error: MAINTENANCE_MESSAGE, maintenance: true }, { status: 503, headers: { 'Cache-Control': 'no-store', 'Retry-After': '30' } });
}

// Wraps /api/v1 handlers: resolves the caller (app bearer token or website
// session) and turns thrown ApiErrors into JSON. Kept stable and versioned so
// other clients (e.g. suited.social, via account linking) can use it later.
export class ApiError extends Error {
  // `code` (optional) goes in the reply, for clients to tell errors apart.
  constructor(message, status = 400, code = undefined) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export const emailUnverifiedError = () => new ApiError(EMAIL_UNVERIFIED_MESSAGE, 403, EMAIL_UNVERIFIED);

// Replies are per member. iOS's shared URL cache (NSURLCache) isn't keyed by
// the Authorization header, so a reply kept for a while could be shown to the
// next member who signs in on the same phone. So nothing is kept: replies are
// `no-store`, or with `cacheSeconds` (kept for older callers) `private,
// no-cache` (the client must ask again every time), and every reply says it
// varies by sign-in.
//
// `emailCheck: true`: only members who've confirmed their email (the check at
// sign-up). Others get 403 { code: 'email_unverified' }.
export function v1(handler, { auth = 'member', cacheSeconds = 0, emailCheck = false } = {}) {
  const headers = { 'Cache-Control': cacheSeconds > 0 ? 'private, no-cache' : 'no-store', Vary: 'Authorization, Cookie' };
  return async (request, context) => {
    if (isMaintenanceSwitchOn()) return maintenanceResponse();
    try {
      const user = await getRequestUser(request);
      if (auth !== 'public' && !user) throw new ApiError('Not signed in.', 401);
      if (auth === 'admin' && user.role !== 'ADMIN') throw new ApiError('Admins only.', 403);
      if (emailCheck && !user.emailVerified) throw emailUnverifiedError();
      // Next 15: route params arrive as a promise.
      const params = (await context?.params) || {};
      const result = await handler({ request, params, user });
      if (result instanceof Response) return result;
      return Response.json(result ?? { ok: true }, { headers });
    } catch (error) {
      if (isDatabaseDown(error)) {
        console.error('API v1: database unreachable', error?.code || error?.name);
        return maintenanceResponse();
      }
      const status = error.status || (error.name === 'ZodError' ? 400 : 500);
      if (status >= 500) console.error('API v1 error:', error);
      // An ApiError is always our own words; anything else that broke isn't for people.
      const message = error.name === 'ZodError' ? friendlyError(error.issues?.[0]?.message) : status >= 500 && !(error instanceof ApiError) ? 'Something went wrong.' : error.message;
      const code = error instanceof ApiError ? error.code : undefined; // never a database error's own code
      return Response.json({ error: message, code }, { status, headers: { 'Cache-Control': 'no-store', Vary: 'Authorization, Cookie' } });
    }
  };
}
