import LongformPage, { LongformActions } from '@/components/longform/LongformPage';
import { recentNightCover } from '@/components/longform/recentCover';
import GuidelinesShort from '@/components/GuidelinesShort';
import TextLink from '@/components/ui/TextLink';
import { guidelinesShort } from '@/lib/guidelinesShort';
import { safeNext } from '@/lib/safeNext';
import AgreeButton from '../AgreeButton';
import { guidelinesReader } from '../member';

export const dynamic = 'force-dynamic';

export const metadata = {
  title: 'Community guidelines, the short version | Manchester Gents'
};

const HERE = '/guidelines/short';

// The community guidelines' short version, for everyone. A member who hasn't
// agreed to them as they are now does it here, at the end, and nowhere else on
// the website: the question that's over every page until then (components/story),
// their profile and booking a night all lead here with ?next=, and they go
// straight back. The full ones are a link away, and lead back here.
export default async function ShortGuidelinesPage(props) {
  const [cover, { asks, said }, searchParams] = await Promise.all([recentNightCover(), guidelinesReader(), props?.searchParams]);
  const next = safeNext(searchParams?.next, HERE);
  const full = (
    <p>
      <TextLink tone="gold" href={asks ? `/guidelines?next=${encodeURIComponent(next)}` : '/guidelines'}>
        Read the full guidelines
      </TextLink>
    </p>
  );

  return (
    <LongformPage
      title="Community guidelines"
      cover={cover}
      lede={guidelinesShort.intro}
      updated={said}
      also={[
        { href: '/privacy', label: 'Privacy' },
        { href: '/photo-notice', label: 'Photography notice' }
      ]}
    >
      <GuidelinesShort />
      <LongformActions>
        {asks ? <p>{guidelinesShort.note}</p> : null}
        {full}
        {asks ? <AgreeButton next={next} /> : null}
      </LongformActions>
    </LongformPage>
  );
}
