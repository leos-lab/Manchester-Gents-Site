import { notFound } from 'next/navigation';
import prisma from '@/lib/prisma';
import EmptyState from '@/components/ui/EmptyState';
import Chips from '@/components/ui/Chips';
import Meter from '@/components/ui/Meter';
import PageHeader from '@/components/ui/PageHeader';
import PersonLine from '@/components/ui/PersonLine';
import Table from '@/components/ui/Table';
import Tabs from '@/components/ui/Tabs';
import ChooseTesters from '@/components/admin/ChooseTesters';
import FeedbackStatus from '@/components/admin/FeedbackStatus';
import { GoogleAdded, SendInvitation, TakeBack } from '@/components/admin/TesterActions';
import a from '@/components/admin/admin.module.css';
import { GOOGLE_WAITING, PERSON_SELECT, personFor } from '@/lib/adminData';
import { requireAdminPage } from '@/lib/adminPage';
import { ago, shortDate } from '@/lib/adminTime';
import { isTestSite } from '@/lib/siteStage';
import { FEEDBACK_STATUSES, TASKS, currentTicks, kindLabel, taskTitle } from '@/lib/testerTasks';
import styles from './page.module.css';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Beta testers | Manchester Gents admin' };

const TABS = ['choose', 'selected', 'feedback'];

const access = (user, now) => {
  if (user.betaTester?.invitedAt) return `Invited ${shortDate(user.betaTester.invitedAt, now)}`;
  if (user.role === 'ADMIN') return 'Organiser';
  return user.betaApprovedAt ? 'Has app access' : 'No app access yet';
};

async function Choose({ now }) {
  const users = await prisma.user.findMany({
    where: { isPlaceholder: false },
    orderBy: { createdAt: 'desc' },
    select: { ...PERSON_SELECT, email: true, role: true, betaApprovedAt: true, betaTester: { select: { invitedAt: true } } }
  });
  const people = users
    .map((u) => {
      const { id, name, handle, face } = personFor(u);
      return { id, name, handle, face, search: `${name} ${handle || ''} ${u.email}`.toLowerCase(), state: access(u, now), invited: Boolean(u.betaTester?.invitedAt) };
    })
    .sort((x, y) => x.name.localeCompare(y.name, 'en-GB'));
  return <ChooseTesters people={people} />;
}

async function Selected({ now }) {
  const [users, invited] = await Promise.all([
    prisma.user.findMany({
      where: { isPlaceholder: false, OR: [{ betaTester: { isNot: null } }, { betaApprovedAt: { not: null }, role: 'MEMBER' }] },
      select: {
        ...PERSON_SELECT,
        role: true,
        betaApprovedAt: true,
        betaTester: true,
        betaTicks: { select: { task: true } },
        pushTokens: { select: { platform: true }, orderBy: { updatedAt: 'desc' }, take: 1 }
      }
    }),
    prisma.betaTester.findMany({ where: { userId: null }, orderBy: { createdAt: 'desc' } })
  ]);
  // Taken off since: their ticks are kept, but they're no longer a tester.
  const testers = users
    .filter((u) => u.role === 'ADMIN' || u.betaApprovedAt)
    .map((u) => ({ ...u, person: personFor(u), done: currentTicks(u.betaTicks.map((t) => t.task)).length }))
    .sort((x, y) => (y.betaTester?.lastSeenAt || 0) - (x.betaTester?.lastSeenAt || 0) || x.person.name.localeCompare(y.person.name, 'en-GB'));
  if (!testers.length && !invited.length) return <EmptyState>Nobody’s been selected yet. Choose some testers first.</EmptyState>;

  return (
    <Table label="Selected testers" columns={[{ label: 'Tester', width: '27%' }, { label: 'Progress', width: '18%' }, { label: 'Phone', width: '27%' }, { label: 'Last seen' }, { label: '' }]}>
      {testers.map((u) => {
        const tester = u.betaTester;
        const phone = { ios: 'iPhone', android: 'Android' }[u.pushTokens[0]?.platform];
        const waiting = tester?.googleEmail && !tester.googleAddedAt;
        return (
          <tr key={u.id}>
            <td>
              <PersonLine name={u.person.name} line={u.person.handle ? `@${u.person.handle}` : null} src={u.person.face} href={u.person.href} />
            </td>
            <td data-label="Progress">
              {u.done} of {TASKS.length}
              <Meter size="small" value={u.done} max={TASKS.length} className={styles.meter} />
            </td>
            <td data-label="Phone">
              {waiting ? (
                <GoogleAdded id={tester.id} name={u.person.firstName} email={tester.googleEmail} />
              ) : phone ? (
                `${phone}, using the app`
              ) : tester?.googleAddedAt ? (
                'Android, added in Google Play'
              ) : (
                <span className={a.dimText}>App not seen yet</span>
              )}
            </td>
            <td data-label="Last seen">{tester?.lastSeenAt ? <>On their page {ago(tester.lastSeenAt, now)}</> : tester?.invitedAt ? `Invited ${shortDate(tester.invitedAt, now)}` : <span className={a.dimText}>Not invited</span>}</td>
            <td data-align="end">
              <SendInvitation body={{ userIds: [u.id] }} name={u.person.firstName} again={Boolean(tester?.invitedAt)} />
            </td>
          </tr>
        );
      })}
      {invited.map((t) => (
        <tr key={t.id}>
          <td className={styles.address}>{t.email}</td>
          <td data-label="Progress">
            <span className={a.dimText}>Hasn’t joined yet</span>
          </td>
          <td />
          <td data-label="Last seen">{t.invitedAt ? `Invited ${shortDate(t.invitedAt, now)}` : <span className={a.dimText}>Not invited</span>}</td>
          <td data-align="end">
            <SendInvitation body={{ address: t.email }} name={t.email} again={Boolean(t.invitedAt)} />
            <TakeBack id={t.id} email={t.email} />
          </td>
        </tr>
      ))}
    </Table>
  );
}

async function Feedback({ now, show }) {
  const [counts, list] = await Promise.all([
    prisma.betaFeedback.groupBy({ by: ['status'], _count: { _all: true } }),
    prisma.betaFeedback.findMany({ where: show ? { status: show } : {}, orderBy: { createdAt: 'desc' }, take: 300, include: { user: { select: PERSON_SELECT } } })
  ]);
  const count = (status) => counts.find((c) => c.status === status)?._count._all || 0;
  const href = (status) => `/admin/beta-testers?tab=feedback${status ? `&show=${status.toLowerCase()}` : ''}`;
  return (
    <>
      <Chips
        label="Show"
        current={show || 'ALL'}
        items={[{ key: 'ALL', label: 'All', href: href() }, ...FEEDBACK_STATUSES.map((s) => ({ key: s.value, label: s.label, href: href(s.value), count: count(s.value) }))]}
      />
      {list.length ? (
        <ul className={styles.feedback}>
          {list.map((f) => {
            const person = personFor(f.user);
            return (
              <li key={f.id} className={f.status === 'FIXED' ? styles.fixed : undefined}>
                <div>
                  <h2>{taskTitle(f.task)}</h2>
                  <p className={styles.body}>{f.body}</p>
                  <p className={styles.meta}>
                    {f.kind ? <b className={f.kind === 'STOPPED' ? styles.stopped : undefined}>{kindLabel(f.kind)}. </b> : null}
                    <a href={person.href}>{person.name}</a>
                    {f.device ? `, ${f.device}` : ''}, {ago(f.createdAt, now)}.
                    {f.screenshotRef ? (
                      <>
                        {' '}
                        <a href={`/api/v1/admin/tester-feedback/${f.id}/image`} target="_blank" rel="noopener noreferrer">
                          See the screenshot
                        </a>
                      </>
                    ) : null}
                  </p>
                </div>
                <FeedbackStatus id={f.id} status={f.status} about={taskTitle(f.task)} />
              </li>
            );
          })}
        </ul>
      ) : (
        <EmptyState>{show ? 'Nothing here.' : 'No feedback yet. It’ll show here, and be emailed to you, as soon as someone sends some.'}</EmptyState>
      )}
    </>
  );
}

// Beta testers (dev and UAT only): choose people and let them in at once, see
// how far they've got, and read what they say. Their side is
// /selected-beta-tester.
export default async function BetaTestersPage(props) {
  await requireAdminPage('/admin/beta-testers');
  if (!(await isTestSite())) notFound();
  const { tab: asked, show: asking } = await props.searchParams;
  const tab = TABS.includes(asked) ? asked : 'choose';
  const show = FEEDBACK_STATUSES.find((s) => s.value.toLowerCase() === asking)?.value || null;
  const now = new Date();
  const [fresh, waiting] = await Promise.all([prisma.betaFeedback.count({ where: { status: 'NEW' } }), prisma.betaTester.count({ where: GOOGLE_WAITING })]);
  const label = (words, n, what) => (n ? `${words} (${n} ${what})` : words);
  return (
    <div className={styles.page}>
      <PageHeader title="Beta testers" lead="Only on the test sites. Anyone you choose can sign in to the test app straight away." />
      <Tabs
        label="Beta testers"
        current={tab}
        className={styles.tabs}
        items={[
          { key: 'choose', label: 'Choose testers', href: '/admin/beta-testers' },
          { key: 'selected', label: label('Selected', waiting, 'to add in Google Play'), href: '/admin/beta-testers?tab=selected' },
          { key: 'feedback', label: label('Feedback', fresh, 'new'), href: '/admin/beta-testers?tab=feedback' }
        ]}
      />
      {tab === 'choose' ? <Choose now={now} /> : tab === 'selected' ? <Selected now={now} /> : <Feedback now={now} show={show} />}
    </div>
  );
}
