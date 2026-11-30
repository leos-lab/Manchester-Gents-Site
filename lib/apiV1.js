import { getRequestUser } from './requestUser';
import { isDatabaseDown, isMaintenanceSwitchOn, MAINTENANCE_MESSAGE } from './health';

// The app shows its maintenance screen for this reply (see mobile/src/lib/api.js).
export function maintenanceResponse() {
  return Response.json(
    { error: MAINTENANCE_MESSAGE, maintenance: true },
    { status: 503, headers: { 'Cache-Control': 'no-store', 'Retry-After': '30' } }
  );
}

// Wraps /api/v1 handlers: resolves the caller (app bearer token or website
// session) and turns thrown ApiErrors into JSON. Kept stable and versioned so
// other clients (e.g. suited.social, via account linking) can use it later.
export class ApiError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}

export function v1(handler, { auth = 'member' } = {}) {
  return async (request, context) => {
    if (isMaintenanceSwitchOn()) return maintenanceResponse();
    try {
      const user = await getRequestUser(request);
      if (auth !== 'public' && !user) throw new ApiError('Not signed in.', 401);
      if (auth === 'admin' && user.role !== 'ADMIN') throw new ApiError('Admins only.', 403);
      // Next 15: route params arrive as a promise.
      const params = (await context?.params) || {};
      const result = await handler({ request, params, user });
      if (result instanceof Response) return result;
      return Response.json(result ?? { ok: true }, { headers: { 'Cache-Control': 'no-store' } });
    } catch (error) {
      if (isDatabaseDown(error)) {
        console.error('API v1: database unreachable', error?.code || error?.name);
        return maintenanceResponse();
      }
      const status = error.status || (error.name === 'ZodError' ? 400 : 500);
      if (status >= 500) console.error('API v1 error:', error);
      const message =
        error.name === 'ZodError' ? error.issues?.[0]?.message : status >= 500 ? 'Something went wrong.' : error.message;
      return Response.json({ error: message }, { status });
    }
  };
}
