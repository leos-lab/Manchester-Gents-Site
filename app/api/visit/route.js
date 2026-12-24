// Where the website's pages say they were looked at. It tells a caller nothing:
// the answer is 204 whatever happened.
import { readJson } from '@/lib/analytics/readJson';
import { saveVisit } from '@/lib/analytics/visits';
import { isMaintenanceSwitchOn } from '@/lib/health';
import { isRateLimited } from '@/lib/rateLimit';
import { requestHost } from '@/lib/stage';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const MAX_BYTES = 2048;

// One sender's limit first, so a single busy one can't use up everybody's.
const isTooMany = async (request) =>
  (await isRateLimited(request, 'RL_VISIT', '', { perNetwork: true })) || (await isRateLimited(request, 'RL_VISIT_ALL', '', { perIp: false }));

// Another website can have its visitors' browsers post here. A browser says
// where from; a request with no Origin is let through. "null" isn't us.
function isFromElsewhere(request) {
  const origin = request.headers.get('origin');
  if (origin === null) return false;
  try {
    return new URL(origin).host !== requestHost(request.headers);
  } catch {
    return true;
  }
}

export async function POST(request) {
  try {
    // Nothing is written during maintenance (such as a migration). Before the
    // rate limit, so other sites can't use up a visitor's.
    const ignored = isMaintenanceSwitchOn() || isFromElsewhere(request);
    if (!ignored && !(await isTooMany(request))) await saveVisit(request, await readJson(request, MAX_BYTES));
  } catch (error) {
    console.error('Analytics: a visit failed', error?.code || error?.name);
  }
  return new Response(null, { status: 204 });
}
