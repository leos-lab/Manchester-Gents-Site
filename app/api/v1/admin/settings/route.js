import { v1 } from '@/lib/apiV1';
import { getComingSoonConfig } from '@/lib/comingSoonConfig';
import { getPhotoNoticeConfig } from '@/lib/photoNoticeConfig';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

// Security screen state. Change with POST /api/admin/coming-soon,
// POST /api/admin/photo-notice and POST /api/admin/sessions/invalidate.
export const GET = v1(
  async () => {
    const [comingSoon, photoNotice] = await Promise.all([getComingSoonConfig(), getPhotoNoticeConfig()]);
    const disableAt = comingSoon.disableAt ? new Date(comingSoon.disableAt) : null;
    return {
      comingSoon: {
        enabled: Boolean(comingSoon.enabled),
        disableAt: disableAt ? disableAt.toISOString() : null,
        // Showing right now: on, and its switch-off time (if any) not yet
        // reached. The same rule as POST /api/admin/coming-soon and the middleware.
        active: Boolean(comingSoon.enabled) && !(disableAt && Date.now() >= disableAt.getTime())
      },
      photoNotice: {
        enabled: Boolean(photoNotice.enabled),
        updatedAt: photoNotice.updatedAt ? photoNotice.updatedAt.toISOString() : null
      }
    };
  },
  { auth: 'admin' }
);
