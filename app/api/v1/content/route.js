import prisma from '@/lib/prisma';
import { v1 } from '@/lib/apiV1';
import { termsChecklist, photographyNotice, privacyPolicyFor } from '@/lib/consentContent';
import { guidelinesSections } from '@/lib/guidelinesContent';
import { guidelinesShort } from '@/lib/guidelinesShort';
import { appCountingOn } from '@/lib/analytics/settings';
import { getPhotoNoticeConfig } from '@/lib/photoNoticeConfig';
import { getHomeContent } from '@/lib/homeContent';
import { cdnPhotoUrl } from '@/lib/photoUrls';
import { REAL_NIGHT } from '@/lib/testNights';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

// Public copy the app shows natively: community guidelines (`guidelines` is the
// short list people tick as they join), privacy policy and photography notice,
// plus cover photos for the signed-out welcome screen (the same ones the
// website's home page shows).
// `hero` is the website's hero photo (chosen in admin mode, with its focus
// point and caption), else the latest event cover.
export const GET = v1(
  async () => {
    const [notice, events, home] = await Promise.all([
      getPhotoNoticeConfig(),
      prisma.event.findMany({
        where: { published: true, ...REAL_NIGHT, coverImageUrl: { not: null } },
        orderBy: { startTime: 'desc' },
        take: 3,
        select: { coverImageUrl: true }
      }),
      getHomeContent()
    ]);
    const photo = home.heroPhoto;
    // The 2048px size from srcSet when there is one: it fills a phone screen.
    const large = photo?.srcSet?.split(',').pop()?.trim().split(' ')[0];
    const hero = photo
      ? { src: large || photo.src, focus: photo.focus || null, caption: home.heroCaption || null }
      : events[0]
        ? { src: cdnPhotoUrl(events[0].coverImageUrl), focus: null, caption: null }
        : null;
    return {
      guidelines: termsChecklist,
      guidelinesShort,
      guidelinesSections,
      privacy: privacyPolicyFor({ apps: appCountingOn() }),
      photographyNotice: {
        ...photographyNotice,
        required: Boolean(notice.enabled),
        updatedAt: notice.updatedAt ? notice.updatedAt.toISOString() : null
      },
      hero,
      // Older app builds show these instead of `hero`.
      covers: events.map((e) => cdnPhotoUrl(e.coverImageUrl))
    };
  },
  { auth: 'public' }
);
