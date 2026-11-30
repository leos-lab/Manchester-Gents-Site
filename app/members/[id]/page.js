import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { getServerSession } from 'next-auth';
import NavBar from '@/components/NavBar';
import Footer from '@/components/Footer';
import Portrait from '@/components/ui/Portrait';
import { Cover, CoverShelf, NightButton } from '@/components/night';
import prisma from '@/lib/prisma';
import { authOptions } from '@/lib/auth';
import { coversForEvents } from '@/lib/covers';
import { PUBLIC_MEMBER_SELECT, toPublicMember, eventsAttendedWhere } from '@/lib/publicProfile';
import { londonParts, nightName, nightShortDate, numberWords, venueShortName } from '@/lib/tonight';
import styles from '../members.module.css';

export const dynamic = 'force-dynamic';

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const NIGHT_SELECT = {
  id: true,
  slug: true,
  title: true,
  location: true,
  startTime: true,
  coverImageUrl: true,
  coverFocus: true,
  featuredPhotoIds: true
};

const nights = (n) => `${numberWords(n)} ${n === 1 ? 'night' : 'nights'}`;

export async function generateMetadata(props) {
  const params = await props.params;
  const user = await prisma.user
    .findFirst({ where: { id: params.id, isPlaceholder: false }, select: PUBLIC_MEMBER_SELECT })
    .catch(() => null);
  return { title: user ? `${toPublicMember(user).name} | Manchester Gents` : 'Member | Manchester Gents' };
}

// "Nights together": the sentence above the shelf.
function togetherLine(name, count, upcoming) {
  const going = upcoming[0] ? `you’re both going to ${nightName(upcoming[0].title)}` : null;
  if (count && going) return `You and ${name} have been to ${nights(count)} together, and ${going}.`;
  if (count) return `You and ${name} have been to ${nights(count)} together.`;
  if (going) return `You haven’t been to a night together yet, but ${going}.`;
  return `You and ${name} haven’t been to a night together yet.`;
}

// A member's profile (members only): portrait, name, bio, Instagram and a
// message button, then the nights you've both been to. The cover band is the
// last night you shared. Only public fields (lib/publicProfile.js).
export default async function MemberPage(props) {
  const params = await props.params;
  const session = await getServerSession(authOptions);
  if (!session?.user) redirect(`/login?redirect=${encodeURIComponent(`/members/${params.id}`)}`);

  const user = await prisma.user.findFirst({ where: { id: params.id, isPlaceholder: false }, select: PUBLIC_MEMBER_SELECT });
  if (!user) notFound();

  const me = session.user.id;
  const isMe = user.id === me;
  const now = new Date();
  const both = [
    { attendees: { some: { userId: user.id, status: 'CONFIRMED' } } },
    { attendees: { some: { userId: me, status: 'CONFIRMED' } } }
  ];

  const [eventsAttended, block, sharedCount, shared, upcoming] = await Promise.all([
    prisma.eventSignup.count({ where: eventsAttendedWhere(user.id) }),
    isMe
      ? null
      : prisma.userBlock.findFirst({
          where: {
            OR: [
              { blockerId: me, blockedId: user.id },
              { blockerId: user.id, blockedId: me }
            ]
          },
          select: { blockerId: true }
        }),
    isMe ? 0 : prisma.event.count({ where: { published: true, startTime: { lt: now }, AND: both } }),
    // Nights you've both been to, newest first.
    isMe
      ? []
      : prisma.event.findMany({
          where: { published: true, startTime: { lt: now }, AND: both },
          orderBy: { startTime: 'desc' },
          take: 9,
          select: NIGHT_SELECT
        }),
    // Nights you're both going to.
    isMe
      ? []
      : prisma.event.findMany({
          where: { published: true, startTime: { gte: now }, AND: both },
          orderBy: { startTime: 'asc' },
          take: 3,
          select: NIGHT_SELECT
        })
  ]);

  const covers = await coversForEvents([...upcoming, ...shared]);
  const member = toPublicMember(user, { eventsAttended });
  const joined = londonParts(member.memberSince);
  const since = joined ? `${MONTHS[joined.month - 1]} ${joined.year}` : null;
  const meta = [
    since ? `A member since ${since}` : 'A member',
    eventsAttended ? `, and ${nights(eventsAttended)} so far.` : '.',
    member.isAdmin ? ' One of the organisers.' : ''
  ].join('');

  const last = shared[0];
  const bandCover = last ? covers.get(last.id) : null;
  const credit = last ? `Cover: ${nightName(last.title)}, the last night you were both at` : false;
  const thisYear = londonParts(now)?.year;

  const shelf = [
    ...upcoming.map((event) => ({
      id: event.id,
      href: `/events/${event.slug}`,
      title: event.title,
      cover: covers.get(event.id),
      left: nightShortDate(event),
      right: 'Both going',
      highlight: true,
      soon: true
    })),
    ...shared.map((event) => ({
      id: event.id,
      href: `/events/${event.slug}`,
      title: event.title,
      cover: covers.get(event.id),
      left: nightShortDate(event, { year: londonParts(event.startTime)?.year !== thisYear }),
      right: venueShortName(event.location)
    }))
  ].slice(0, 10);

  return (
    <div className={styles.page}>
      <Cover size="band" cover={bandCover} seed={last?.id ?? member.id} top={<NavBar />} credit={credit} as="div" className={styles.band} />
      <main className={styles.profile}>
        <div className={styles.portraitColumn}>
          <Portrait src={member.avatarUrl} seed={member.id} alt={`${member.name}’s photo`} priority />
        </div>
        <div className={styles.details}>
          <h1 className={styles.name}>{member.name}</h1>
          <p className={styles.meta}>{meta}</p>
          {member.bio ? <p className={styles.bio}>{member.bio}</p> : null}
          {member.instagram ? (
            <p className={styles.instagram}>
              On Instagram as{' '}
              <a href={member.instagram.url} target="_blank" rel="noopener noreferrer">
                @{member.instagram.handle}
              </a>
            </p>
          ) : null}

          {isMe ? (
            <NightButton href="/profile">Edit your profile</NightButton>
          ) : !block ? (
            <NightButton href={`/chat?dm=${encodeURIComponent(member.id)}`} className={styles.message}>
              Message {member.name}
            </NightButton>
          ) : null}
          {block?.blockerId === me ? <p className={styles.blocked}>You’ve blocked {member.name}. You can unblock them in the app.</p> : null}

          {!isMe ? (
            <section className={styles.together} aria-labelledby="nights-together">
              <h2 id="nights-together" className={styles.togetherTitle}>
                Nights together
              </h2>
              <p className={styles.togetherLine}>{togetherLine(member.name, sharedCount, upcoming)}</p>
              {shelf.length ? (
                <CoverShelf nights={shelf} columns={5} label={`Nights you and ${member.name} have been to`} />
              ) : (
                <p className={styles.togetherLine}>
                  <Link href="/events" className={styles.goldLink}>
                    See what’s on
                  </Link>
                </p>
              )}
            </section>
          ) : null}
        </div>
      </main>
      <Footer />
    </div>
  );
}
