import { getSession } from '@/lib/session';
import { needsEmailCheck, verifyEmailHref } from '@/lib/emailCheck';
import { redirect } from 'next/navigation';
import NavBar from '@/components/NavBar';
import Footer from '@/components/Footer';
import PageHeader from '@/components/ui/PageHeader';
import Note from '@/components/ui/Note';
import TextLink from '@/components/ui/TextLink';
import prisma from '@/lib/prisma';
import { getDisplayName } from '@/lib/displayName';
import { agreedToGuidelines } from '@/lib/guidelinesVersion';
import { toPublicMember } from '@/lib/publicProfile';
import { isSupportOpen } from '@/lib/support/config';
import { getSupport } from '@/lib/support/members';
import ProfileHeader from '@/components/profile/ProfileHeader';
import ProfileDetails from '@/components/profile/ProfileDetails';
import PhotographyNoticeStatus from '@/components/profile/PhotographyNoticeStatus';
import CommunityTerms from '@/components/profile/CommunityTerms';
import AccountSettings from '@/components/profile/AccountSettings';
import SupportSection from '@/components/profile/SupportSection';
import styles from './page.module.css';
import PageShell from '@/components/ui/PageShell';

export const dynamic = 'force-dynamic';

export const metadata = {
  title: 'Your profile | Manchester Gents'
};

const iso = (date) => (date ? date.toISOString() : null);

// Profile and settings: one calm column. Each section says who sees it.
export default async function ProfilePage(props) {
  const searchParams = await props.searchParams;
  const session = await getSession();
  if (!session?.user?.id) {
    redirect(`/login?redirect=${encodeURIComponent('/profile')}`);
  }
  if (needsEmailCheck(session.user)) redirect(verifyEmailHref('/profile'));

  const user = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: {
      id: true,
      email: true,
      name: true,
      instagramHandle: true,
      firstName: true,
      lastName: true,
      preferredName: true,
      shareFirstName: true,
      phoneNumber: true,
      preferredContactMethod: true,
      profilePhotoUrl: true,
      profilePhotoOriginalUrl: true,
      avatarUrl: true,
      bio: true,
      termsConsentCulture: true,
      termsSafeSpace: true,
      termsNoHate: true,
      termsPrivacy: true,
      termsGuidelines: true,
      termsAgreed: true,
      termsSignedAt: true,
      guidelinesVersion: true,
      guidelinesAgreedAt: true,
      photoNoticeAgreedAt: true,
      emailNews: true,
      readReceipts: true
    }
  });

  if (!user) {
    redirect('/register');
  }

  const { id, avatarUrl, bio, photoNoticeAgreedAt, emailNews, readReceipts, ...details } = user;
  const detailsForClient = {
    ...details,
    // To the community guidelines as they are now.
    termsAgreed: agreedToGuidelines(user),
    termsSignedAt: iso(user.termsSignedAt),
    guidelinesAgreedAt: iso(user.guidelinesAgreedAt)
  };
  const handle = user.instagramHandle && !user.instagramHandle.startsWith('noinsta_') ? user.instagramHandle : null;
  const supportOpen = isSupportOpen();
  const support = supportOpen ? await getSupport(id) : null;
  // What the badge preview shows is what other members see.
  const member = toPublicMember(user);

  return (
    <PageShell>
      <NavBar />
      <main className={styles.main}>
        {searchParams?.review ? (
          <Note tone="gold" role="status" title="Your password has been reset." className={styles.review}>
            <p>Please check your details below are up to date, especially your email address, so password reset emails reach you in future.</p>
          </Note>
        ) : null}
        <PageHeader
          title="How members see you."
          lead={
            <>
              Your photo and bio are public to members. Everything else on this page is only for you and the organisers.{' '}
              <TextLink tone="inline" href={`/members/${id}`}>
                See your profile as others do
              </TextLink>
            </>
          }
          className={styles.header}
        />
        <ProfileHeader userId={id} name={getDisplayName(user)} handle={handle} initialAvatarUrl={avatarUrl} hasReferencePhoto={Boolean(user.profilePhotoUrl)} initialBio={bio} />
        <ProfileDetails user={detailsForClient} />
        <PhotographyNoticeStatus agreedAt={iso(photoNoticeAgreedAt)} />
        <CommunityTerms user={detailsForClient} />
        {supportOpen ? <SupportSection support={support} name={member.name} avatarUrl={member.avatarUrl} /> : null}
        <AccountSettings email={user.email} emailNews={emailNews !== false} readReceipts={readReceipts !== false} />
      </main>
      <Footer />
    </PageShell>
  );
}
