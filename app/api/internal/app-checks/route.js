import { secretMatches } from '@/lib/linkPreview';
import { isMaintenanceSwitchOn } from '@/lib/health';
import { saveAppChecks, tidyAppChecks } from '@/lib/analytics/appChecks';
import { readJson } from '@/lib/analytics/readJson';
import { appCountingOn } from '@/lib/analytics/settings';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// 500 checks, each with a few failed updates, come to about half of this.
const MAX_BYTES = 512 * 1024;

const reply = (body, status = 200) => Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });

// The update server says here which update the apps' checks showed them on.
// Private: only with "Authorization: Bearer <ANALYTICS_WRITE_SECRET>".
//   POST { checks: [...], updates: [...] }  ->  { ok: true }
// It drops a batch that gets anything else, and the phones check again anyway.
export async function POST(request) {
  const secret = process.env.ANALYTICS_WRITE_SECRET;
  if (!secret) return reply({ error: 'App counting isn’t set up.' }, 503);
  if (!secretMatches(request.headers.get('authorization'), secret)) return reply({ error: 'Not allowed.' }, 401);
  // Nothing is written during maintenance (such as a migration).
  if (isMaintenanceSwitchOn()) return reply({ error: 'Down for maintenance.' }, 503);
  if (!appCountingOn()) return reply({ ok: true });

  try {
    const sent = tidyAppChecks(await readJson(request, MAX_BYTES));
    if (!sent) return reply({ error: 'That isn’t a list of app checks.' }, 400);
    await saveAppChecks(sent);
    return reply({ ok: true });
  } catch (error) {
    console.error('Analytics: saving app checks failed', error?.code || error?.name);
    return reply({ error: 'Something went wrong.' }, 500);
  }
}
