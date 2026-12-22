import { getSession } from '@/lib/session';
import { needsEmailCheck, verifyEmailHref } from '@/lib/emailCheck';
import NavBar from '@/components/NavBar';
import Footer from '@/components/Footer';
import prisma from '@/lib/prisma';
import { notFound, redirect } from 'next/navigation';
import { Cover, NightSentence } from '@/components/night';
import { coverForEvent } from '@/lib/covers';
import { londonParts } from '@/lib/tonight';
import { shareCardImage } from '@/lib/shareCard';
import EventPhotosClient from './EventPhotosClient';
import styles from './page.module.css';
import { getPinstripeEventSlug, PINSTRIPE_SITE_SLUG } from '@/lib/pinstripe';
import { ensureGallery } from '@/lib/pinstripeMedia';
import { galleryPass } from '@/lib/galleryPass';
import { nightWhere } from '../../_lib/nights';
import PageShell from '@/components/ui/PageShell';


function getPinstripeApiBase() {
  return (process.env.NEXT_PUBLIC_PINSTRIPE_API_URL || '').replace(/\/+$/, '');
}

async function getEvent(slug) {
  return prisma.event.findUnique({
    where: { slug },
    select: {
      slug: true,
      id: true,
      title: true,
      description: true,
      startTime: true,
      galleryUrl: true,
      location: true,
      coverImageUrl: true,
      coverFocus: true,
      featuredPhotoIds: true,
      photosOgTitle: true,
      photosOgSubtitle: true,
      published: true
    }
  });
}

export async function generateMetadata(props) {
  const params = await props.params;
  const event = await getEvent(params.slug);

  if (!event || !event.published) {
    return { title: 'Gallery not found | Manchester Gents' };
  }

  const title = event.photosOgTitle || `${event.title} photos | Manchester Gents`;
  const description =
    event.photosOgSubtitle || event.description || 'Photos from a Manchester Gents night.';

  return {
    title,
    description,
    openGraph: {
      title,
      description,
      images: [shareCardImage(params.slug, title)]
    },
    twitter: {
      card: 'summary_large_image',
      title,
      description,
      images: [shareCardImage(params.slug, title)]
    }
  };
}

export default async function EventPhotosPage(props) {
  const params = await props.params;
  const session = await getSession();
  if (!session?.user) {
    redirect(`/login?redirect=${encodeURIComponent(`/events/${params.slug}/photos`)}`);
  }
  if (needsEmailCheck(session.user)) redirect(verifyEmailHref(`/events/${params.slug}/photos`));

  const event = await getEvent(params.slug);

  if (!event || !event.published) {
    notFound();
  }

  // Signed in (above), so the cover may come from the night's featured photos.
  const [cover] = await Promise.all([
    coverForEvent(event, { fetchFeatured: true }),
    ensureGallery(getPinstripeEventSlug(event), { title: event.title, date: event.startTime })
  ]);
  const credit = cover?.source === 'featured' ? 'Cover chosen from this night’s photos' : undefined;
  const now = new Date();
  const when = nightWhere(event, now);
  const ahead = (londonParts(event.startTime)?.dayNumber ?? 0) - (londonParts(now)?.dayNumber ?? 0);

  return (
    <PageShell>
      <Cover cover={cover} seed={event.id} size="short" top={<NavBar />} credit={credit} style={{ zIndex: 2 }} className={styles.cover}>
        <NightSentence size="page" tone="gold" sub={`${when}. ${ahead > 0 ? 'Photos go up here after the night, for members only.' : 'For members only.'}`}>
          {event.title}
        </NightSentence>
      </Cover>
      <main className={styles.photosMain}>
        <EventPhotosClient
          apiBase={getPinstripeApiBase()}
          siteSlug={PINSTRIPE_SITE_SLUG}
          eventSlug={getPinstripeEventSlug(event)}
          pass={galleryPass(getPinstripeEventSlug(event), { upload: true })}
          eventId={event.id}
          eventTitle={event.title}
          eventDate={event.startTime?.toISOString() || ''}
          eventPageHref={`/events/${event.slug}`}
          hideTitle
        />
      </main>
      <Footer />
    </PageShell>
  );
}
