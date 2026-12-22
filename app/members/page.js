import { getSession } from '@/lib/session';
import { needsEmailCheck, verifyEmailHref } from '@/lib/emailCheck';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import NavBar from '@/components/NavBar';
import Footer from '@/components/Footer';
import Avatar from '@/components/ui/Avatar';
import SupporterBadge from '@/components/support/SupporterBadge';
import Chips from '@/components/ui/Chips';
import MembersSearch from './MembersSearch';
import EmptyState from '@/components/ui/EmptyState';
import { NightSentence } from '@/components/night';
import prisma from '@/lib/prisma';
import { PUBLIC_MEMBER_SELECT, toPublicMember } from '@/lib/publicProfile';
import { gentsMetCounts, nightsAttendedCounts } from '@/lib/memberNights';
import { nightName } from '@/lib/tonight';
import { DAY, NEW_WINDOW_DAYS, sortWall, wallNames, wallNote } from '@/lib/memberWall';
import { memberSearch } from '@/lib/memberSearch';
import { REAL_NIGHT } from '@/lib/testNights';
import { shownSupporterIds } from '@/lib/support/members';
import styles from './members.module.css';
import Button from '@/components/ui/Button';
import PageShell from '@/components/ui/PageShell';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Members | Manchester Gents' };

const PAGE = 60;
const MAX = 600;

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

function href(params) {
  const query = new URLSearchParams(Object.entries(params).filter(([, v]) => v));
  const text = query.toString();
  return text ? `/members?${text}` : '/members';
}

// The members wall: every gent's portrait, and under the ones you've been to
// a night with, how many nights you've shared. Search by name or Instagram; filter by new members,
// gents you've met, or who's going to the next night.
export default async function MembersPage(props) {
  const searchParams = await props.searchParams;
  const session = await getSession();
  if (!session?.user) redirect('/login?redirect=/members');
  if (needsEmailCheck(session.user)) redirect(verifyEmailHref('/members'));
  const me = session.user.id;
  const now = new Date();

  const q = String(searchParams?.q || '').trim().replace(/^@/, '').slice(0, 60);
  const searching = q.length >= 2;
  const requested = Math.min(MAX, Math.max(PAGE, Number.parseInt(searchParams?.n, 10) || PAGE));

  const [total, met, next] = await Promise.all([
    // The others: the wall never shows you, so its count doesn't either.
    prisma.user.count({ where: { isPlaceholder: false, NOT: { id: me } } }),
    gentsMetCounts(me, { now }),
    prisma.event.findFirst({
      where: { published: true, ...REAL_NIGHT, startTime: { gte: now } },
      orderBy: { startTime: 'asc' },
      select: { id: true, title: true }
    })
  ]);
  const show = ['new', 'met', 'next'].includes(searchParams?.show) && (searchParams.show !== 'next' || next) ? searchParams.show : 'everyone';

  const where = { isPlaceholder: false, NOT: { id: me } };
  const and = [];
  if (searching) and.push(...memberSearch(q));
  if (show === 'new') and.push({ createdAt: { gte: new Date(now.getTime() - NEW_WINDOW_DAYS * DAY) } });
  if (show === 'met') and.push({ id: { in: [...met.keys()] } });
  if (show === 'next') and.push({ eventsSignedUp: { some: { eventId: next.id, status: 'CONFIRMED' } } });
  if (and.length) where.AND = and;

  const found = await prisma.user.findMany({ where, take: MAX, select: PUBLIC_MEMBER_SELECT });
  const everyone = found.map((user) => toPublicMember(user));
  // Each tile's name (all different) and the order by it.
  const names = wallNames(everyone);
  const members = sortWall(everyone, show, names);
  const shown = members.slice(0, requested);
  const shownIds = shown.map((m) => m.id);
  const [nights, supporters] = await Promise.all([nightsAttendedCounts(shownIds, { now }), shownSupporterIds(shownIds)]);

  const metCount = met.size;
  const sentence = metCount
    ? `${total} other members. You’ve met ${metCount} of them.`
    : `${total} other members. You’ll meet them at the nights.`;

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
        <NightSentence size="page" sub={metCount ? 'Under each name: how many nights you’ve been to together.' : 'Come to a night, and the gents you meet will say so here.'}>
          {sentence}
        </NightSentence>

        <div className={styles.tools}>
          <MembersSearch q={q} show={show === 'everyone' ? '' : show} />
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
              const name = names.get(member.id) || member.name;
              return (
                <li key={member.id}>
                  <Link href={`/members/${member.id}`} className={styles.member}>
                    <Avatar shape="portrait" src={member.avatarUrl} name={name} className={styles.memberPortrait} />
                    <span className={styles.nameRow}>
                      <b className={name.startsWith('@') ? `${styles.memberName} ${styles.memberHandle}` : styles.memberName} title={name}>
                        {name}
                      </b>
                      {supporters.has(member.id) ? <SupporterBadge /> : null}
                    </span>
                    <span className={shared ? `${styles.memberNote} ${styles.metNote}` : styles.memberNote}>
                      {shared ? `${plural(shared, 'night', 'nights')} together` : wallNote(member, nights.get(member.id) || 0, now)}
                    </span>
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
