import Link from 'next/link';
import NavBar from '@/components/NavBar';
import Footer from '@/components/Footer';
import { Cover, NightSentence } from '@/components/night';
import prisma from '@/lib/prisma';
import { coverForEvent } from '@/lib/covers';
import { nightWhere } from './events/_lib/nights';
import styles from './not-found.module.css';
import Button, { ButtonRow } from '@/components/ui/Button';
import PageShell from '@/components/ui/PageShell';

// Any address that doesn't exist: say so, then point to the next night.
async function nextNight() {
  try {
    const event = await prisma.event.findFirst({
      where: { published: true, startTime: { gte: new Date() } },
      orderBy: { startTime: 'asc' },
      select: { id: true, slug: true, title: true, location: true, startTime: true, coverImageUrl: true, coverFocus: true, featuredPhotoIds: true }
    });
    if (!event) return null;
    return { event, cover: await coverForEvent(event).catch(() => null) };
  } catch {
    return null;
  }
}

export default async function NotFound() {
  const next = await nextNight();
  return (
    <PageShell>
      <main>
        <Cover cover={next?.cover || null} seed={next?.event.id || 'not-found'} top={<NavBar />} credit={false} className={styles.cover} style={{ zIndex: 2 }}>
          <NightSentence
            sub={
              next
                ? 'The link may be old, or the night may have moved. Here’s what’s coming up instead.'
                : 'The link may be old, or the night may have moved.'
            }
          >
            There’s no night at this address.
          </NightSentence>
          <ButtonRow>
            <Button href="/events">See what’s on</Button>
            <Button href="/" variant="ghost">
              Go to the home page
            </Button>
          </ButtonRow>
          {next ? (
            <Link href={`/events/${next.event.slug}`} className={styles.next}>
              <Cover size="thumb" cover={next.cover} seed={next.event.id} style={{ '--cover-thumb': '44px' }} />
              <span>
                <b>{next.event.title}</b>
                {nightWhere(next.event)}
              </span>
            </Link>
          ) : null}
        </Cover>
      </main>
      <Footer />
    </PageShell>
  );
}
