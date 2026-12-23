import { getConfirmedSession } from '@/lib/session';
import NavBar from '@/components/NavBar';
import Footer from '@/components/Footer';
import { Cover, CoverAside, Faces, NightBand, NightSentence } from '@/components/night';
import { getHomeContent } from '@/lib/homeContent';
import { galleryEvents } from '@/lib/adminGallery';
import { PINSTRIPE_SITE_SLUG } from '@/lib/pinstripe';
import { AdminModeOnly, AdminModeProvider, EditButton } from '@/components/home/HomeAdmin';
import SupportInvite from '@/components/home/SupportInvite';
import prisma from '@/lib/prisma';
import { clubCoverFrom, coversForEvents } from '@/lib/covers';
import { supportInvite } from '@/lib/support/members';
import { REAL_NIGHT, realNights } from '@/lib/testNights';
import { londonParts, nightDateLabel } from '@/lib/tonight';
import MomentCover from './events/_components/MomentCover';
import Facts from '@/components/ui/Facts';
import GalleryGrid from '@/components/ui/GalleryGrid';
import { loadCurrentNight, momentFor, recentAndUpcomingNights } from './events/_lib/currentMoment';
import { galleryPhotos, nightHref, nightWhere, photosHref, placesLine } from './events/_lib/nights';
import styles from './page.module.css';
import Button, { ButtonRow } from '@/components/ui/Button';
import TextLink from '@/components/ui/TextLink';
import PageShell from '@/components/ui/PageShell';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

// The home page through one night (documentation/mockups/tonight-and-cover.html):
// the night's cover and one sentence for where it stands (weeks before, the
// week of, on the night, the morning after), then what comes next.

async function getHomeData(session, now) {
  try {
    const [events, lastEvent] = await Promise.all([
      recentAndUpcomingNights(now),
      prisma.event.findFirst({
        where: { published: true, ...REAL_NIGHT, startTime: { lt: now } },
        orderBy: { startTime: 'desc' },
        select: { id: true, slug: true, title: true, startTime: true, galleryUrl: true, featuredPhotoIds: true }
      })
    ]);
    const current = await loadCurrentNight(events, session, now);
    return { events, lastEvent, ...current };
  } catch (error) {
    console.error('Failed to load home page data, rendering fallback state.', error);
    return { events: [], lastEvent: null, night: null, statuses: new Map(), guests: null, photos: [], photoTotal: null };
  }
}

// "Who you'll see on Thursday" / "tomorrow" / "tonight".
function whoYoullSee(event, now) {
  const start = londonParts(event.startTime);
  const today = londonParts(now);
  const ahead = start && today ? start.dayNumber - today.dayNumber : null;
  if (ahead === 0) return 'Who you’ll see tonight';
  if (ahead === 1) return 'Who you’ll see tomorrow';
  return `Who you’ll see on ${start?.weekday || 'the night'}`;
}

function seasonItem(event, status) {
  const venue = event.location || 'Venue to be announced';
  const state = status === 'CONFIRMED' ? 'You’re going.' : status === 'WAITLISTED' ? 'You’re on the waiting list.' : placesLine(event) ? `${placesLine(event)}.` : 'Open.';
  return {
    key: event.id,
    title: `${event.title}, ${nightDateLabel(event, { time: false })}`,
    text: `${venue}. ${state}`,
    href: nightHref(event)
  };
}

export default async function HomePage() {
  const now = new Date();
  const session = await getConfirmedSession();
  const signedIn = Boolean(session?.user);
  const isAdmin = session?.user?.role === 'ADMIN';
  const [data, home, invite] = await Promise.all([
    getHomeData(session, now),
    getHomeContent(),
    signedIn ? supportInvite(session.user.id) : null
  ]);
  const { events, lastEvent, night, statuses, guests } = data;
  const event = night?.event || null;
  const phase = night?.phase || null;

  // Nights still to come, apart from the one on the cover. Test nights stay in
  // the list for members but are never "next up", and visitors don't see them.
  const upcoming = (signedIn ? events : realNights(events)).filter((e) => new Date(e.startTime) > now && e.id !== event?.id);
  const nextUp = phase === 'after' ? realNights(upcoming)[0] || null : null;
  const later = upcoming.filter((e) => e.id !== nextUp?.id);

  // Gallery photos are for members only: the last night's photos, and the
  // featured ones a cover may come from.
  const lastNightPhotos =
    signedIn && lastEvent
      ? lastEvent.id === event?.id && data.photos.length
        ? data.photos
        : (await galleryPhotos(lastEvent, 9)).photos
      : [];
  const coverMap = await coversForEvents(event ? [event] : [], {
    photosByEvent: signedIn && event && phase === 'after' ? { [event.id]: data.photos } : undefined
  });
  // The night's cover, exactly as every other page shows it (lib/covers.js,
  // which falls back to the club's own cover for a night still to come).
  // With no night, the club's own cover, which admins chose and is public.
  const heroCover = clubCoverFrom(home);
  const cover = event ? coverMap.get(event.id) || null : heroCover;
  const moment = event ? momentFor(data, cover, now) : null;

  // Admins edit sections in place (admin mode); they pick photos from galleries.
  const picker = isAdmin
    ? {
        events: await galleryEvents(),
        apiBase: (process.env.NEXT_PUBLIC_PINSTRIPE_API_URL || '').replace(/\/+$/, ''),
        siteSlug: PINSTRIPE_SITE_SLUG
      }
    : null;

  const heroEdit = <EditButton section="hero" label="Edit the cover photo and words" className={styles.heroEdit} />;
  const viewerStatus = event ? statuses.get(event.id) : null;
  const otherGuests = (guests || []).filter((g) => g.id !== session?.user?.id);
  const going = viewerStatus === 'CONFIRMED';
  const canChat = signedIn && event?.chatEnabled && (going || isAdmin);

  const appLinks = home.iosAppUrl || home.androidAppUrl;
  const lastNightHref = lastEvent ? photosHref(lastEvent) : null;
  const showcase = (home.showcase || []).filter((p) => p?.src);

  return (
    <AdminModeProvider isAdmin={isAdmin} picker={picker}>
      <PageShell>
        <main>
          {moment ? (
            <MomentCover moment={moment} cover={cover} seed={event.id} top={<NavBar />} before={heroEdit} />
          ) : (
            <Cover
              cover={heroCover}
              seed="home"
              top={<NavBar />}
              style={{ zIndex: 2 }}
              aside={signedIn ? null : <CoverAside title="Members hear first">when the next night is announced</CoverAside>}
            >
              {heroEdit}
              <NightSentence sub={home.lede}>The next night is on its way.</NightSentence>
              <ButtonRow>
                {signedIn ? (
                  <Button href="/events#past-nights">See past nights</Button>
                ) : (
                  <>
                    <Button href="/register">Join the club</Button>
                    <Button href="/events#past-nights" variant="ghost">
                      See past nights
                    </Button>
                  </>
                )}
              </ButtonRow>
            </Cover>
          )}

          {/* The week of: the faces you'll see there (going members and admins only). */}
          {phase === 'thisWeek' && otherGuests.length ? (
            <NightBand title={whoYoullSee(event, now)} sub="Tap anyone to say hello first.">
              <Faces people={otherGuests} max={8} moreHref={nightHref(event)} label={whoYoullSee(event, now)} />
            </NightBand>
          ) : null}

          {/* On the night. */}
          {phase === 'tonight' && signedIn ? (
            <NightBand title="On the night">
              <Facts
                items={[
                  canChat
                    ? { key: 'late', title: 'Running late?', text: 'Post in the night’s chat and we’ll save you a seat.', href: `/chat?event=${encodeURIComponent(event.id)}`, linkText: 'Open the chat' }
                    : null,
                  {
                    key: 'photos',
                    title: 'Taking photos?',
                    text: 'Add them to the night’s gallery so everyone can find themselves.',
                    href: photosHref(event),
                    linkText: 'Add your photos'
                  },
                  going
                    ? {
                        key: 'cancel',
                        title: 'Can’t make it after all?',
                        text: 'Give your place back so someone on the waiting list can still come.',
                        href: `${nightHref(event)}#rsvp`,
                        linkText: 'Give your place back'
                      }
                    : null
                ]}
              />
            </NightBand>
          ) : null}

          {/* The morning after: the next night, lined up. */}
          {nextUp ? (
            <NightBand
              title={`Next up: ${nextUp.title}`}
              sub={`${nightWhere(nextUp, now)}.${placesLine(nextUp) ? ` ${placesLine(nextUp)}.` : ''}`}
            >
              <ButtonRow>
                {statuses.get(nextUp.id) === 'CONFIRMED' ? (
                  <Button href={nightHref(nextUp)} variant="line">
                    You’re going: see the night
                  </Button>
                ) : (
                  <Button href={`${nightHref(nextUp)}#rsvp`}>Count me in</Button>
                )}
              </ButtonRow>
            </NightBand>
          ) : null}

          {later.length ? (
            <NightBand
              title="Later this season"
              sub="Every night gets its own cover once it’s announced."
              className={nextUp || phase === 'thisWeek' || phase === 'tonight' ? styles.tight : undefined}
            >
              <Facts items={later.slice(0, 3).map((e) => seasonItem(e, statuses.get(e.id)))} label="Later this season" />
              {later.length > 3 ? (
                <p className={styles.more}>
                  <TextLink tone="inline" href="/events">
                    {`See all ${later.length} nights on What’s on`}
                  </TextLink>
                </p>
              ) : null}
            </NightBand>
          ) : null}

          {/* Last time's photos, for members. */}
          {signedIn && lastEvent && lastNightPhotos.length >= 5 ? (
            <NightBand title={`From ${lastEvent.title}`} className={styles.tight}>
              <div className={styles.bandHead}>
                <EditButton section="featured" eventId={lastEvent.id} label="Choose photos" />
                <TextLink tone="inline" href={lastNightHref}>
                  See every photo
                </TextLink>
              </div>
              <GalleryGrid photos={lastNightPhotos} href={lastNightHref} label={`${lastEvent.title} photos`} />
            </NightBand>
          ) : null}

          {/* Visitors: photos admins chose to show everyone, and what a night is like. */}
          {showcase.length > 0 && !signedIn ? (
            <NightBand title="From recent nights" className={styles.tight}>
              <GalleryGrid photos={showcase} href="/register" label="Photos from recent nights" />
            </NightBand>
          ) : null}
          {signedIn ? (
            <AdminModeOnly note="Visitors who aren’t signed in see these photos and the section below.">
              <NightBand title="From recent nights" className={styles.tight}>
                <div className={styles.bandHead}>
                  <EditButton section="showcase" label={showcase.length ? 'Edit these photos' : 'Add photos'} />
                </div>
                <GalleryGrid photos={showcase} href="/register" label="Photos from recent nights" />
              </NightBand>
            </AdminModeOnly>
          ) : null}

          {(() => {
            const evening = (
              <NightBand title={home.eveningTitle} sub={home.eveningIntro} className={styles.tight}>
                <div className={styles.bandHead}>
                  <EditButton section="evening" label="Edit this section" />
                </div>
                <Facts items={home.eveningPoints.map((p) => ({ title: p.title, text: p.text }))} label={home.eveningTitle} />
                {!signedIn ? (
                  <ButtonRow className={styles.bandActions}>
                    <Button href="/register">Join the club</Button>
                  </ButtonRow>
                ) : null}
              </NightBand>
            );
            return signedIn ? <AdminModeOnly>{evening}</AdminModeOnly> : evening;
          })()}

          {appLinks ? (
            <NightBand
              title="Get the app"
              sub="Your nights, chats and photos, on your phone."
              className={`${styles.tight} ${styles.app}`}
            >
              <ButtonRow>
                {home.iosAppUrl ? (
                  <Button href="/get-the-app/ios" variant="line" aria-label="Get the app for iPhone">
                    <span className={styles.long}>Get the app for&nbsp;</span>iPhone
                  </Button>
                ) : null}
                {home.androidAppUrl ? (
                  <Button href="/get-the-app/android" variant="line" aria-label="Get the app for Android">
                    <span className={styles.long}>Get the app for&nbsp;</span>Android
                  </Button>
                ) : null}
                <EditButton section="apps" label="Edit app links" />
              </ButtonRow>
              <p className={styles.note}>
                Or <TextLink tone="inline" href="/chat">use the chats on the website</TextLink>.
              </p>
            </NightBand>
          ) : (
            <AdminModeOnly note="App download buttons are hidden until you add a link.">
              <NightBand className={styles.tight}>
                <EditButton section="apps" label="Add app links" />
              </NightBand>
            </AdminModeOnly>
          )}

          {invite ? <SupportInvite count={invite.count} /> : null}
        </main>
        <Footer />
      </PageShell>
    </AdminModeProvider>
  );
}
