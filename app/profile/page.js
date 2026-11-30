import NavBar from '@/components/NavBar';
import Footer from '@/components/Footer';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import prisma from '@/lib/prisma';
import { redirect } from 'next/navigation';
import { getDisplayName } from '@/lib/displayName';
import { eventsAttendedWhere } from '@/lib/publicProfile';
import ProfileHeader from '@/components/profile/ProfileHeader';
import ProfileDetails from '@/components/profile/ProfileDetails';
import PhotoPreferences from '@/components/profile/PhotoPreferences';
import CommunityTerms from '@/components/profile/CommunityTerms';
import AccountSettings from '@/components/profile/AccountSettings';
import styles from './page.module.css';

export const dynamic = 'force-dynamic';

export const metadata = {
  title: 'Profile | Manchester Gents'
};

const iso = (date) => (date ? date.toISOString() : null);

export default async function ProfilePage(props) {
  const searchParams = await props.searchParams;
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) {
    redirect(`/login?redirect=${encodeURIComponent('/profile')}`);
  }

  const [user, eventsAttended] = await Promise.all([
    prisma.user.findUnique({
      where: { id: session.user.id },
      select: {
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
        createdAt: true,
        termsConsentCulture: true,
        termsSafeSpace: true,
        termsNoHate: true,
        termsPrivacy: true,
        termsGuidelines: true,
        termsAgreed: true,
        termsSignedAt: true,
        generalPhotoConsent: true,
        groupFaceConsent: true,
        otherFaceConsent: true,
        taggingConsent: true,
        consentUpdatedAt: true
      }
    }),
    prisma.eventSignup.count({ where: eventsAttendedWhere(session.user.id) })
  ]);

  if (!user) {
    redirect('/register');
  }

  const { avatarUrl, bio, createdAt, generalPhotoConsent, groupFaceConsent, otherFaceConsent, taggingConsent, ...details } = user;
  const detailsForClient = {
    ...details,
    termsSignedAt: iso(user.termsSignedAt),
    consentUpdatedAt: iso(user.consentUpdatedAt)
  };
  const handle = user.instagramHandle && !user.instagramHandle.startsWith('noinsta_') ? user.instagramHandle : null;
  const memberSince = createdAt.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' });

  return (
    <div className={styles.page}>
      <NavBar />
      <main className={styles.main}>
        {searchParams?.review ? (
          <div className={styles.reviewNotice} role="status">
            <strong>Your password has been reset.</strong> Please check your details below are up to date,
            especially your email address, so password reset emails reach you in future.
          </div>
        ) : null}
        <ProfileHeader
          name={getDisplayName(user)}
          handle={handle}
          memberSince={memberSince}
          eventsAttended={eventsAttended}
          initialAvatarUrl={avatarUrl}
          hasReferencePhoto={Boolean(user.profilePhotoUrl)}
          initialBio={bio}
        />
        <ProfileDetails user={detailsForClient} />
        <PhotoPreferences initial={{ generalPhotoConsent, groupFaceConsent, otherFaceConsent, taggingConsent }} />
        <CommunityTerms user={detailsForClient} />
        <AccountSettings />
      </main>
      <Footer />
    </div>
  );
}
