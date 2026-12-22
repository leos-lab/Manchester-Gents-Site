import Link from 'next/link';
import prisma from '@/lib/prisma';
import NightThumb from '@/components/admin/NightThumb';
import PublishButton from '@/components/admin/PublishButton';
import { coversForEvents } from '@/lib/covers';
import { clockTime, venueShortName } from '@/lib/tonight';
import { NIGHT_SELECT, signupCounts } from '@/lib/adminData';
import { londonDateLabel, countWords } from '@/lib/adminTime';
import Button from '@/components/ui/Button';
import TextLink from '@/components/ui/TextLink';
import Meter from '@/components/ui/Meter';
import Chips from '@/components/ui/Chips';
import PageHeader from '@/components/ui/PageHeader';
import SearchField from '@/components/ui/SearchField';
import SectionHeading from '@/components/ui/SectionHeading';
import EmptyState from '@/components/ui/EmptyState';
import a from '@/components/admin/admin.module.css';
import styles from './page.module.css';
import { requireAdminPage } from '@/lib/adminPage';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Nights | Manchester Gents admin' };

const SHOWS = [
  ['upcoming', 'Coming up'],
  ['drafts', 'Drafts'],
  ['past', 'Past nights'],
  ['all', 'All']
];

function joinWords(parts) {
  if (parts.length <= 1) return parts[0] || '';
  return `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}`;
}

function Row({ event, cover, now }) {
  const counts = signupCounts(event.attendees);
  const past = new Date(event.startTime) < now;
  const short = venueShortName(event.location);
  const when = `${londonDateLabel(event.startTime, now)}${past ? '' : `, ${clockTime(event.startTime)}`}${short ? `, at ${short}` : ''}`;
  let state;
  if (!event.published) state = 'A draft. Only admins can see it.';
  else if (past) {
    state = `${counts.arrived || counts.going} came.`;
  } else {
    const deadline = event.signupDeadline ? ` Sign-ups close ${londonDateLabel(event.signupDeadline, now)}.` : '';
    const going = counts.going ? (event.capacity ? `${counts.going} of ${event.capacity} going` : `${counts.going} going`) : 'No one’s going yet';
    state = `${going}${counts.waiting ? `, ${counts.waiting} waiting` : ''}.${event.coverImageUrl ? '' : ' No cover yet.'}${deadline}`;
  }
  return (
    <div className={`${styles.nr} ${past ? styles.past : ''}`}>
      <NightThumb cover={cover} seed={event.id} width={120} />
      <div className={styles.ni}>
        <Link href={`/events/${event.slug}/admin`} className={a.nn}>
          {event.title}
        </Link>
        <span>{when}</span>
      </div>
      <div className={styles.nf}>
        {event.published && !past && event.capacity ? <Meter value={counts.going} max={event.capacity} size="small" className={styles.meter} /> : null}
        <span>{state}</span>
      </div>
      {/* Each action keeps one style on every row: the guest list (or
          publishing a draft) in gold, the rest quiet. */}
      <div className={`${styles.na} ${a.links}`}>
        {!event.published ? (
          <PublishButton eventId={event.id} title={event.title} />
        ) : (
          <TextLink href={`/events/${event.slug}/admin`} tone="gold">
            Guest list
          </TextLink>
        )}
        {past ? (
          <TextLink href={`/admin/photos?night=${event.id}`}>Photos</TextLink>
        ) : (
          <TextLink href={`/events/${event.slug}/admin?tab=details`}>Edit</TextLink>
        )}
      </div>
    </div>
  );
}

export default async function AdminNightsPage(props) {
  await requireAdminPage();
  const searchParams = await props.searchParams;
  const show = SHOWS.some(([key]) => key === searchParams?.show) ? searchParams.show : 'upcoming';
  const q = typeof searchParams?.q === 'string' ? searchParams.q.trim() : '';
  const now = new Date();

  const all = await prisma.event.findMany({ orderBy: { startTime: 'asc' }, select: NIGHT_SELECT });
  const match = (e) => !q || `${e.title} ${e.location || ''}`.toLowerCase().includes(q.toLowerCase());
  const list = all.filter(match);
  const future = list.filter((e) => new Date(e.startTime) >= now);
  const past = list.filter((e) => new Date(e.startTime) < now).reverse();

  let groups;
  if (show === 'drafts') groups = [['Drafts', list.filter((e) => !e.published)]];
  else if (show === 'past') groups = [['Past nights', past]];
  else if (show === 'all') groups = [['Coming up', future], ['Past nights', past]];
  else groups = [['Coming up', future]];

  // While searching, leave out a section with no matches when another has some.
  if (q && groups.some(([, events]) => events.length)) groups = groups.filter(([, events]) => events.length);

  const shown = groups.flatMap(([, events]) => events);
  const covers = await coversForEvents(shown);

  const upcomingPublished = all.filter((e) => e.published && new Date(e.startTime) >= now);
  const drafts = all.filter((e) => !e.published && new Date(e.startTime) >= now);
  const noCover = upcomingPublished.filter((e) => !e.coverImageUrl).map((e) => e.title);
  const lead = [
    upcomingPublished.length
      ? `${countWords(upcomingPublished.length, { capital: true })} ${upcomingPublished.length === 1 ? 'night' : 'nights'} coming up`
      : 'No nights coming up',
    drafts.length ? ` and ${countWords(drafts.length)} ${drafts.length === 1 ? 'draft' : 'drafts'}.` : '.',
    noCover.length ? ` ${joinWords(noCover)} still ${noCover.length === 1 ? 'needs a cover' : 'need covers'}.` : ''
  ].join('');

  const href = (key) => {
    const p = new URLSearchParams();
    if (key !== 'upcoming') p.set('show', key);
    if (q) p.set('q', q);
    const s = p.toString();
    return `/admin/events${s ? `?${s}` : ''}`;
  };

  return (
    <div className={styles.page}>
      <PageHeader title="Nights" lead={lead} actions={<Button href="/admin/create-event">Plan a night</Button>} />
      <div className={a.toolbar}>
        <SearchField
          action="/admin/events"
          label="Find a night or a venue"
          placeholder="Find a night or a venue"
          defaultValue={q}
          hidden={{ show: show !== 'upcoming' ? show : '' }}
        />
        <Chips items={SHOWS.map(([key, label]) => ({ key, label, href: href(key) }))} current={show} label="Show" />
      </div>
      {groups.map(([title, events]) => (
        <section key={title} className={styles.group}>
          <SectionHeading size="small" count={events.length}>
            {title}
          </SectionHeading>
          {events.length === 0 ? (
            <EmptyState>{q ? `No nights match “${q}”.` : title === 'Drafts' ? 'No drafts.' : 'None yet.'}</EmptyState>
          ) : (
            events.map((e) => <Row key={e.id} event={e} cover={covers.get(e.id)} now={now} />)
          )}
        </section>
      ))}
    </div>
  );
}
