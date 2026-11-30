import LongformPage, { LongformSection } from '@/components/longform/LongformPage';
import { recentNightCover } from '@/components/longform/recentCover';
import { privacyPolicy } from '@/lib/consentContent';

export const dynamic = 'force-dynamic';

export const metadata = {
  title: 'Privacy | Manchester Gents'
};

// The policy text lives in lib/consentContent.js (the app shows the same
// paragraphs); these headings give each one a place in "On this page". A
// paragraph without a heading here still shows, under the last one.
const HEADINGS = [
  { id: 'what-we-keep', title: 'What we keep, and why' },
  { id: 'who-sees-it', title: 'Where it’s kept and who sees it' },
  { id: 'sharing', title: 'Who we share it with' }
];

export default async function PrivacyPage() {
  const cover = await recentNightCover();
  const paragraphs = privacyPolicy.paragraphs;
  const sections = HEADINGS.slice(0, paragraphs.length);
  const extra = paragraphs.slice(sections.length);
  return (
    <LongformPage
      title="Privacy"
      cover={cover}
      lede="What we keep about you, who can see it, and how to have it removed."
      sections={sections}
      also={[
        { href: '/guidelines', label: 'Community guidelines' },
        { href: '/photo-notice', label: 'Photography notice' }
      ]}
    >
      {sections.map((section, i) => (
        <LongformSection key={section.id} id={section.id} title={section.title}>
          <p>{paragraphs[i]}</p>
          {i === sections.length - 1 ? extra.map((text) => <p key={text}>{text}</p>) : null}
        </LongformSection>
      ))}
    </LongformPage>
  );
}
