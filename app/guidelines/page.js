import LongformPage, { LongformActions, LongformBlocks, LongformSection } from '@/components/longform/LongformPage';
import { recentNightCover } from '@/components/longform/recentCover';
import Button from '@/components/ui/Button';
import { guidelinesSections } from '@/lib/guidelinesContent';
import { safeNext } from '@/lib/safeNext';
import { guidelinesReader } from './member';

export const dynamic = 'force-dynamic';

export const metadata = {
  title: 'Community guidelines | Manchester Gents'
};

// The full community guidelines, for everyone. A member who hasn't agreed to
// them as they are now does that at the end of the short version
// (app/guidelines/short), which is a link away at the end of these.
export default async function GuidelinesPage(props) {
  const [cover, { asks, said }, searchParams] = await Promise.all([recentNightCover(), guidelinesReader(), props?.searchParams]);

  return (
    <LongformPage
      title="Community guidelines"
      cover={cover}
      lede="How we look after each other, at the nights and in the chats. Every member agrees to these when they join."
      updated={said}
      sections={guidelinesSections}
      also={[
        { href: '/guidelines/short', label: 'The short version' },
        { href: '/privacy', label: 'Privacy' },
        { href: '/photo-notice', label: 'Photography notice' }
      ]}
    >
      {guidelinesSections.map((section) => (
        <LongformSection key={section.id} id={section.id} title={section.title}>
          <LongformBlocks blocks={section.body} />
        </LongformSection>
      ))}
      {asks ? (
        <LongformActions>
          <p>You agree to these at the end of the short version.</p>
          <Button href={`/guidelines/short?next=${encodeURIComponent(safeNext(searchParams?.next, '/guidelines/short'))}`}>Back to the short version</Button>
        </LongformActions>
      ) : null}
    </LongformPage>
  );
}
