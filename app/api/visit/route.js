// Where the website's pages say they were looked at. It tells a caller nothing:
// the answer is 204 whatever happened.
import { saveVisit } from '@/lib/analytics/visits';
import { isRateLimited } from '@/lib/rateLimit';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const MAX_BYTES = 2048;

// The JSON sent, or null if there's none or it's too long. Counted as it
// arrives, since Content-Length can be missing or untrue.
async function readBody(request) {
  const reader = request.body?.getReader();
  if (!reader) return null;
  const chunks = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > MAX_BYTES) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    return null;
  }
}

export async function POST(request) {
  try {
    if (!(await isRateLimited(request, 'RL_VISIT'))) await saveVisit(request, await readBody(request));
  } catch (error) {
    console.error('Analytics: a visit failed', error?.code || error?.name);
  }
  return new Response(null, { status: 204 });
}
