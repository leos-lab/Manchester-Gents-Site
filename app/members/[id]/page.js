import { getConfirmedSession, getSession } from '@/lib/session';
import { needsEmailCheck, verifyEmailHref } from '@/lib/emailCheck';
import { notFound, redirect } from 'next/navigation';
import NavBar from '@/components/NavBar';
import Footer from '@/components/Footer';
import Avatar from '@/components/ui/Avatar';
import SupporterBadge from '@/components/support/SupporterBadge';
import { Cover, CoverShelf } from '@/components/night';
import prisma from '@/lib/prisma';
import { NO_BLOCKS, blocksBetween } from '@/lib/memberBlocks';
import { isOnApp, notOnAppLine } from '@/lib/onApp';
import { coversForEvents } from '@/lib/covers';
import { shownSupporterIds } from '@/lib/support/members';
import { PUBLIC_MEMBER_SELECT, toPublicMember, eventsAttendedWhere } from '@/lib/publicProfile';
import { londonParts, nightName, nightShortDate, numberWords, venueShortName } from '@/lib/tonight';
import styles from '../members.module.css';
import Button from '@/components/ui/Button';
import TextLink from '@/components/ui/TextLink';
import SectionHeading from '@/components/ui/SectionHeading';
import PageShell from '@/components/ui/PageShell';
import ReportButton from '@/components/ui/ReportButton';
import BlockMember from '@/components/BlockMember';
import { SEEN_BY_MEMBERS } from '@/lib/under18';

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
  featuredPhotoIds: true,
  isTest: true
};

const nights = (n) => `${numberWords(n)} ${n === 1 ? 'night' : 'nights'}`;

export async function generateMetadata(props) {
  const params = await props.params;
  // Names are for members: the title goes out even when the page redirects.
  if (!(await getConfirmedSession())?.user) return { title: 'Member | Manchester Gents' };
  const user = await prisma.user
    .findFirst({ where: { id: params.id, ...SEEN_BY_MEMBERS }, select: PUBLIC_MEMBER_SELECT })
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
  const session = await getSession();
  if (!session?.user) redirect(`/login?redirect=${encodeURIComponent(`/members/${params.id}`)}`);
  if (needsEmailCheck(session.user)) redirect(verifyEmailHref(`/members/${params.id}`));

  const user = await prisma.user.findFirst({ where: { id: params.id, ...SEEN_BY_MEMBERS }, select: PUBLIC_MEMBER_SELECT });
  if (!user) notFound();

  const me = session.user.id;
  const isMe = user.id === me;
  const now = new Date();
  const both = [
    { attendees: { some: { userId: user.id, status: 'CONFIRMED' } } },
    { attendees: { some: { userId: me, status: 'CONFIRMED' } } }
  ];

  const [eventsAttended, blocks, onApp, sharedCount, shared, upcoming, supporters] = await Promise.all([
    prisma.eventSignup.count({ where: eventsAttendedWhere(user.id) }),
    isMe ? NO_BLOCKS : blocksBetween(prisma, me, user.id),
    isMe || isOnApp(prisma, user.id),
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
        }),
    shownSupporterIds([user.id])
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

  // The band's cover: the last real night you were both at (never a test night).
  const last = shared.find((event) => !event.isTest);
  const bandCover = last ? covers.get(last.id) : null;
  const credit = last ? `Cover: ${nightName(last.title)}, the last night you were both at` : false;
  const thisYear = londonParts(now)?.year;

  // "7 Nov" this year, "25 Oct 2025" otherwise (the same rule on every shelf).
  const years = (event) => londonParts(event.startTime)?.year !== thisYear;
  const shelf = [
    ...upcoming.map((event) => ({
      id: event.id,
      href: `/events/${event.slug}`,
      title: event.title,
      cover: covers.get(event.id),
      left: nightShortDate(event, { year: years(event) }),
      right: 'Both going',
      highlight: true,
      soon: true
    })),
    ...shared.map((event) => ({
      id: event.id,
      href: `/events/${event.slug}`,
      title: event.title,
      cover: covers.get(event.id),
      left: nightShortDate(event, { year: years(event) }),
      right: venueShortName(event.location)
    }))
  ].slice(0, 10);

  return (
    <PageShell>
      <Cover size="band" cover={bandCover} seed={last?.id ?? member.id} top={<NavBar />} credit={credit} as="div" className={styles.band} />
      <main className={styles.profile}>
        <div className={styles.portraitColumn}>
          <Avatar shape="portrait" src={member.avatarUrl} name={member.name} alt={`${member.name}’s photo`} priority />
        </div>
        <div className={styles.details}>
          <div className={styles.nameLine}>
            <h1 className={styles.name}>{member.name}</h1>
            {supporters.has(member.id) ? <SupporterBadge withWord /> : null}
          </div>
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
            <Button href="/profile">Edit your profile</Button>
          ) : blocks.any ? null : onApp ? (
            <Button href={`/chat?dm=${encodeURIComponent(member.id)}`} className={styles.message}>
              Message {member.name}
            </Button>
          ) : (
            <p className={styles.meta}>{notOnAppLine(member.name)}</p>
          )}
          {/* Not when they've blocked you: that's never said. Always there, as
              a screen reader only says what changes in it. */}
          <div role="status">{blocks.byMe ? <p className={styles.blocked}>You’ve blocked {member.name}.</p> : null}</div>
          {!isMe ? (
            <div className={styles.report}>
              <ReportButton kind="member" targetId={member.id} picture={member.avatarUrl} what={member.name} />
              <BlockMember me={me} userId={member.id} name={member.name} blocked={blocks.byMe} />
            </div>
          ) : null}

          {!isMe ? (
            <section className={styles.together} aria-labelledby="nights-together">
              <SectionHeading id="nights-together">
                Nights together
              </SectionHeading>
              <p className={styles.togetherLine}>{togetherLine(member.name, sharedCount, upcoming)}</p>
              {shelf.length ? (
                <CoverShelf nights={shelf} columns={5} label={`Nights you and ${member.name} have been to`} />
              ) : (
                <p className={styles.togetherLine}>
                  <TextLink tone="inline" href="/events">
                    See what’s on
                  </TextLink>
                </p>
              )}
            </section>
          ) : null}
        </div>
      </main>
      <Footer />
    </PageShell>
  );
}
