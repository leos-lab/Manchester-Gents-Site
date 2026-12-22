import { getSession } from '@/lib/session';
import { needsEmailCheck, verifyEmailHref } from '@/lib/emailCheck';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import NavBar from '@/components/NavBar';
import Footer from '@/components/Footer';
import { Cover } from '@/components/night';
import PageHeader from '@/components/ui/PageHeader';
import EmptyState from '@/components/ui/EmptyState';
import prisma from '@/lib/prisma';
import { coversForEvents } from '@/lib/covers';
import { clockTime, londonParts, nightDateLabel, numberWords, venueShortName } from '@/lib/tonight';
import styles from './page.module.css';
import Button from '@/components/ui/Button';
import SectionHeading from '@/components/ui/SectionHeading';
import PageShell from '@/components/ui/PageShell';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Notifications | Manchester Gents' };

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const capitalise = (text) => (text ? text.charAt(0).toUpperCase() + text.slice(1) : text);

// App screens a notification opens, and their website pages.
function webHref(path) {
  if (!path) return null;
  const [, kind, id] = path.split('/');
  if (kind === 'event') return null; // resolved to the event's slug below
  if (kind === 'chat') return `/chat?room=${encodeURIComponent(id)}`;
  if (kind === 'admin') {
    if (id === 'reports') return '/admin/chat-reports';
    return '/admin';
  }
  return null;
}

// "9.12am" today, "Fri, 9.12am" this week, "8 Jan" before that.
function when(date, now) {
  const p = londonParts(date);
  const today = londonParts(now);
  if (!p || !today) return '';
  const ago = today.dayNumber - p.dayNumber;
  if (ago === 0) return clockTime(date);
  if (ago > 0 && ago < 7) return `${p.weekday.slice(0, 3)}, ${clockTime(date)}`;
  return `${p.day} ${MONTHS[p.month - 1]}${p.year !== today.year ? ` ${p.year}` : ''}`;
}

// "Three new since Thursday." / "Two new today." / "Nothing new."
function headline(unread, now) {
  if (!unread.length) return 'Nothing new.';
  const count = capitalise(numberWords(unread.length));
  const oldest = londonParts(unread[unread.length - 1].createdAt);
  const today = londonParts(now);
  const ago = today.dayNumber - oldest.dayNumber;
  if (ago <= 0) return `${count} new today.`;
  if (ago === 1) return `${count} new since yesterday.`;
  if (ago < 7) return `${count} new since ${oldest.weekday}.`;
  return `${count} new since ${oldest.day} ${MONTHS[oldest.month - 1]}.`;
}

// The notification inbox, grouped by night (each with its cover), then
// everything else. Opening it marks everything read; a gold dot marks what
// was new on this visit.
export default async function NotificationsPage() {
  const session = await getSession();
  if (!session?.user?.id) redirect('/login?redirect=/notifications');
  if (needsEmailCheck(session.user)) redirect(verifyEmailHref('/notifications'));
  const now = new Date();
  const all = await prisma.notification.findMany({
    where: { userId: session.user.id },
    orderBy: { createdAt: 'desc' },
    take: 60
  });
  const unread = all.filter((n) => !n.readAt);

  // Which night each notification is about: /event/<id>, or an event's chat room.
  const roomIds = [...new Set(all.map((n) => n.path?.match(/^\/chat\/(.+)$/)?.[1]).filter(Boolean))];
  const rooms = roomIds.length
    ? await prisma.chatRoom.findMany({ where: { id: { in: roomIds }, eventId: { not: null } }, select: { id: true, eventId: true } })
    : [];
  const roomEvent = new Map(rooms.map((r) => [r.id, r.eventId]));
  const eventOf = (n) => n.path?.match(/^\/event\/(.+)$/)?.[1] || roomEvent.get(n.path?.match(/^\/chat\/(.+)$/)?.[1]) || null;
  const eventIds = [...new Set(all.map(eventOf).filter(Boolean))];
  const events = eventIds.length
    ? await prisma.event.findMany({
        where: { id: { in: eventIds } },
        select: { id: true, slug: true, title: true, location: true, startTime: true, coverImageUrl: true, coverFocus: true, featuredPhotoIds: true }
      })
    : [];
  const byId = new Map(events.map((e) => [e.id, e]));
  const covers = await coversForEvents(events);
  if (unread.length) {
    await prisma.notification.updateMany({ where: { userId: session.user.id, readAt: null }, data: { readAt: now } });
  }

  // Groups in order of their newest notification; everything else last.
  const groups = new Map();
  const rest = [];
  for (const n of all) {
    const event = byId.get(eventOf(n));
    if (!event) {
      rest.push(n);
      continue;
    }
    if (!groups.has(event.id)) groups.set(event.id, { event, items: [] });
    groups.get(event.id).items.push(n);
  }

  const hrefFor = (n) => {
    const eventId = n.path?.match(/^\/event\/(.+)$/)?.[1];
    const event = eventId && byId.get(eventId);
    return event ? `/events/${event.slug}` : webHref(n.path);
  };
  const thisYear = londonParts(now)?.year;

  const line = (n, nightTitle) => {
    const href = hrefFor(n);
    const showTitle = n.title && n.title.trim() !== nightTitle;
    const text = (
      <>
        <span className={styles.text}>
          {!n.readAt ? <span className={styles.newTag}>New</span> : null}
          {showTitle ? <b className={styles.title}>{n.title}</b> : null}
          {showTitle && n.body ? ' ' : null}
          {n.body}
        </span>
        <time dateTime={n.createdAt.toISOString()} className={styles.time}>
          {when(n.createdAt, now)}
        </time>
      </>
    );
    return (
      <li key={n.id} className={styles.item}>
        {href ? (
          <Link href={href} className={styles.row}>
            {text}
          </Link>
        ) : (
          <div className={styles.row}>{text}</div>
        )}
      </li>
    );
  };

  return (
    <PageShell>
      <NavBar />
      <main className={styles.main}>
        <PageHeader
          title={all.length ? headline(unread, now) : 'Nothing here yet.'}
          lead={all.length ? (unread.length ? 'Newest first. The ones you hadn’t seen yet say New.' : 'Newest first. You’re up to date.') : null}
        />

        {!all.length ? (
          <EmptyState action={<Button href="/events" variant="line" size="sm">See what’s on</Button>}>
            Reminders, messages and news about the nights will appear here.
          </EmptyState>
        ) : null}

        {[...groups.values()].map(({ event, items }) => {
          const venue = venueShortName(event.location);
          const date = nightDateLabel(event, { time: false, year: londonParts(event.startTime)?.year !== thisYear });
          return (
            <section key={event.id} className={styles.group} aria-labelledby={`night-${event.id}`}>
              <Link href={`/events/${event.slug}`} className={styles.coverLink} tabIndex={-1} aria-hidden="true">
                <Cover size="thumb" cover={covers.get(event.id)} seed={event.id} className={styles.cover} />
              </Link>
              <div className={styles.words}>
                <h2 id={`night-${event.id}`} className={styles.night}>
                  <Link href={`/events/${event.slug}`}>{event.title}</Link>
                </h2>
                <p className={styles.when}>{venue ? `${date} at ${venue}` : date}</p>
                <ul className={styles.list}>{items.map((n) => line(n, event.title.trim()))}</ul>
              </div>
            </section>
          );
        })}

        {rest.length ? (
          <section className={styles.group} aria-labelledby="everything-else">
            <span className={styles.club} aria-hidden="true">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/images/Logo.svg" alt="" />
            </span>
            <div className={styles.words}>
              <SectionHeading id="everything-else">
                Everything else
              </SectionHeading>
              <p className={styles.when}>Messages and club news</p>
              <ul className={styles.list}>{rest.map((n) => line(n, null))}</ul>
            </div>
          </section>
        ) : null}
      </main>
      <Footer />
    </PageShell>
  );
}
