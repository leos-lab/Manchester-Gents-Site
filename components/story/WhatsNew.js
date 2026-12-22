import prisma from '@/lib/prisma';
import { getHomeContent } from '@/lib/homeContent';
import { photoSrc } from '@/lib/memberPhotoRef';
import { isTestSite } from '@/lib/siteStage';
import { supportInvite } from '@/lib/support/members';
import { whatsNewStory } from '@/lib/whatsNew';
import Story from './Story';

// Once each, for members from the old site: what's changed, over the first page
// they open after signing in and confirming their email. app/layout.js asks for
// it while `session.whatsNew` is on, and streams it in behind the page. If it
// can't be loaded, the page is there without it, and it's tried again next time.
export default async function WhatsNew({ userId }) {
  try {
    const [mine, member, invite, links, testing] = await Promise.all([
      whatsNewStory(userId),
      prisma.user.findUnique({ where: { id: userId }, select: { avatarUrl: true, profilePhotoUrl: true } }),
      supportInvite(userId),
      getHomeContent(),
      isTestSite()
    ]);
    const stores = !testing && (links.iosAppUrl || links.androidAppUrl) ? { ios: links.iosAppUrl || null, android: links.androidAppUrl || null } : null;
    return (
      <Story
        key={userId}
        mine={mine}
        needsPhoto={!member.avatarUrl}
        referencePhoto={photoSrc(member.profilePhotoUrl, 'medium')}
        support={Boolean(invite)}
        stores={stores}
      />
    );
  } catch (error) {
    console.error('What’s new: the story couldn’t be loaded', error?.code || error?.message || error);
    return null;
  }
}
