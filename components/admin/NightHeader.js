import { Cover, NightSentence } from '@/components/night';
import Tabs from '@/components/ui/Tabs';
import TextLink from '@/components/ui/TextLink';
import { clockTime, venueShortName } from '@/lib/tonight';
import { isDoorOpen } from '@/lib/doorWindow';
import { londonDateLabel, countWords } from '@/lib/adminTime';
import styles from './NightHeader.module.css';

// The top of a night's admin pages: its cover with its name and where the
// guest list stands, then the tabs (Guest list, Details, Sharing, Photos).
export default function NightHeader({ event, cover, counts, tab, actions = null }) {
  const short = venueShortName(event.location);
  const when = `${londonDateLabel(event.startTime)}, ${clockTime(event.startTime)}${short ? `, at ${short}` : ''}`;
  const past = new Date(event.startTime) < new Date();
  const parts = [];
  if (past) parts.push(`${counts.arrived || counts.going} came`);
  else if (!counts.going) parts.push('No one has said they’re coming yet');
  else parts.push(event.capacity ? `${counts.going} of ${event.capacity} places taken` : `${counts.going} going`);
  if (counts.waiting && !past) parts.push(`${countWords(counts.waiting)} waiting`);
  if (counts.gaveBack) parts.push(`${countWords(counts.gaveBack)} gave ${counts.gaveBack === 1 ? 'his place' : 'their places'} back`);
  const line = `${when}. ${parts.join(', ').replace(/^./, (c) => c.toUpperCase())}.${event.published ? '' : ' A draft, so only admins can see it.'}`;
  const base = `/events/${event.slug}/admin`;
  return (
    <>
      <div className={styles.back}>
        <TextLink href="/admin/events">All nights</TextLink>
      </div>
      <Cover cover={cover} seed={event.id} size="band" className={styles.cover} credit={false} priority stackAside aside={actions ? <div className={styles.actions}>{actions}</div> : null}>
        <NightSentence size="page" sub={line} subClassName={styles.sub}>
          {event.title}
        </NightSentence>
      </Cover>
      <Tabs
        label={`${event.title} admin`}
        current={tab}
        items={[
          { key: 'guests', label: 'Guest list', href: base },
          { key: 'details', label: 'Details', href: `${base}?tab=details` },
          { key: 'sharing', label: 'Sharing', href: `${base}?tab=sharing` },
          { key: 'photos', label: 'Photos', href: `${base}?tab=photos` },
          // Only from a week before the night until a week after it.
          ...(isDoorOpen(event) ? [{ key: 'door', label: 'On the door', href: `${base}/door` }] : [])
        ]}
      />
    </>
  );
}
