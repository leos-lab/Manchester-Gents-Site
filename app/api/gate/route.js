import { NextResponse } from 'next/server';
import { getComingSoonConfig } from '@/lib/comingSoonConfig';
import { getPhotoNoticeConfig } from '@/lib/photoNoticeConfig';
import { getSessionVersion } from '@/lib/sessionVersion';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

// Everything the middleware needs to gate a request, in one call (it used to
// make three): coming soon, the photography notice and the session version.
// `unavailable` means the database couldn't be read. Nothing secret: the same
// settings the pages act on. The middleware keeps the reply for 10 s per colo.
export async function GET() {
  const [comingSoon, photoNotice, sessionVersion] = await Promise.all([
    getComingSoonConfig(),
    getPhotoNoticeConfig().catch(() => null),
    getSessionVersion().catch(() => null)
  ]);
  return NextResponse.json(
    {
      comingSoon: {
        enabled: Boolean(comingSoon.enabled),
        disableAt: comingSoon.disableAt ? comingSoon.disableAt.toISOString() : null
      },
      photoNotice: photoNotice
        ? { enabled: photoNotice.enabled, updatedAt: photoNotice.updatedAt ? photoNotice.updatedAt.toISOString() : null }
        : null,
      sessionVersion,
      unavailable: comingSoon.source === 'env-fallback' || !photoNotice || !sessionVersion
    },
    { headers: { 'Cache-Control': 'no-store' } }
  );
}
