import Link from 'next/link';
import LongformPage, { LongformBlocks, LongformSection } from '@/components/longform/LongformPage';
import { recentNightCover } from '@/components/longform/recentCover';
import { PRIVACY_EMAIL } from '@/lib/consentContent';
import { getSession } from '@/lib/session';
import { needsEmailCheck } from '@/lib/emailCheck';

export const dynamic = 'force-dynamic';

export const metadata = {
  title: 'Delete your account | Manchester Gents',
  description: 'How to delete your Manchester Gents account, and what is deleted and kept.'
};

const SECTIONS = [
  { id: 'how', title: 'How to delete it' },
  { id: 'deleted', title: 'What’s deleted' },
  { id: 'kept', title: 'What’s kept' }
];

// Public: the account-deletion page the app stores link to. Members delete
// their own account from their profile; anyone who can't sign in emails us.
export default async function DeleteAccountPage() {
  const [cover, session] = await Promise.all([recentNightCover(), getSession().catch(() => null)]);
  const signedIn = Boolean(session?.user?.id);
  // The profile is closed until they confirm their email; that page has it too.
  const unconfirmed = needsEmailCheck(session?.user);
  const profileHref = unconfirmed ? '/verify-email' : '/profile#account';
  const signInHref = `/login?redirect=${encodeURIComponent(profileHref)}`;
  return (
    <LongformPage
      title="Delete your account"
      cover={cover}
      lede="You can delete your Manchester Gents account at any time, in the app or on this website."
      sections={SECTIONS}
      also={[
        { href: '/privacy', label: 'Privacy' },
        { href: '/guidelines', label: 'Community guidelines' }
      ]}
    >
      <LongformSection id="how" title="How to delete it">
        <LongformBlocks
          blocks={[
            {
              list: [
                {
                  lead: 'In the app',
                  text: 'open MCR Gents on your phone (it’s Manchester Gents in the App Store and Google Play), go to Profile, scroll to the bottom, choose Delete your account, then enter your password.'
                },
                {
                  lead: 'On the website',
                  text: 'sign in, open your profile, and choose Delete your account.'
                }
              ]
            }
          ]}
        />
        <p>
          {signedIn ? (
            <Link href={profileHref}>{unconfirmed ? 'Delete your account' : 'Go to your profile'}</Link>
          ) : (
            <Link href={signInHref}>Sign in to delete your account</Link>
          )}
        </p>
        <p>
          Can’t sign in? Email <a href={`mailto:${PRIVACY_EMAIL}`}>{PRIVACY_EMAIL}</a> from the address you joined
          with, and we’ll delete your account within 30 days.
        </p>
      </LongformSection>
      <LongformSection id="deleted" title="What’s deleted">
        <p>
          Your profile, contact details, reference and profile photos, your places at nights, chat memberships and notification
          registrations, straight away.
        </p>
      </LongformSection>
      <LongformSection id="kept" title="What’s kept">
        <p>
          Messages you sent stay in their chats (group chats and direct messages), without your name. Photos you added to a night’s gallery stay in the
          club archive unless you ask us to remove them. Backups are overwritten within 60 days.
        </p>
        <p>
          Monthly payments made on the website end when you delete your account. Records of payments you’ve made stay at Stripe, which takes them, for
          six years for tax. Those include your email address, so Stripe keeps that too.
        </p>
      </LongformSection>
    </LongformPage>
  );
}
