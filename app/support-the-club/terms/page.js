import { notFound } from 'next/navigation';
import LongformPage, { LongformBlocks, LongformSection } from '@/components/longform/LongformPage';
import { recentNightCover } from '@/components/longform/recentCover';
import { isSupportOpen } from '@/lib/support/config';
import { fullTerms, termsAmount } from '@/lib/support/terms';

export const dynamic = 'force-dynamic';
// Only linked from where people chip in, like the page it belongs to.
export const metadata = { title: 'Supporting the club: the full terms | Manchester Gents', robots: { index: false } };

// The full terms of supporting the club, for anyone: whoever reads them hasn't
// agreed to anything yet. The email after joining has the same words.
//   ?amount=1000  the amount they've chosen, in pence
export default async function SupportTermsPage({ searchParams }) {
  if (!isSupportOpen()) notFound();
  const [{ amount }, cover] = await Promise.all([searchParams, recentNightCover()]);
  const sections = fullTerms(termsAmount(amount));
  return (
    <LongformPage
      title="Supporting the club: the full terms"
      cover={cover}
      lede="What you agree to when you chip in each month. We’ll email you a copy when you join."
      sections={sections}
      also={[
        { href: '/support-the-club', label: 'Support the club' },
        { href: '/privacy', label: 'Privacy' }
      ]}
    >
      {sections.map((section) => (
        <LongformSection key={section.id} id={section.id} title={section.title}>
          <LongformBlocks blocks={section.blocks} />
        </LongformSection>
      ))}
    </LongformPage>
  );
}
