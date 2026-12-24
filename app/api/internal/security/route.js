import { isDatabaseDown, isMaintenanceSwitchOn } from '@/lib/health';
import { secretMatches } from '@/lib/linkPreview';
import { securityReport } from '@/lib/securityCounts';
import { requestHost, stageFromHost } from '@/lib/stage';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const reply = (body, status = 200) => Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });

// The portal's watcher reads this every few minutes: how many sign-ins and
// floods were turned away, and the admins' names. Private: only with
// "Authorization: Bearer <SECURITY_READ_SECRET>", a secret of its own.
//   GET  ->  { madeAt, stage, counting, windows, admins } (lib/securityCounts.js)
export async function GET(request) {
  const secret = process.env.SECURITY_READ_SECRET;
  // Never open without a secret.
  if (!secret) return reply({ error: 'The security counts aren’t set up.' }, 503);
  if (!secretMatches(request.headers.get('authorization'), secret)) return reply({ error: 'Not allowed.' }, 401);
  if (isMaintenanceSwitchOn()) return reply({ error: 'Down for maintenance.' }, 503);

  try {
    return reply(await securityReport({ stage: stageFromHost(requestHost(request.headers)), secret }));
  } catch (error) {
    // Only the kind of error: its message could hold what was being read.
    console.error('Security counts: the report failed', error?.code || error?.name);
    // No such table, or column: the code is here before its migration.
    if (['P2021', 'P2022'].includes(error?.code)) return reply({ error: 'The security table isn’t on this database yet.' }, 503);
    if (isDatabaseDown(error)) return reply({ error: 'Database unavailable.' }, 503);
    return reply({ error: 'Something went wrong.' }, 500);
  }
}
