import Link from 'next/link';
import NavBar from '@/components/NavBar';
import Footer from '@/components/Footer';
import { Cover, NightSentence } from '@/components/night';
import prisma from '@/lib/prisma';
import { coverForEvent } from '@/lib/covers';
import { REAL_NIGHT } from '@/lib/testNights';
import { nightWhere } from '@/app/events/_lib/nights';
import styles from '@/app/not-found.module.css';
import Button, { ButtonRow } from '@/components/ui/Button';
import PageShell from '@/components/ui/PageShell';

// A page that doesn't exist: say so, then point to the next night. The root
// not-found page says there's nothing at the address; a night's own address
// (app/events/[slug]/not-found.js) says there's no night there.
async function nextNight() {
  try {
    const event = await prisma.event.findFirst({
      where: { published: true, ...REAL_NIGHT, startTime: { gte: new Date() } },
      orderBy: { startTime: 'asc' },
      select: { id: true, slug: true, title: true, location: true, startTime: true, coverImageUrl: true, coverFocus: true, featuredPhotoIds: true }
    });
    if (!event) return null;
    return { event, cover: await coverForEvent(event).catch(() => null) };
  } catch {
    return null;
  }
}

export default async function NotFoundView({ night = false }) {
  const next = await nextNight();
  return (
    <PageShell>
      <main>
        <Cover cover={next?.cover || null} seed={next?.event.id || 'not-found'} top={<NavBar />} credit={false} className={styles.cover} style={{ zIndex: 2 }}>
          <NightSentence
            sub={
              next
                ? `The link may be old, or the ${night ? 'night' : 'page'} may have moved. Here’s what’s coming up instead.`
                : `The link may be old, or the ${night ? 'night' : 'page'} may have moved.`
            }
          >
            {night ? 'There’s no night at this address.' : 'There’s nothing at this address.'}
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
