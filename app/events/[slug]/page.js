import Link from 'next/link';
import { getServerSession } from 'next-auth';
import { notFound } from 'next/navigation';
import NavBar from '@/components/NavBar';
import Footer from '@/components/Footer';
import EventSignupButton from '@/components/EventSignupButton';
import { Cover, CoverAside, FaceStack, Faces, NightActions, NightPanel, NightSentence, Timeline } from '@/components/night';
import GalleryGrid from '@/components/ui/GalleryGrid';
import LinkButton from '@/components/ui/LinkButton';
import prisma from '@/lib/prisma';
import { authOptions } from '@/lib/auth';
import { getPhotoNoticeConfig } from '@/lib/photoNoticeConfig';
import { coverForEvent } from '@/lib/covers';
import { clockTime, londonParts, nightDateLabel, nightPhase, venueShortName } from '@/lib/tonight';
import {
  NIGHT_SELECT,
  bookingClosed,
  calendarFilename,
  calendarHref,
  canSeeGuests,
  chatHref,
  directionsHref,
  galleryPhotos,
  goingCount,
  guestList,
  hasStarted,
  isFull,
  nightHref,
  photosHref,
  photosLine,
  placesLine,
  waitlistCount
} from '../_lib/nights';
import ClientAdminControls from './client-admin-controls';
import styles from './page.module.css';

export const dynamic = 'force-dynamic';

async function getEvent(slug) {
  return prisma.event.findUnique({ where: { slug }, select: NIGHT_SELECT });
}

// The last night before this one at the same venue ("Last time here").
async function lastTimeHere(event) {
  const short = venueShortName(event.location);
  if (!short) return null;
  return prisma.event
    .findFirst({
      where: {
        published: true,
        id: { not: event.id },
        startTime: { lt: new Date(event.startTime) },
        location: { startsWith: short, mode: 'insensitive' }
      },
      orderBy: { startTime: 'desc' },
      select: { id: true, slug: true, title: true, startTime: true, galleryUrl: true, featuredPhotoIds: true }
    })
    .catch(() => null);
}

export async function generateMetadata(props) {
  const params = await props.params;
  const event = await prisma.event.findUnique({
    where: { slug: params.slug },
    select: { title: true, description: true }
  });
  if (!event) {
    return { title: 'Event not found | Manchester Gents' };
  }
  const description = event.description || 'Relaxed socials for suited gents at The Lodge in Manchester.';
  return {
    title: `${event.title} | Manchester Gents`,
    description,
    openGraph: {
      title: `${event.title} | Manchester Gents`,
      description,
      images: ['/opengraph-image']
    },
    twitter: {
      card: 'summary_large_image',
      title: `${event.title} | Manchester Gents`,
      description,
      images: ['/opengraph-image']
    }
  };
}

export default async function EventDetailPage(props) {
  const params = await props.params;
  const session = await getServerSession(authOptions);
  const event = await getEvent(params.slug);

  if (!event || !event.published) {
    notFound();
  }

  const now = new Date();
  const user = session?.user || null;
  const isAdmin = user?.role === 'ADMIN';
  const started = hasStarted(event, now);
  const phase = nightPhase(event, now);

  const [photoNoticeConfig, signup, consentRecord, previous] = await Promise.all([
    getPhotoNoticeConfig(),
    user
      ? prisma.eventSignup.findUnique({
          where: { eventId_userId: { eventId: event.id, userId: user.id } },
          select: { status: true, specialRequests: true }
        })
      : null,
    user
      ? prisma.user.findUnique({
          where: { id: user.id },
          select: {
            consentUpdatedAt: true,
            termsConsentCulture: true,
            termsSafeSpace: true,
            termsNoHate: true,
            termsPrivacy: true,
            termsGuidelines: true
          }
        })
      : null,
    lastTimeHere(event)
  ]);

  // Cancelled signups count as none: the member can book again.
  const status = signup && signup.status !== 'CANCELLED' ? signup.status : null;
  const isGoing = status === 'CONFIRMED';
  const allowed = Boolean(user) && canSeeGuests(status, user.role);
  const going = goingCount(event);

  const [guests, waiting, gallery, previousGallery] = await Promise.all([
    allowed ? guestList(event.id).catch(() => []) : null,
    isGoing ? waitlistCount(event.id).catch(() => 0) : 0,
    // Gallery photos are for signed-in members only; the count is for everyone.
    started ? galleryPhotos(event, user ? 6 : 0) : { photos: [], total: null },
    previous ? galleryPhotos(previous, 0) : { photos: [], total: null }
  ]);
  const photos = user ? gallery.photos : [];
  const cover = await coverForEvent(event, { photos: user ? photos : undefined });

  const closed = bookingClosed(event, now);
  const full = isFull(event);
  const canChat = Boolean(user) && event.chatEnabled && (isGoing || isAdmin);
  const thisYear = londonParts(now)?.year;
  const withYear = londonParts(event.startTime)?.year !== thisYear;
  const whenLine = `${nightDateLabel(event, { year: withYear })}${event.location ? `, at ${event.location}` : ''}`;
  const directions = directionsHref(event.location);
  const signInForPhotos = `/login?redirect=${encodeURIComponent(photosHref(event))}`;

  // The cover's buttons: the one thing to do now first.
  const actions = [];
  if (!started) {
    if (isGoing) {
      if (canChat) actions.push({ label: 'Open the event chat', href: chatHref(event) });
      if (phase === 'tonight' && directions) actions.push({ label: 'Directions', href: directions });
      else actions.push({ label: 'Add to calendar', href: calendarHref(event), download: calendarFilename(event) });
    } else if (!status && !closed && !full) {
      actions.push({ label: 'Count me in', href: '#rsvp' });
    }
  } else {
    if (phase === 'tonight') {
      if (canChat) actions.push({ label: 'Open the chat', href: chatHref(event) });
      if (directions) actions.push({ label: 'Directions', href: directions });
    }
    actions.push(user ? { label: 'See the photos', href: photosHref(event) } : { label: 'Sign in for the photos', href: signInForPhotos });
  }
  const shownActions = actions.filter((a) => a.href).slice(0, 2);

  // The cover's aside: where things stand.
  const anonymousStack = Array.from({ length: Math.min(4, going) }, (_, i) => ({ id: `anon-${i}` }));
  const stack = guests?.length ? <FaceStack people={guests.slice(0, 4)} /> : going ? <FaceStack people={anonymousStack} /> : null;
  let aside = null;
  if (started) {
    const count = photosLine(gallery.total);
    if (going || count) aside = <CoverAside faces={stack} title={going ? `${going} came` : count}>{going ? count : null}</CoverAside>;
  } else if (isGoing) {
    aside = (
      <CoverAside faces={stack} title="You’re going">
        {`${going} going${waiting > 0 ? `, ${waiting} on the waiting list` : ''}`}
      </CoverAside>
    );
  } else if (status === 'WAITLISTED') {
    aside = <CoverAside title="You’re on the waiting list">{`${going} going`}</CoverAside>;
  } else if (going) {
    aside = (
      <CoverAside faces={stack} title={`${going} going`}>
        {closed ? 'Booking has closed' : placesLine(event)}
      </CoverAside>
    );
  } else if (placesLine(event)) {
    aside = <CoverAside title={placesLine(event)}>{closed ? 'Booking has closed' : 'Be the first to book'}</CoverAside>;
  }

  // The evening, when the night has its times.
  const timeline = event.endTime
    ? [
        { time: clockTime(event.startTime), text: 'Doors open' },
        { time: clockTime(event.endTime), text: 'The night wraps up' }
      ]
    : [];

  const consentSnapshot = consentRecord
    ? { ...consentRecord, consentUpdatedAt: consentRecord.consentUpdatedAt ? consentRecord.consentUpdatedAt.toISOString() : null }
    : null;

  return (
    <div className={styles.page}>
      <main>
        <Cover cover={cover} seed={event.id} top={<NavBar />} aside={aside} style={{ zIndex: 2 }} aria-labelledby="event-title">
          <NightSentence
            tone={phase === 'tonight' ? 'gold' : 'cream'}
            sub={
              <>
                {event.subtitle ? (
                  <>
                    {event.subtitle}
                    <br />
                  </>
                ) : null}
                {`${whenLine}.`}
              </>
            }
          >
            <span id="event-title">{event.title}</span>
          </NightSentence>
          {shownActions.length ? (
            <NightActions>
              {shownActions.map((action, i) => (
                <LinkButton key={action.label} href={action.href} download={action.download} variant={i === 0 ? 'gold' : 'ghost'}>
                  {action.label}
                </LinkButton>
              ))}
            </NightActions>
          ) : null}
        </Cover>

        <div className={styles.ev}>
          <div className={styles.main}>
            <ClientAdminControls isAdmin={isAdmin} slug={event.slug} />
            {event.description ? <p className={styles.lede}>{event.description}</p> : null}

            {timeline.length ? (
              <section aria-labelledby="the-evening" className={styles.section}>
                <h2 id="the-evening" className={styles.heading}>
                  The evening
                </h2>
                <Timeline items={timeline} label="The evening" />
              </section>
            ) : null}

            {!started ? (
              <section id="rsvp" aria-label="Your place" className={styles.rsvp}>
                <EventSignupButton
                  eventId={event.id}
                  deadline={event.signupDeadline}
                  existingSignup={status ? { status, specialRequests: signup.specialRequests } : null}
                  consentSnapshot={consentSnapshot}
                  photoNoticeEnabled={photoNoticeConfig.enabled && !closed}
                  closed={started}
                  full={full}
                  chatHref={canChat ? chatHref(event) : null}
                  whenLine={whenLine}
                />
              </section>
            ) : null}

            {started ? (
              <section aria-labelledby="the-photos" className={styles.section}>
                <h2 id="the-photos" className={styles.heading}>
                  From the night
                </h2>
                {user ? (
                  photos.length ? (
                    <>
                      <GalleryGrid photos={photos} href={photosHref(event)} label={`${event.title} photos`} />
                      <p className={styles.more}>
                        <Link href={photosHref(event)} className={styles.textLink}>
                          {gallery.total ? `See all ${photosLine(gallery.total)}` : 'See all the photos'}
                        </Link>
                      </p>
                    </>
                  ) : (
                    <p className={styles.copy}>
                      The photos aren’t up yet.{' '}
                      <Link href={photosHref(event)} className={styles.textLink}>
                        Add yours to the gallery
                      </Link>
                    </p>
                  )
                ) : (
                  <p className={styles.copy}>
                    The photos are for members.{' '}
                    <Link href={signInForPhotos} className={styles.textLink}>
                      Sign in to see them
                    </Link>
                  </p>
                )}
              </section>
            ) : null}

            <section aria-labelledby="whos-coming" className={styles.section}>
              <h2 id="whos-coming" className={styles.heading}>
                {started ? 'Who came' : 'Who’s coming'}
              </h2>
              {guests?.length ? (
                <>
                  <Faces people={guests} max={6} label={started ? 'Who came' : 'Who’s coming'} />
                  {guests.length > 6 ? (
                    <details className={styles.everyone}>
                      <summary>{`Everyone on the guest list (${guests.length})`}</summary>
                      <ul>
                        {guests.map((guest) => (
                          <li key={guest.id}>
                            <Link href={guest.href}>{guest.name}</Link>
                          </li>
                        ))}
                      </ul>
                    </details>
                  ) : null}
                </>
              ) : (
                <p className={styles.copy}>
                  {going === 0
                    ? started
                      ? 'No one was on the guest list.'
                      : 'No one has booked yet.'
                    : `${going === 1 ? 'One gent' : `${going} gents`} ${started ? (going === 1 ? 'was' : 'were') : going === 1 ? 'is' : 'are'} on the guest list.${
                        started || allowed ? '' : ' You’ll see who once you’re on it too.'
                      }`}
                </p>
              )}
            </section>
          </div>

          {event.location || previous || (event.signupDeadline && !closed) ? (
            <NightPanel className={styles.side}>
              {event.location ? (
                <>
                  <h4>Getting there</h4>
                  <p>
                    {event.location}.{' '}
                    {directions ? (
                      <a href={directions} target="_blank" rel="noopener noreferrer" className={styles.textLink}>
                        Directions
                      </a>
                    ) : null}
                  </p>
                </>
              ) : null}
              {event.signupDeadline && !closed ? (
                <>
                  <h4>Booking</h4>
                  <p>{`Booking closes ${nightDateLabel({ startTime: event.signupDeadline }, { time: false })} at ${clockTime(event.signupDeadline)}.`}</p>
                </>
              ) : null}
              {previous ? (
                <>
                  <h4>Last time here</h4>
                  <p>
                    <Link href={user ? photosHref(previous) : nightHref(previous)} className={styles.textLink}>
                      {previous.title}
                    </Link>
                    {`, ${nightDateLabel(previous, { time: false, year: londonParts(previous.startTime)?.year !== thisYear })}${
                      photosLine(previousGallery.total) ? `: ${photosLine(previousGallery.total)}` : ''
                    }.`}
                  </p>
                </>
              ) : null}
            </NightPanel>
          ) : null}
        </div>
      </main>
      <Footer />
    </div>
  );
}
