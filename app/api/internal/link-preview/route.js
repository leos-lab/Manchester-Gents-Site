import { getPreview, normaliseUrl, previewForClient, secretMatches } from '@/lib/linkPreview';
import { isDatabaseDown, isMaintenanceSwitchOn } from '@/lib/health';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const headers = { 'Cache-Control': 'no-store' };
const reply = (body, status = 200) => Response.json(body, { status, headers });

// The chat server asks for a link's preview here, after saving a message with
// a link (it never fetches members' links itself). Private: only with
// "Authorization: Bearer <LINK_PREVIEW_SECRET>".
//   POST { url }  ->  { preview: { id, url, kind, title, description, siteName, hasImage, imageVersion } | null }
// `preview` is null when there's no card (no title, not HTML, a local
// address, a night or member that isn't there, or the fetch failed). The
// picture is at /api/v1/link-preview/<id>/image?v=<imageVersion> when
// hasImage is true.
export async function POST(request) {
  const secret = process.env.LINK_PREVIEW_SECRET;
  // Never open without a secret.
  if (!secret) return reply({ error: 'Link previews aren’t set up.' }, 503);
  if (!secretMatches(request.headers.get('authorization'), secret)) return reply({ error: 'Not allowed.' }, 401);
  if (isMaintenanceSwitchOn()) return reply({ error: 'Down for maintenance.' }, 503);

  let body = null;
  try {
    body = await request.json();
  } catch {
    body = null;
  }
  const url = normaliseUrl(body?.url);
  if (!url) return reply({ error: 'That isn’t a link we can preview.' }, 400);

  try {
    const row = await getPreview(url);
    return reply({ preview: previewForClient(row) });
  } catch (error) {
    if (isDatabaseDown(error)) return reply({ error: 'Database unavailable.' }, 503);
    console.error('Link preview failed:', error?.code || error?.name || error);
    return reply({ error: 'Something went wrong.' }, 500);
  }
}
