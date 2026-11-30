import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getServerSession } from 'next-auth';
import NavBar from '@/components/NavBar';
import Footer from '@/components/Footer';
import Avatar from '@/components/ui/Avatar';
import Chips from '@/components/ui/Chips';
import SearchField from '@/components/ui/SearchField';
import EmptyState from '@/components/ui/EmptyState';
import { NightSentence } from '@/components/night';
import prisma from '@/lib/prisma';
import { authOptions } from '@/lib/auth';
import { PUBLIC_MEMBER_SELECT, toPublicMember } from '@/lib/publicProfile';
import { gentsMetCounts, nightsAttendedCounts } from '@/lib/memberNights';
import { nightName } from '@/lib/tonight';
import styles from './members.module.css';
import Button from '@/components/ui/Button';
import PageShell from '@/components/ui/PageShell';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Members | Manchester Gents' };

const PAGE = 60;
const MAX = 600;
const DAY = 86_400_000;
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

// The line under a member's name on the wall.
function wallNote(member, nights, now) {
  const joined = new Date(member.memberSince);
  const age = now - joined;
  if (age < 7 * DAY) return 'New this week';
  if (age < 31 * DAY) return `Joined in ${MONTHS[joined.getMonth()]}`;
  if (nights) return plural(nights, 'night', 'nights');
  return member.isAdmin ? 'On the team' : 'No nights yet';
}

function href(params) {
  const query = new URLSearchParams(Object.entries(params).filter(([, v]) => v));
  const text = query.toString();
  return text ? `/members?${text}` : '/members';
}

// The members wall: every gent's portrait, with a gold dot on the ones you've
// been to a night with. Search by name or Instagram; filter by new members,
// gents you've met, or who's going to the next night.
export default async function MembersPage(props) {
  const searchParams = await props.searchParams;
  const session = await getServerSession(authOptions);
  if (!session?.user) redirect('/login?redirect=/members');
  const me = session.user.id;
  const now = new Date();

  const q = String(searchParams?.q || '').trim().replace(/^@/, '').slice(0, 60);
  const searching = q.length >= 2;
  const requested = Math.min(MAX, Math.max(PAGE, Number.parseInt(searchParams?.n, 10) || PAGE));

  const [total, met, next] = await Promise.all([
    prisma.user.count({ where: { isPlaceholder: false } }),
    gentsMetCounts(me, { now }),
    prisma.event.findFirst({
      where: { published: true, startTime: { gte: now } },
      orderBy: { startTime: 'asc' },
      select: { id: true, title: true }
    })
  ]);
  const show = ['new', 'met', 'next'].includes(searchParams?.show) && (searchParams.show !== 'next' || next) ? searchParams.show : 'everyone';

  const where = { isPlaceholder: false, NOT: { id: me } };
  const and = [];
  if (searching) {
    and.push({
      OR: [
        { instagramHandle: { contains: q, mode: 'insensitive' } },
        { preferredName: { contains: q, mode: 'insensitive' } },
        { firstName: { contains: q, mode: 'insensitive' } },
        { AND: [{ shareFirstName: true }, { lastName: { contains: q, mode: 'insensitive' } }] }
      ]
    });
  }
  if (show === 'new') and.push({ createdAt: { gte: new Date(now.getTime() - 30 * DAY) } });
  if (show === 'met') and.push({ id: { in: [...met.keys()] } });
  if (show === 'next') and.push({ eventsSignedUp: { some: { eventId: next.id, status: 'CONFIRMED' } } });
  if (and.length) where.AND = and;

  const found = await prisma.user.findMany({ where, take: MAX, select: PUBLIC_MEMBER_SELECT });
  const members = found
    .map((user) => toPublicMember(user))
    .sort((a, b) =>
      show === 'new'
        ? new Date(b.memberSince) - new Date(a.memberSince)
        : a.name.localeCompare(b.name, 'en-GB', { sensitivity: 'base' })
    );
  const shown = members.slice(0, requested);
  const nights = await nightsAttendedCounts(shown.map((m) => m.id), { now });

  const metCount = met.size;
  const sentence = metCount
    ? `${total} members. You’ve met ${metCount} of them.`
    : `${total} members. You’ll meet them at the nights.`;

  const chips = [
    { key: 'everyone', label: 'Everyone' },
    { key: 'new', label: 'New' },
    { key: 'met', label: 'Been to a night with you' },
    next ? { key: 'next', label: `Going to ${nightName(next.title)}` } : null
  ]
    .filter(Boolean)
    .map((chip) => ({ ...chip, href: href({ q: searching ? q : '', show: chip.key === 'everyone' ? '' : chip.key }) }));

  const empty = searching
    ? `No one matches “${q}”. Try a first name or an Instagram username.`
    : show === 'met'
      ? 'Once you’ve been to a night, the gents you met will be here.'
      : show === 'new'
        ? 'No one has joined in the last month.'
        : show === 'next'
          ? `No one else is going to ${nightName(next?.title)} yet.`
          : 'No members to show yet.';

  return (
    <PageShell>
      <NavBar />
      <main className={styles.wallPage}>
        <NightSentence size="page" sub={metCount ? 'A gold dot means you’ve been to a night together.' : 'Come to a night and the gents you meet get a gold dot here.'}>
          {sentence}
        </NightSentence>

        <div className={styles.tools}>
          <SearchField action="/members" id="q" label="Search members" placeholder="Search by name" defaultValue={q} hidden={{ show: show === 'everyone' ? '' : show }} />
          <Chips items={chips} current={show} label="Show" />
        </div>

        {searching ? (
          <p className={styles.found} role="status">
            {members.length ? `${plural(members.length, 'member matches', 'members match')} “${q}”.` : null}
          </p>
        ) : null}

        {shown.length ? (
          <ul className={styles.wall}>
            {shown.map((member) => {
              const shared = met.get(member.id);
              return (
                <li key={member.id}>
                  <Link href={`/members/${member.id}`} className={styles.member}>
                    <Avatar shape="portrait" src={member.avatarUrl} seed={member.id} className={styles.memberPortrait} />
                    <b className={styles.memberName}>
                      {member.name}
                      {shared ? (
                        <span className={styles.metDot}>
                          <span className={styles.srOnly}>, you’ve been to {plural(shared, 'night', 'nights')} together</span>
                        </span>
                      ) : null}
                    </b>
                    <span className={styles.memberNote}>{wallNote(member, nights.get(member.id) || 0, now)}</span>
                  </Link>
                </li>
              );
            })}
          </ul>
        ) : (
          <EmptyState>{empty}</EmptyState>
        )}

        {members.length > shown.length ? (
          <p className={styles.more}>
            <Button href={href({ q: searching ? q : '', show: show === 'everyone' ? '' : show, n: String(requested + PAGE) })} variant="line" size="sm" scroll={false}>
              Show more members
            </Button>
            <span>
              {shown.length} of {members.length} shown
            </span>
          </p>
        ) : null}
      </main>
      <Footer />
    </PageShell>
  );
}
