import NavBar from '@/components/NavBar';
import Footer from '@/components/Footer';
import EventCard from '@/components/EventCard';
import prisma from '@/lib/prisma';
import { authOptions } from '@/lib/auth';
import { coverPosition } from '@/lib/eventFields';
import { getServerSession } from 'next-auth';
import { redirect } from 'next/navigation';
import { format } from 'date-fns';
import Link from 'next/link';
import styles from './page.module.css';

export const dynamic = 'force-dynamic';

const ACTIVE_STATUSES = ['CONFIRMED', 'WAITLISTED'];
const STATUS_LABELS = { CONFIRMED: 'Going', WAITLISTED: 'Waiting list' };

async function getDashboardData(userId) {
  const now = new Date();
  const [comingUp, open, past] = await Promise.all([
    // Your RSVPs for events still to come, soonest first.
    prisma.eventSignup.findMany({
      where: { userId, status: { in: ACTIVE_STATUSES }, event: { startTime: { gte: now } } },
      include: { event: true },
      orderBy: { event: { startTime: 'asc' } }
    }),
    // Announced events you haven't joined (cancelled RSVPs can book again).
    prisma.event.findMany({
      where: {
        published: true,
        startTime: { gte: now },
        OR: [{ signupDeadline: null }, { signupDeadline: { gte: now } }],
        attendees: { none: { userId, status: { in: ACTIVE_STATUSES } } }
      },
      orderBy: { startTime: 'asc' },
      take: 6
    }),
    // Socials you went to, newest first.
    prisma.eventSignup.findMany({
      where: { userId, status: 'CONFIRMED', event: { published: true, startTime: { lt: now } } },
      select: {
        id: true,
        event: { select: { id: true, slug: true, title: true, startTime: true, coverImageUrl: true, coverFocus: true } }
      },
      orderBy: { event: { startTime: 'desc' } },
      take: 6
    })
  ]);
  return { comingUp, open, past };
}

export const metadata = {
  title: 'Dashboard | Manchester Gents'
};

export default async function DashboardPage() {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) {
    redirect(`/login?redirect=${encodeURIComponent('/dashboard')}`);
  }

  const { comingUp, open, past } = await getDashboardData(session.user.id);
  const name = session.user.name || (session.user.instagramHandle ? `@${session.user.instagramHandle}` : 'there');
  const thisYear = new Date().getFullYear();

  return (
    <div className={styles.page}>
      <NavBar />
      <main className={styles.main}>
        <header className={styles.header}>
          <h1 className={`heading-font ${styles.title}`}>Welcome back, {name}</h1>
          <p className={styles.lede}>Your RSVPs, what’s open next and your profile, in one place.</p>
          <nav className={styles.actions} aria-label="Quick links">
            <Link href="/events" className={styles.primary}>Browse events</Link>
            <Link href="/profile" className={styles.secondary}>Edit profile</Link>
            <Link href="/chat" className={styles.secondary}>Open chats</Link>
          </nav>
        </header>

        <section className={styles.section} aria-labelledby="coming-up">
          <h2 id="coming-up" className={styles.sectionTitle}>Coming up</h2>
          {comingUp.length ? (
            <div className={styles.grid}>
              {comingUp.map((signup) => (
                <EventCard key={signup.id} event={signup.event} status={STATUS_LABELS[signup.status]} />
              ))}
            </div>
          ) : (
            <p className={styles.empty}>
              You haven’t RSVP’d to anything coming up yet.{' '}
              <Link href="/events" className={styles.textLink}>See what’s on</Link>
            </p>
          )}
        </section>

        <section className={styles.section} aria-labelledby="open-rsvps">
          <h2 id="open-rsvps" className={styles.sectionTitle}>Open for RSVPs</h2>
          {open.length ? (
            <div className={styles.grid}>
              {open.map((event) => (
                <EventCard key={event.id} event={event} />
              ))}
            </div>
          ) : (
            <p className={styles.empty}>
              You’re on the list for everything announced. Members hear first when the next social goes up.
            </p>
          )}
        </section>

        <section className={styles.section} aria-labelledby="been">
          <h2 id="been" className={styles.sectionTitle}>Where you’ve been</h2>
          {past.length ? (
            <ul className={styles.pastList}>
              {past.map(({ id, event }) => {
                const start = new Date(event.startTime);
                return (
                  <li key={id}>
                    <Link href={`/events/${event.slug}`} className={styles.pastItem}>
                      <span className={styles.thumb}>
                        {event.coverImageUrl ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={event.coverImageUrl} alt="" loading="lazy" style={{ objectPosition: coverPosition(event) }} />
                        ) : null}
                      </span>
                      <span className={styles.pastTitle}>{event.title}</span>
                      <time className={styles.pastDate} dateTime={start.toISOString()}>
                        {format(start, start.getFullYear() === thisYear ? 'd MMM' : 'd MMM yyyy')}
                      </time>
                    </Link>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className={styles.empty}>Once you’ve been to a social, it’ll show up here with its photos.</p>
          )}
          <p className={styles.more}>
            <Link href="/events#past" className={styles.textLink}>All past events</Link>
          </p>
        </section>
      </main>
      <Footer />
    </div>
  );
}
