import { getConfirmedSession } from '@/lib/session';
import NavBar from '@/components/NavBar';
import Footer from '@/components/Footer';
import { Cover, CoverShelf, NightBand, NightSentence, NightStrip, NightStrips } from '@/components/night';
import prisma from '@/lib/prisma';
import { coversForEvents } from '@/lib/covers';
import { realNights } from '@/lib/testNights';
import { nightDateLabel, nightShortDate, londonParts, venueShortName } from '@/lib/tonight';
import MomentCover from './_components/MomentCover';
import { loadCurrentNight, momentFor, recentAndUpcomingNights } from './_lib/currentMoment';
import {
  NIGHT_SELECT,
  bookingClosed,
  galleryTotals,
  nightHref,
  nightWhen,
  photosHref,
  photosLine,
  placesLine
} from './_lib/nights';
import styles from './page.module.css';
import Button, { ButtonRow } from '@/components/ui/Button';
import PageShell from '@/components/ui/PageShell';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export const metadata = {
  title: 'What’s on | Manchester Gents'
};

// How many past nights get a photo count on the shelf (one small gallery
// request each, cached for five minutes).
const COUNTED_PAST_NIGHTS = 12;

async function getNights(session, now) {
  try {
    const [recent, past] = await Promise.all([
      recentAndUpcomingNights(now),
      prisma.event.findMany({
        where: { published: true, startTime: { lt: now } },
        orderBy: { startTime: 'desc' },
        select: NIGHT_SELECT
      })
    ]);
    const current = await loadCurrentNight(recent, session, now);
    // Test nights stay in the lists for members; visitors don't see them.
    const listable = (events) => (session?.user ? events : realNights(events));
    const upcoming = listable(recent).filter((e) => new Date(e.startTime) >= now);
    return { upcoming, past: listable(past), ...current };
  } catch (error) {
    console.error('Failed to load events for What’s on, rendering fallback state.', error);
    return { upcoming: [], past: [], night: null, statuses: new Map(), guests: null };
  }
}

function stripStatus(event, status, now) {
  if (status === 'CONFIRMED') return { title: 'You’re going', text: placesLine(event), highlight: true };
  if (status === 'WAITLISTED') return { title: 'You’re on the waiting list', tagline: event.subtitle };
  if (bookingClosed(event, now)) return { title: 'The guest list has closed', tagline: event.subtitle };
  if (!event.location) return { title: 'Save the date', tagline: event.subtitle };
  return { title: placesLine(event) || 'Count me in', tagline: event.subtitle };
}

export default async function EventsPage() {
  const now = new Date();
  const session = await getConfirmedSession();
  const signedIn = Boolean(session?.user);
  const data = await getNights(session, now);
  const { upcoming, past, night, statuses } = data;
  const event = night?.event || null;
  const later = upcoming.filter((e) => e.id !== event?.id);

  const [covers, totals] = await Promise.all([
    coversForEvents([...(event ? [event] : []), ...later, ...past], {
      photosByEvent: signedIn && event && night.phase === 'after' ? { [event.id]: data.photos } : undefined
    }).catch(() => new Map()),
    galleryTotals(past.slice(0, COUNTED_PAST_NIGHTS)).catch(() => new Map())
  ]);
  const cover = event ? covers.get(event.id) || null : null;
  const moment = event ? momentFor(data, cover, now) : null;
  const thisYear = londonParts(now)?.year;

  // "7 Nov" this year, "25 Oct 2025" before (the app's shelf uses the same rule).
  const shelf = past.map((e) => {
    return {
      id: e.id,
      title: e.title,
      cover: covers.get(e.id) || null,
      href: signedIn ? photosHref(e) : nightHref(e),
      left: nightShortDate(e, { year: londonParts(e.startTime)?.year !== thisYear }),
      right: photosLine(totals.get(e.id)) || ''
    };
  });

  return (
    <PageShell>
      <main>
        {moment ? (
          <MomentCover moment={moment} cover={cover} seed={event.id} top={<NavBar />} />
        ) : (
          // No night announced: a shorter cover, so the list of nights starts on the first screen.
          <Cover seed="whats-on" size="short" top={<NavBar />} style={{ zIndex: 2 }}>
            <NightSentence sub="Members hear first when the next night is announced. Until then, here’s every night so far.">
              The next night is on its way.
            </NightSentence>
            {!signedIn ? (
              <ButtonRow>
                <Button href="/register">Join the club</Button>
              </ButtonRow>
            ) : null}
          </Cover>
        )}

        {later.length ? (
          <NightBand
            title="Later this season"
            sub={`${later.length === 1 ? 'One more night' : `${later.length} more nights`} so far. Each gets its cover once it’s announced.`}
          >
            <NightStrips>
              {later.map((e, i) => {
                const plain = !venueShortName(e.location);
                return (
                  <NightStrip
                    key={e.id}
                    title={e.title}
                    when={plain ? `${nightDateLabel(e, { time: false })}. Venue to be announced.` : nightWhen(e, now)}
                    status={stripStatus(e, statuses.get(e.id), now)}
                    cover={covers.get(e.id) || null}
                    seed={e.id}
                    size={i === 0 && !e.isTest ? 'big' : 'default'}
                    plain={plain}
                    href={nightHref(e)}
                  />
                );
              })}
            </NightStrips>
          </NightBand>
        ) : null}

        {shelf.length ? (
          <NightBand
            id="past-nights"
            title="Past nights"
            sub={signedIn ? 'Every night by its cover. Open one for its photos.' : 'Every night by its cover. Members can open each one for its photos.'}
            className={[styles.past, later.length ? styles.tight : null].filter(Boolean).join(' ')}
          >
            <CoverShelf nights={shelf} label="Past nights" />
          </NightBand>
        ) : null}
      </main>
      <Footer />
    </PageShell>
  );
}
