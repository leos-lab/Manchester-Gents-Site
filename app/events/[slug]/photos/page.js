import NavBar from '@/components/NavBar';
import Footer from '@/components/Footer';
import prisma from '@/lib/prisma';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { notFound, redirect } from 'next/navigation';
import EventPhotosClient from './EventPhotosClient';
import styles from './page.module.css';
import { getPinstripeEventSlug, PINSTRIPE_SITE_SLUG } from '@/lib/pinstripe';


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
    event.photosOgSubtitle || event.description || 'Photos from a Manchester Gents event at The Lodge.';

  return {
    title,
    description,
    openGraph: {
      title,
      description,
      images: [`/events/${params.slug}/opengraph-image`]
    },
    twitter: {
      card: 'summary_large_image',
      title,
      description,
      images: [`/events/${params.slug}/opengraph-image`]
    }
  };
}

export default async function EventPhotosPage(props) {
  const params = await props.params;
  const session = await getServerSession(authOptions);
  if (!session?.user) {
    redirect(`/login?redirect=${encodeURIComponent(`/events/${params.slug}/photos`)}`);
  }

  const event = await getEvent(params.slug);

  if (!event || !event.published) {
    notFound();
  }

  return (
    <div className={styles.pageShell}>
      <NavBar />
      <main className={styles.photosMain}>
        <EventPhotosClient
          apiBase={getPinstripeApiBase()}
          siteSlug={PINSTRIPE_SITE_SLUG}
          eventSlug={getPinstripeEventSlug(event)}
          eventId={event.id}
          eventTitle={event.title}
          eventDate={event.startTime?.toISOString() || ''}
          eventPageHref={`/events/${event.slug}`}
        />
      </main>
      <Footer />
    </div>
  );
}
