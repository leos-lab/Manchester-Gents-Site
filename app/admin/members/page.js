import prisma from '@/lib/prisma';
import PageHeader from '@/components/ui/PageHeader';
import SearchField from '@/components/ui/SearchField';
import Chips from '@/components/ui/Chips';
import Table from '@/components/ui/Table';
import PersonLine from '@/components/ui/PersonLine';
import EmptyState from '@/components/ui/EmptyState';
import PlaceholderForm from '@/components/admin/PlaceholderForm';
import { personFor, PERSON_SELECT, agreedToLatest } from '@/lib/adminData';
import { getPhotoNoticeConfig } from '@/lib/photoNoticeConfig';
import { isNewMember } from '@/lib/memberCounts';
import { shortDate, countWords } from '@/lib/adminTime';
import a from '@/components/admin/admin.module.css';
import styles from './page.module.css';
import { requireAdminPage } from '@/lib/adminPage';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Members | Manchester Gents admin' };

const SHOWS = [
  ['everyone', 'Everyone'],
  ['new', 'New this week'],
  ['app', 'Waiting for app access'],
  ['approved', 'Approved for the app'],
  ['notice', 'Hasn’t agreed to the latest notice'],
  ['placeholders', 'Not signed up yet'],
  ['banned', 'Banned from chat'],
  ['admins', 'Admins']
];
const SORTS = [
  ['newest', 'Newest first'],
  ['name', 'By name'],
  ['nights', 'By nights with us']
];
const PLATFORM = { IOS: 'iPhone', ANDROID: 'Android' };

export default async function AdminMembersPage(props) {
  await requireAdminPage();
  const searchParams = await props.searchParams;
  const show = SHOWS.some(([k]) => k === searchParams?.show) ? searchParams.show : 'everyone';
  const sort = SORTS.some(([k]) => k === searchParams?.sort) ? searchParams.sort : 'newest';
  const q = typeof searchParams?.q === 'string' ? searchParams.q.trim() : '';
  const now = new Date();

  const [users, notice] = await Promise.all([
    prisma.user.findMany({
      orderBy: { createdAt: 'desc' },
      select: {
        ...PERSON_SELECT,
        email: true,
        role: true,
        isPlaceholder: true,
        createdAt: true,
        chatBannedAt: true,
        betaApprovedAt: true,
        photoNoticeAgreedAt: true,
        betaRequests: { where: { status: 'PENDING' }, select: { platform: true }, take: 1 },
        _count: { select: { eventsSignedUp: { where: { status: 'CONFIRMED', event: { startTime: { lt: now } } } }, pushTokens: true } }
      }
    }),
    getPhotoNoticeConfig()
  ]);

  const members = users.map((u) => {
    const person = personFor(u);
    const agreed = agreedToLatest(u.photoNoticeAgreedAt, notice.updatedAt);
    const pending = u.betaRequests[0]?.platform || null;
    return {
      ...person,
      user: u,
      isNew: isNewMember(u, now),
      agreed,
      pending,
      nights: u._count.eventsSignedUp
    };
  });

  const counts = {
    members: members.filter((m) => !m.user.isPlaceholder).length,
    placeholders: members.filter((m) => m.user.isPlaceholder).length,
    newThisWeek: members.filter((m) => m.isNew).length,
    waiting: members.filter((m) => m.pending).length
  };

  const needle = q.toLowerCase().replace(/^@/, '');
  let list = members.filter((m) => {
    const u = m.user;
    if (show === 'new' && !m.isNew) return false;
    if (show === 'app' && !m.pending) return false;
    if (show === 'approved' && !u.betaApprovedAt) return false;
    if (show === 'notice' && (u.isPlaceholder || m.agreed)) return false;
    if (show === 'placeholders' && !u.isPlaceholder) return false;
    if (show === 'banned' && !u.chatBannedAt) return false;
    if (show === 'admins' && u.role !== 'ADMIN') return false;
    if (needle && !`${m.name} ${u.instagramHandle || ''} ${u.isPlaceholder ? '' : u.email}`.toLowerCase().includes(needle)) return false;
    return true;
  });
  if (sort === 'name') list = [...list].sort((x, y) => x.name.localeCompare(y.name));
  if (sort === 'nights') list = [...list].sort((x, y) => y.nights - x.nights);

  const href = (params) => {
    const p = new URLSearchParams();
    const next = { show, sort, q, ...params };
    if (next.show !== 'everyone') p.set('show', next.show);
    if (next.sort !== 'newest') p.set('sort', next.sort);
    if (next.q) p.set('q', next.q);
    const s = p.toString();
    return `/admin/members${s ? `?${s}` : ''}`;
  };

  const lead = `${counts.members} members, and ${counts.placeholders} ${counts.placeholders === 1 ? 'profile' : 'profiles'} we added for people not signed up yet.${
    counts.newThisWeek || counts.waiting
      ? ` ${[
          counts.newThisWeek ? `${countWords(counts.newThisWeek, { capital: true })} joined this week` : null,
          counts.waiting ? `${countWords(counts.waiting, { capital: !counts.newThisWeek })} ${counts.waiting === 1 ? 'is' : 'are'} waiting for app access` : null
        ]
          .filter(Boolean)
          .join('; ')}.`
      : ''
  }`;

  return (
    <div className={styles.page}>
      <PageHeader title="Members" lead={lead} actions={<PlaceholderForm />} />
      <div className={a.toolbar}>
        <SearchField
          action="/admin/members"
          label="Search by name, @handle or email"
          placeholder="Name, @handle or email"
          defaultValue={q}
          hidden={{ show: show !== 'everyone' ? show : '', sort: sort !== 'newest' ? sort : '' }}
        />
        <Chips label="Show" current={show} items={SHOWS.map(([key, label]) => ({ key, label, href: href({ show: key }) }))} />
      </div>
      <p className={styles.sortby}>
        {SORTS.map(([key, label], i) => (
          <span key={key}>
            {i ? (i === SORTS.length - 1 ? ' or ' : ', ') : ''}
            {key === sort ? (
              <b>{label}</b>
            ) : (
              <a href={href({ sort: key })} className={styles.sortLink}>
                {label.toLowerCase()}
              </a>
            )}
          </span>
        ))}
      </p>
      {list.length === 0 ? (
        <EmptyState>{q ? `Nobody matches “${q}”.` : show === 'app' ? 'Nobody is waiting for app access.' : 'Nobody here.'}</EmptyState>
      ) : (
        <Table
          label="Members"
          columns={[
            { label: 'Member', width: '27%' },
            { label: 'Joined', width: '15%' },
            { label: 'Nights', width: '8%' },
            { label: 'Photography notice', width: '24%' },
            { label: 'App' }
          ]}
        >
          {list.map((m) => {
            const u = m.user;
            const app = u.isPlaceholder
              ? 'Not signed up'
              : m.pending
                ? `Asked for ${PLATFORM[m.pending]} access`
                : u._count.pushTokens
                  ? 'Uses the app'
                  : u.betaApprovedAt
                    ? 'Approved for the app'
                    : 'Website only';
            const notes = [
              !u.isPlaceholder && !u.profilePhotoUrl ? 'No reference photo yet' : null,
              u.chatBannedAt ? `Banned from chat since ${shortDate(u.chatBannedAt, now)}` : null,
              u.role === 'ADMIN' ? 'Admin' : null
            ].filter(Boolean);
            return (
              <tr key={u.id}>
                <td>
                  <PersonLine name={m.name} line={m.handle ? `@${m.handle}` : null} src={m.face} seed={u.id} href={m.href} />
                </td>
                <td data-label="Joined">{u.isPlaceholder ? 'Added from Instagram' : shortDate(u.createdAt, now)}</td>
                <td data-label="Nights">{m.nights || 'None'}</td>
                <td data-label="Photography notice">
                  {u.isPlaceholder ? (
                    <span className={a.dimText}>Not signed up yet</span>
                  ) : m.agreed ? (
                    `Agreed ${shortDate(u.photoNoticeAgreedAt, now)}`
                  ) : (
                    <span className={styles.attention}>Hasn’t agreed to the latest notice</span>
                  )}
                </td>
                <td data-label="App">
                  {app}
                  {notes.map((n) => (
                    <span key={n} className={styles.note}>
                      {n}
                    </span>
                  ))}
                </td>
              </tr>
            );
          })}
        </Table>
      )}
      {list.length ? (
        <p className={a.more}>
          Showing {list.length} of {members.length}
        </p>
      ) : null}
    </div>
  );
}
