import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getServerSession } from 'next-auth';
import NavBar from '@/components/NavBar';
import Footer from '@/components/Footer';
import {
  Cover,
  CoverAside,
  CoverShelf,
  Faces,
  FaceStack,
  NightActions,
  NightBand,
  NightButton,
  NightSentence,
  NightStrip,
  NightStrips
} from '@/components/night';
import prisma from '@/lib/prisma';
import { authOptions } from '@/lib/auth';
import { coversForEvents } from '@/lib/covers';
import { PUBLIC_MEMBER_SELECT, toPublicMember } from '@/lib/publicProfile';
import { gentsMetCounts, nightPhotoCount, pastNightsWhere } from '@/lib/memberNights';
import { londonParts, nightDateLabel, nightName, nightPhase, nightSentence, nightShortDate, numberWords, venueShortName } from '@/lib/tonight';
import styles from './page.module.css';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Your evenings | Manchester Gents' };

const ACTIVE = ['CONFIRMED', 'WAITLISTED'];
const NIGHT_SELECT = {
  id: true,
  slug: true,
  title: true,
  location: true,
  startTime: true,
  capacity: true,
  chatEnabled: true,
  galleryUrl: true,
  coverImageUrl: true,
  coverFocus: true,
  featuredPhotoIds: true,
  createdAt: true
};

const capitalise = (text) => (text ? text.charAt(0).toUpperCase() + text.slice(1) : text);
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

// "Bertie", "Bertie and Sam", "Bertie, Sam and Jamal", "Bertie, Sam and 3 others".
function nameList(names, total) {
  const shown = names.slice(0, 3);
  const others = total - shown.length;
  if (others > 0) return `${shown.join(', ')} and ${plural(others, 'other', 'others')}`;
  if (shown.length < 2) return shown[0] || '';
  return `${shown.slice(0, -1).join(', ')} and ${shown[shown.length - 1]}`;
}

// The name a sentence calls you by.
function firstNameOf(user) {
  if (!user) return null;
  if (user.shareFirstName === false) return user.preferredName?.trim() || null;
  return user.preferredName?.trim() || user.firstName?.trim() || null;
}

async function getEvenings(userId) {
  const now = new Date();
  const earlier = new Date(now.getTime() - 18 * 3_600_000); // a night that started this evening
  const [me, booked, pastCount, past, met] = await Promise.all([
    prisma.user.findUnique({ where: { id: userId }, select: { firstName: true, preferredName: true, shareFirstName: true } }),
    prisma.eventSignup.findMany({
      where: { userId, status: { in: ACTIVE }, event: { startTime: { gte: earlier } } },
      select: { id: true, status: true, event: { select: NIGHT_SELECT } },
      orderBy: { event: { startTime: 'asc' } },
      take: 6
    }),
    prisma.eventSignup.count({ where: pastNightsWhere(userId, now) }),
    prisma.eventSignup.findMany({
      where: pastNightsWhere(userId, now),
      select: { event: { select: NIGHT_SELECT } },
      orderBy: { event: { startTime: 'desc' } },
      take: 12
    }),
    gentsMetCounts(userId, { now })
  ]);

  // Still to come, or on tonight.
  const upcoming = booked.filter(({ event }) => event.startTime >= now || nightPhase(event, now) === 'tonight');
  const pastNights = past.map((s) => s.event);
  const next = upcoming[0] || null;
  // The morning after: the last night you went to, while its photos are new.
  const after = !next && pastNights[0] && nightPhase(pastNights[0], now) === 'after' ? pastNights[0] : null;

  // Nothing booked: the next night still taking names.
  const open = next || after
    ? null
    : await prisma.event.findFirst({
        where: { published: true, startTime: { gte: now }, OR: [{ signupDeadline: null }, { signupDeadline: { gte: now } }] },
        orderBy: { startTime: 'asc' },
        select: { ...NIGHT_SELECT, _count: { select: { attendees: { where: { status: 'CONFIRMED' } } } } }
      });

  // Who's going to your next night (faces first, then the gents you've met).
  const going = next
    ? await prisma.eventSignup.findMany({
        where: { eventId: next.event.id, status: 'CONFIRMED', userId: { not: userId }, user: { isPlaceholder: false } },
        select: { user: { select: PUBLIC_MEMBER_SELECT } },
        orderBy: { createdAt: 'asc' },
        take: 200
      })
    : [];

  // Gents you've met, most nights together first.
  const metIds = [...met.entries()].sort((a, b) => b[1] - a[1]).slice(0, 7).map(([id]) => id);
  const metUsers = metIds.length
    ? await prisma.user.findMany({ where: { id: { in: metIds } }, select: PUBLIC_MEMBER_SELECT })
    : [];
  const byId = new Map(metUsers.map((u) => [u.id, toPublicMember(u)]));
  const metPeople = metIds
    .map((id) => byId.get(id))
    .filter(Boolean)
    .map((m) => ({ id: m.id, name: m.name, avatarUrl: m.avatarUrl, href: `/members/${m.id}`, note: plural(met.get(m.id), 'night', 'nights') }));

  const leadEvent = next?.event || after || open || null;
  const [covers, photoCounts] = await Promise.all([
    coversForEvents([leadEvent, ...upcoming.slice(1).map((s) => s.event), ...pastNights].filter(Boolean)),
    Promise.all(pastNights.map((event) => nightPhotoCount(event)))
  ]);

  return {
    now,
    firstName: firstNameOf(me),
    next,
    later: upcoming.slice(1),
    after,
    open,
    going: going.map(({ user }) => toPublicMember(user)),
    met,
    metPeople,
    pastCount,
    pastNights,
    photoCounts: new Map(pastNights.map((event, i) => [event.id, photoCounts[i]])),
    covers
  };
}

// The lead: your next night (its cover, the sentence counting down, who's
// going), or the morning after your last one, or what's open to book.
function Lead({ data }) {
  const { now, firstName, next, after, open, going, met, covers, photoCounts } = data;
  const top = <NavBar />;

  if (next) {
    const event = next.event;
    const said = nightSentence(event, now, { firstName });
    const metGoing = going.filter((m) => met.has(m.id));
    const others = metGoing.length
      ? `${nameList(metGoing.map((m) => m.name), metGoing.length)} ${metGoing.length === 1 ? 'is' : 'are'} going too.`
      : going.length
        ? `${capitalise(numberWords(going.length))} ${going.length === 1 ? 'other gent is' : 'other gents are'} going.`
        : '';
    const waiting = next.status === 'WAITLISTED';
    const faces = [...metGoing, ...going.filter((m) => !met.has(m.id))].slice(0, 4);
    return (
      <Cover
        cover={covers.get(event.id)}
        seed={event.id}
        top={top}
        style={{ minHeight: 560 }}
        aside={
          <CoverAside faces={faces.length ? <FaceStack people={faces} /> : null} title={waiting ? 'You’re on the waiting list' : 'You’re going'}>
            <Link href={`/events/${event.slug}`} className={styles.asideLink}>
              {waiting ? 'We’ll tell you if a place comes up' : 'Can’t make it? Give your place back'}
            </Link>
          </CoverAside>
        }
      >
        <NightSentence tone={said?.phase === 'tonight' ? 'gold' : 'cream'} sub={[said?.sub, others].filter(Boolean).join(' ')} className={styles.sentence}>
          {said?.sentence || `${capitalise(nightName(event.title))}.`}
        </NightSentence>
        <NightActions>
          {event.chatEnabled && !waiting ? <NightButton href={`/chat?event=${encodeURIComponent(event.id)}`}>Open the event chat</NightButton> : null}
          <NightButton href={`/events/${event.slug}`} variant={event.chatEnabled && !waiting ? 'ghost' : 'gold'}>
            See the night
          </NightButton>
        </NightActions>
      </Cover>
    );
  }

  if (after) {
    const said = nightSentence(after, now, { photoCount: photoCounts.get(after.id) ?? undefined });
    return (
      <Cover cover={covers.get(after.id)} seed={after.id} top={top} style={{ minHeight: 560 }}>
        <NightSentence sub={said?.sub}>{said?.sentence}</NightSentence>
        <NightActions>
          <NightButton href={`/events/${after.slug}/photos`}>See the photos</NightButton>
          <NightButton href="/events" variant="ghost">
            See what’s on
          </NightButton>
        </NightActions>
      </Cover>
    );
  }

  if (open) {
    const places = open.capacity ? Math.max(open.capacity - (open._count?.attendees || 0), 0) : null;
    const name = capitalise(nightName(open.title));
    const sub =
      places === null
        ? `${name} is on ${nightDateLabel(open)}.`
        : places > 0
          ? `${name} has ${plural(places, 'place', 'places')} left.`
          : `${name} is full, but the waiting list is open.`;
    return (
      <Cover cover={covers.get(open.id)} seed={open.id} top={top} style={{ minHeight: 560 }}>
        <NightSentence sub={sub}>Nothing booked yet.</NightSentence>
        <NightActions>
          <NightButton href={`/events/${open.slug}`}>See the night</NightButton>
          <NightButton href="/events" variant="ghost">
            See what’s on
          </NightButton>
        </NightActions>
      </Cover>
    );
  }

  return (
    <Cover cover={null} seed="evenings" top={top} style={{ minHeight: 480 }}>
      <NightSentence sub="The next night will be announced here first, and members hear about it before anyone else.">Nothing booked yet.</NightSentence>
      <NightActions>
        <NightButton href="/events">See what’s on</NightButton>
      </NightActions>
    </Cover>
  );
}

// Your evenings: the next night you're going to, the gents you've met, and
// every night you've been to.
export default async function DashboardPage() {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) {
    redirect(`/login?redirect=${encodeURIComponent('/dashboard')}`);
  }

  const data = await getEvenings(session.user.id);
  const { later, met, metPeople, pastCount, pastNights, photoCounts, covers } = data;
  const thisYear = londonParts(data.now)?.year;

  const shelf = pastNights.map((event) => {
    const photos = photoCounts.get(event.id);
    return {
      id: event.id,
      href: photos ? `/events/${event.slug}/photos` : `/events/${event.slug}`,
      title: event.title,
      cover: covers.get(event.id),
      left: nightShortDate(event, { year: londonParts(event.startTime)?.year !== thisYear }),
      right: photos ? plural(photos, 'photo', 'photos') : venueShortName(event.location)
    };
  });

  return (
    <div className={styles.page}>
      <main className={styles.main}>
        <Lead data={data} />

        {later.length ? (
          <NightBand title="Also on your list" sub="The other nights you’ve booked.">
            <NightStrips>
              {later.map(({ id, status, event }) => (
                <NightStrip
                  key={id}
                  title={event.title}
                  when={`${nightDateLabel(event, { year: londonParts(event.startTime)?.year !== thisYear })}${venueShortName(event.location) ? ` at ${venueShortName(event.location)}` : ''}`}
                  status={status === 'WAITLISTED' ? { title: 'On the waiting list' } : { title: 'You’re going', highlight: true }}
                  cover={covers.get(event.id)}
                  seed={event.id}
                  href={`/events/${event.slug}`}
                />
              ))}
            </NightStrips>
          </NightBand>
        ) : null}

        <NightBand
          title="Gents you’ve met"
          sub={
            met.size
              ? 'Everyone who’s been at a night with you. Tap one to see their profile or say hello.'
              : 'Once you’ve been to a night, the gents you met will be here.'
          }
        >
          {metPeople.length ? (
            <Faces people={metPeople} total={met.size} max={8} moreHref="/members?show=met" label="Gents you’ve met" />
          ) : (
            <NightButton href="/members" variant="line" size="sm">
              See the members
            </NightButton>
          )}
        </NightBand>

        <NightBand
          title="Nights you’ve been to"
          sub={
            pastCount
              ? `${capitalise(numberWords(pastCount))} since you joined.${pastCount > pastNights.length ? ` Here are the last ${numberWords(pastNights.length)}.` : ''}`
              : 'Once you’ve been to a night, it’ll be here with its photos.'
          }
          className={styles.lastBand}
        >
          {shelf.length ? (
            <CoverShelf nights={shelf} columns={6} label="Nights you’ve been to" />
          ) : (
            <NightButton href="/events" variant="line" size="sm">
              See what’s on
            </NightButton>
          )}
          {pastCount ? (
            <p className={styles.more}>
              <Link href="/events#past" className={styles.goldLink}>
                Every past night
              </Link>
            </p>
          ) : null}
        </NightBand>
      </main>
      <Footer />
    </div>
  );
}
