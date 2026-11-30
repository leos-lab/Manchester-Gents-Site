import Link from 'next/link';
import { getServerSession } from 'next-auth';
import NavBar from '@/components/NavBar';
import Footer from '@/components/Footer';
import { Cover, CoverAside, Faces, NightActions, NightBand, NightButton, NightSentence } from '@/components/night';
import { getHomeContent } from '@/lib/homeContent';
import { galleryEvents } from '@/lib/adminGallery';
import { PINSTRIPE_SITE_SLUG } from '@/lib/pinstripe';
import { AdminModeOnly, AdminModeProvider, EditButton } from '@/components/home/HomeAdmin';
import prisma from '@/lib/prisma';
import { authOptions } from '@/lib/auth';
import { coversForEvents } from '@/lib/covers';
import { londonParts, nightDateLabel } from '@/lib/tonight';
import MomentCover from './events/_components/MomentCover';
import Facts from '@/components/ui/Facts';
import GalleryGrid from '@/components/ui/GalleryGrid';
import { loadCurrentNight, momentFor, recentAndUpcomingNights } from './events/_lib/currentMoment';
import { galleryPhotos, nightHref, nightWhere, photosHref, placesLine } from './events/_lib/nights';
import styles from './page.module.css';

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
        where: { published: true, startTime: { lt: now } },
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
  const session = await getServerSession(authOptions);
  const signedIn = Boolean(session?.user);
  const isAdmin = session?.user?.role === 'ADMIN';
  const [data, home] = await Promise.all([getHomeData(session, now), getHomeContent()]);
  const { events, lastEvent, night, statuses, guests } = data;
  const event = night?.event || null;
  const phase = night?.phase || null;

  // Nights still to come, apart from the one on the cover.
  const upcoming = events.filter((e) => new Date(e.startTime) > now && e.id !== event?.id);
  const nextUp = phase === 'after' ? upcoming[0] || null : null;
  const later = nextUp ? upcoming.slice(1) : upcoming;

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
  // No cover of its own (or from the venue): the photo admins chose for the
  // home page, which is public by their choice.
  const heroCover = home.heroPhoto?.src
    ? { url: home.heroPhoto.src, srcSet: home.heroPhoto.srcSet || null, focus: home.heroPhoto.focus || { x: 50, y: 50 }, mobileFocus: null, credit: home.heroCaption || null }
    : null;
  const cover = (event && coverMap.get(event.id)) || heroCover;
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
      <div className={styles.page}>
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
              <NightActions>
                {signedIn ? (
                  <NightButton href="/events#past-nights">See past nights</NightButton>
                ) : (
                  <>
                    <NightButton href="/register">Join the club</NightButton>
                    <NightButton href="/events#past-nights" variant="ghost">
                      See past nights
                    </NightButton>
                  </>
                )}
              </NightActions>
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
                    ? { key: 'late', title: 'Running late?', text: 'Post in the event chat and we’ll save you a seat.', href: `/chat?event=${encodeURIComponent(event.id)}`, linkText: 'Open the chat' }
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
              <NightActions>
                {statuses.get(nextUp.id) === 'CONFIRMED' ? (
                  <NightButton href={nightHref(nextUp)} variant="line">
                    You’re going: see the night
                  </NightButton>
                ) : (
                  <NightButton href={`${nightHref(nextUp)}#rsvp`}>Count me in</NightButton>
                )}
              </NightActions>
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
                  <Link href="/events" className={styles.textLink}>
                    {`See all ${later.length} nights on What’s on`}
                  </Link>
                </p>
              ) : null}
            </NightBand>
          ) : null}

          {/* Last time's photos, for members. */}
          {signedIn && lastEvent && lastNightPhotos.length >= 5 ? (
            <NightBand title={`From ${lastEvent.title}`} className={styles.tight}>
              <div className={styles.bandHead}>
                <EditButton section="featured" eventId={lastEvent.id} label="Choose photos" />
                <Link href={lastNightHref} className={styles.textLink}>
                  See every photo
                </Link>
              </div>
              <GalleryGrid photos={lastNightPhotos.slice(0, lastNightPhotos.length >= 9 ? 9 : 5)} href={lastNightHref} label={`${lastEvent.title} photos`} />
            </NightBand>
          ) : null}

          {/* Visitors: photos admins chose to show everyone, and what a night is like. */}
          {showcase.length > 0 && !signedIn ? (
            <NightBand title="From recent nights" className={styles.tight}>
              <GalleryGrid photos={showcase.slice(0, showcase.length >= 9 ? 9 : 6)} href="/register" label="Photos from recent nights" />
            </NightBand>
          ) : null}
          {signedIn ? (
            <AdminModeOnly note="Visitors who aren’t signed in see these photos and the section below.">
              <NightBand title="From recent nights" className={styles.tight}>
                <div className={styles.bandHead}>
                  <EditButton section="showcase" label={showcase.length ? 'Edit these photos' : 'Add photos'} />
                </div>
                <GalleryGrid photos={showcase.slice(0, 9)} href="/register" label="Photos from recent nights" />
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
                  <NightActions className={styles.bandActions}>
                    <NightButton href="/register">Join the club</NightButton>
                  </NightActions>
                ) : null}
              </NightBand>
            );
            return signedIn ? <AdminModeOnly>{evening}</AdminModeOnly> : evening;
          })()}

          {appLinks ? (
            <NightBand
              title="Get the app"
              sub="Event chats have moved off Instagram and into the app, along with RSVPs, messages and photos from every social."
              className={styles.tight}
            >
              <NightActions>
                {home.iosAppUrl ? (
                  <NightButton href="/get-the-app/ios" variant="line">
                    Get the app for iPhone
                  </NightButton>
                ) : null}
                {home.androidAppUrl ? (
                  <NightButton href="/get-the-app/android" variant="line">
                    Get the app for Android
                  </NightButton>
                ) : null}
                <EditButton section="apps" label="Edit app links" />
              </NightActions>
              <p className={styles.note}>
                Can’t use the app? <Link href="/chat" className={styles.textLink}>Chats also work on the website.</Link>
              </p>
            </NightBand>
          ) : (
            <AdminModeOnly note="App download buttons are hidden until you add a link.">
              <NightBand className={styles.tight}>
                <EditButton section="apps" label="Add app links" />
              </NightBand>
            </AdminModeOnly>
          )}
        </main>
        <Footer />
      </div>
    </AdminModeProvider>
  );
}
