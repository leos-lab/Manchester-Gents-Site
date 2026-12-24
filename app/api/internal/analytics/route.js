import { analyticsReport, TOO_MANY_VISITS } from '@/lib/analytics/report';
import { isDatabaseDown, isMaintenanceSwitchOn } from '@/lib/health';
import { secretMatches } from '@/lib/linkPreview';
import { requestHost, stageFromHost } from '@/lib/stage';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const PERIODS = ['7', '30', '90', '365'];

const reply = (body, status = 200) => Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });

// The portal's server reads the club's numbers here. They include members'
// names, so it's private: only with "Authorization: Bearer
// <ANALYTICS_READ_SECRET>", which isn't the update server's secret.
//   GET ?days=7|30|90|365  ->  the report (lib/analytics/report.js)
export async function GET(request) {
  const secret = process.env.ANALYTICS_READ_SECRET;
  // Never open without a secret.
  if (!secret) return reply({ error: 'The numbers aren’t set up.' }, 503);
  if (!secretMatches(request.headers.get('authorization'), secret)) return reply({ error: 'Not allowed.' }, 401);
  if (isMaintenanceSwitchOn()) return reply({ error: 'Down for maintenance.' }, 503);

  const days = new URL(request.url).searchParams.get('days');
  if (!PERIODS.includes(days)) return reply({ error: 'Ask for 7, 30, 90 or 365 days.' }, 400);

  try {
    return reply(await analyticsReport({ days: Number(days), stage: stageFromHost(requestHost(request.headers)) }));
  } catch (error) {
    // Only the kind of error: its message could hold what was being read.
    console.error('Analytics: the report failed', error?.code || error?.name);
    if (error?.code === TOO_MANY_VISITS) return reply({ error: 'Too many visits to add up. Ask for fewer days.', code: TOO_MANY_VISITS }, 503);
    // No such table, or column: the code is here before its migration.
    if (['P2021', 'P2022'].includes(error?.code)) return reply({ error: 'The analytics tables aren’t on this database yet.' }, 503);
    if (isDatabaseDown(error)) return reply({ error: 'Database unavailable.' }, 503);
    return reply({ error: 'Something went wrong.' }, 500);
  }
}
