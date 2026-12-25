import { getConfirmedSession } from '@/lib/session';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import NavBar from '@/components/NavBar';
import Footer from '@/components/Footer';
import EventSignupButton from '@/components/EventSignupButton';
import { Cover, CoverAside, FaceStack, Faces, NightPanel, NightSentence, Timeline } from '@/components/night';
import GalleryGrid from '@/components/ui/GalleryGrid';
import prisma from '@/lib/prisma';
import { agreedToGuidelines } from '@/lib/guidelinesVersion';
import { getPhotoNoticeConfig } from '@/lib/photoNoticeConfig';
import { agreedToLatest } from '@/lib/adminData';
import { coverForEvent } from '@/lib/covers';
import { CLUB_LINE } from '@/lib/og';
import { shareCardImage } from '@/lib/shareCard';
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
import Button, { ButtonRow } from '@/components/ui/Button';
import TextLink from '@/components/ui/TextLink';
import SectionHeading from '@/components/ui/SectionHeading';
import PageShell from '@/components/ui/PageShell';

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
    where: { slug: params.slug, published: true }, // a draft's title stays private
    select: { title: true, subtitle: true, description: true }
  });
  if (!event) {
    return { title: 'Event not found | Manchester Gents' };
  }
  const title = `${event.title} | Manchester Gents`;
  const description = event.description || event.subtitle || CLUB_LINE;
  // The night's own card, not the club's.
  const images = [shareCardImage(params.slug, title)];
  return {
    title,
    description,
    openGraph: { title, description, images },
    twitter: { card: 'summary_large_image', title, description, images }
  };
}

export default async function EventDetailPage(props) {
  const params = await props.params;
  const session = await getConfirmedSession();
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
            termsAgreed: true,
            guidelinesVersion: true,
            guidelinesAgreedAt: true,
            termsConsentCulture: true,
            termsSafeSpace: true,
            termsNoHate: true,
            termsPrivacy: true,
            termsGuidelines: true,
            photoNoticeAgreedAt: true
          }
        })
      : null,
    lastTimeHere(event)
  ]);

  // Cancelled signups count as none: the member can book again.
  const status = signup && signup.status !== 'CANCELLED' ? signup.status : null;
  const isGoing = status === 'CONFIRMED';
  // Who's coming is for guests and admins; who came to a night that has
  // happened is for every signed-in member (as "nights together" is).
  const allowed = Boolean(user) && (canSeeGuests(status, user.role) || started);
  const going = goingCount(event);

  const [guests, waiting, gallery, previousGallery] = await Promise.all([
    allowed ? guestList(event.id).catch(() => []) : null,
    isGoing ? waitlistCount(event.id).catch(() => 0) : 0,
    // Gallery photos are for signed-in members only; the count is for everyone.
    started ? galleryPhotos(event, user ? 9 : 0) : { photos: [], total: null },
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
      if (canChat) actions.push({ label: 'Open the night’s chat', href: chatHref(event) });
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
  // Faces only when we can show whose they are: blank circles read as broken
  // pictures, so guests get the count on its own.
  const stack = guests?.length ? <FaceStack people={guests.slice(0, 4)} /> : null;
  let aside = null;
  if (started) {
    const count = photosLine(gallery.total);
    if (going || count) aside = <CoverAside faces={stack} title={going ? `${going} came` : count}>{going ? count : null}</CoverAside>;
  } else if (isGoing) {
    aside = (
      // The panel below says "You're going.", so the cover gives the count.
      <CoverAside faces={stack} title={`${going} going`}>
        {`Including you${waiting > 0 ? `, and ${waiting} on the waiting list` : ''}`}
      </CoverAside>
    );
  } else if (status === 'WAITLISTED') {
    aside = <CoverAside title="You’re on the waiting list">{`${going} going`}</CoverAside>;
  } else if (going) {
    aside = (
      <CoverAside faces={stack} title={`${going} going`}>
        {closed ? 'The guest list has closed' : placesLine(event)}
      </CoverAside>
    );
  } else if (placesLine(event)) {
    aside = <CoverAside title={placesLine(event)}>{closed ? 'The guest list has closed' : 'Be the first to say you’re coming'}</CoverAside>;
  }

  // The evening, when the night has its times.
  const timeline = event.endTime
    ? [
        { time: clockTime(event.startTime), text: 'Doors open' },
        { time: clockTime(event.endTime), text: 'The night wraps up' }
      ]
    : [];

  let consentSnapshot = null;
  if (consentRecord) {
    const { photoNoticeAgreedAt, termsAgreed, guidelinesVersion, guidelinesAgreedAt, ...terms } = consentRecord;
    consentSnapshot = {
      ...terms,
      // Agreed to the community guidelines as they are now, and when.
      guidelinesAgreed: agreedToGuidelines({ termsAgreed, guidelinesVersion }),
      guidelinesAgreedAt: guidelinesAgreedAt ? guidelinesAgreedAt.toISOString() : null,
      // Agreed to the current photography notice (not an older version).
      photoNoticeAgreed: agreedToLatest(photoNoticeAgreedAt, photoNoticeConfig.updatedAt)
    };
  }

  return (
    <PageShell>
      <main>
        <Cover cover={cover} seed={event.id} top={<NavBar />} aside={aside} style={{ zIndex: 2 }} aria-labelledby="event-title">
          <NightSentence
            tone={phase === 'tonight' ? 'gold' : 'cream'}
            tagline={event.subtitle}
            sub={`${whenLine}.`}
          >
            <span id="event-title">{event.title}</span>
          </NightSentence>
          {shownActions.length ? (
            <ButtonRow>
              {shownActions.map((action, i) => (
                <Button
                  key={action.label}
                  href={action.href}
                  download={action.download}
                  variant={i === 0 ? 'gold' : 'ghost'}
                  className={action.href === '#rsvp' ? styles.countMeIn : undefined}
                >
                  {action.label}
                </Button>
              ))}
            </ButtonRow>
          ) : null}
        </Cover>

        <div className={styles.ev}>
          <div className={styles.main}>
            <ClientAdminControls isAdmin={isAdmin} slug={event.slug} />
            {event.description ? <p className={styles.lede}>{event.description}</p> : null}

            {timeline.length ? (
              <section aria-labelledby="the-evening" className={styles.section}>
                <SectionHeading id="the-evening">
                  The evening
                </SectionHeading>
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
                <SectionHeading id="the-photos">
                  From the night
                </SectionHeading>
                {user ? (
                  photos.length ? (
                    <>
                      <GalleryGrid photos={photos} columns={4} href={photosHref(event)} label={`${event.title} photos`} />
                      <p className={styles.more}>
                        <TextLink tone="inline" href={photosHref(event)}>
                          {gallery.total ? `See all ${photosLine(gallery.total)}` : 'See all the photos'}
                        </TextLink>
                      </p>
                    </>
                  ) : (
                    <p className={styles.copy}>
                      The photos aren’t up yet.{' '}
                      <TextLink tone="inline" href={photosHref(event)}>
                        Add yours to the gallery
                      </TextLink>
                    </p>
                  )
                ) : (
                  <p className={styles.copy}>
                    The photos are for members.{' '}
                    <TextLink tone="inline" href={signInForPhotos}>
                      Sign in to see them
                    </TextLink>
                  </p>
                )}
              </section>
            ) : null}

            <section aria-labelledby="whos-coming" className={styles.section}>
              <SectionHeading id="whos-coming">
                {started ? 'Who came' : 'Who’s coming'}
              </SectionHeading>
              {guests?.length ? (
                <>
                  <Faces people={guests} max={6} moreHref="#guest-list" label={started ? 'Who came' : 'Who’s coming'} />
                  {guests.length > 6 ? (
                    <details className={styles.everyone}>
                      <summary>{`All ${guests.length} on the guest list`}</summary>
                      {/* "and N more" links here; going to it opens the list. */}
                      <ul id="guest-list">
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
                      : 'No one has said they’re coming yet.'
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
                      <TextLink tone="inline" href={directions}>
                        Directions
                      </TextLink>
                    ) : null}
                  </p>
                </>
              ) : null}
              {event.signupDeadline && !closed ? (
                <>
                  <h4>The guest list</h4>
                  <p>{`It closes ${nightDateLabel({ startTime: event.signupDeadline }, { time: false })} at ${clockTime(event.signupDeadline)}.`}</p>
                </>
              ) : null}
              {previous ? (
                <>
                  <h4>Last time here</h4>
                  <p>
                    <TextLink tone="inline" href={user ? photosHref(previous) : nightHref(previous)}>
                      {previous.title}
                    </TextLink>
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
    </PageShell>
  );
}
