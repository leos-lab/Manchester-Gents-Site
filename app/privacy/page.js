import Link from 'next/link';
import LongformPage, { LongformBlocks, LongformSection } from '@/components/longform/LongformPage';
import VisitSwitch from '@/components/VisitSwitch';
import { recentNightCover } from '@/components/longform/recentCover';
import { privacyPolicyFor, PRIVACY_EMAIL } from '@/lib/consentContent';
import { appCountingOn } from '@/lib/analytics/settings';

export const dynamic = 'force-dynamic';

export const metadata = {
  title: 'Privacy | Manchester Gents'
};

// The policy text, headings included, lives in lib/consentContent.js (the app
// shows the same words as plain paragraphs).
export default async function PrivacyPage() {
  const cover = await recentNightCover();
  const { sections, updated } = privacyPolicyFor({ apps: appCountingOn() });
  return (
    <LongformPage
      title="Privacy"
      cover={cover}
      lede="What we keep about you, who can see it, and how to have it removed."
      updated={`Last updated ${updated}`}
      sections={sections.map(({ id, title }) => ({ id, title }))}
      also={[
        { href: '/delete-account', label: 'Delete your account' },
        { href: '/guidelines', label: 'Community guidelines' },
        { href: '/photo-notice', label: 'Photography notice' }
      ]}
    >
      {sections.map((section) => (
        <LongformSection key={section.id} id={section.id} title={section.title}>
          <LongformBlocks blocks={section.body} />
          {section.id === 'cookies' ? <VisitSwitch /> : null}
          {section.id === 'your-rights' ? (
            <p>
              <Link href="/delete-account">How to delete your account</Link>, or email{' '}
              <a href={`mailto:${PRIVACY_EMAIL}`}>{PRIVACY_EMAIL}</a>.
            </p>
          ) : null}
        </LongformSection>
      ))}
    </LongformPage>
  );
}
