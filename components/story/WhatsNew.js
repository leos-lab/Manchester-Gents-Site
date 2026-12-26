import prisma from '@/lib/prisma';
import { getHomeContent } from '@/lib/homeContent';
import { photoSrc } from '@/lib/memberPhotoRef';
import { isTestSite } from '@/lib/siteStage';
import { supportInvite } from '@/lib/support/members';
import { isNewMember, whatsNewStory } from '@/lib/whatsNew';
import Story from './Story';
import { NOBODY } from './slides';

// Once each, over the first page they open after signing in and confirming
// their email: what's changed, for members from the old site, once they've said
// they're 18 or over, and a welcome for someone who's just joined. And until
// they've agreed to the community guidelines as they are now (`guidelines`), that
// question, over every page they open. app/layout.js asks for it while there's a
// `session.whatsNew` (`step`: storyDue in lib/sessionVersion.js), and streams it
// in behind the page. If the story can't be loaded, it's tried again next time;
// the questions are asked whatever happens.
export default async function WhatsNew({ userId, step, guidelines = false }) {
  if (step !== 'story') return <Story key={userId} step={step} guidelines={guidelines} mine={NOBODY} />;
  try {
    const [mine, member, invite, links, testing] = await Promise.all([
      whatsNewStory(userId),
      prisma.user.findUnique({ where: { id: userId }, select: { avatarUrl: true, profilePhotoUrl: true, avatarPromptDoneAt: true, ageConfirmedAt: true, createdAt: true, emailNews: true } }),
      supportInvite(userId),
      getHomeContent(),
      isTestSite()
    ]);
    const stores = !testing && (links.iosAppUrl || links.androidAppUrl) ? { ios: links.iosAppUrl || null, android: links.androidAppUrl || null } : null;
    const newMember = isNewMember(member);
    return (
      <Story
        key={userId}
        mine={mine}
        newMember={newMember}
        age={!member.ageConfirmedAt}
        guidelines={guidelines}
        news={!member.emailNews}
        // Someone who's just joined answered this while signing up.
        needsPhoto={!member.avatarUrl && !(newMember && member.avatarPromptDoneAt)}
        referencePhoto={photoSrc(member.profilePhotoUrl, 'medium')}
        // Nor is anyone asked to chip in the day they join.
        support={Boolean(invite) && !newMember}
        stores={stores}
      />
    );
  } catch (error) {
    console.error('What’s new: the story couldn’t be loaded', error?.code || error?.message || error);
    return guidelines ? <Story key={userId} step="guidelines" guidelines mine={NOBODY} /> : null;
  }
}
