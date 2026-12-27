import Link from 'next/link';
import prisma from '@/lib/prisma';
import PageHeader from '@/components/ui/PageHeader';
import SectionHeading from '@/components/ui/SectionHeading';
import Avatar from '@/components/ui/Avatar';
import EmptyState from '@/components/ui/EmptyState';
import { ReportActions, LiftBan } from '@/components/admin/ReportActions';
import LockedPhotos from '@/components/admin/LockedPhotos';
import ContentReports from '@/components/admin/ContentReports';
import { personFor, PERSON_SELECT } from '@/lib/adminData';
import { ago, shortDate, londonDateLabel, dateAndTime, countWords } from '@/lib/adminTime';
import { reportedBody, asReported } from '@/lib/chatReportHistory';
import { canLookAt, heldPhotoFor, lockedPhotos, openReports } from '@/lib/heldPhotos';
import { undoneLine, whyNotBack } from '@/lib/lockedByMistake';
import { clockTime } from '@/lib/tonight';
import styles from './page.module.css';
import { requireAdminPage } from '@/lib/adminPage';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Chat reports | Manchester Gents admin' };

const PERSON = { ...PERSON_SELECT, chatBannedAt: true };
const MESSAGE = {
  id: true,
  body: true,
  kind: true,
  imageUrl: true,
  createdAt: true,
  deletedAt: true,
  roomId: true,
  user: { select: PERSON },
  room: { select: { kind: true, title: true, event: { select: { title: true } } } }
};

// Where a message was, in words.
function where(room) {
  if (room.kind === 'EVENT') return `the ${room.event?.title || 'night’s'} chat`.replace(/^the the /i, 'the ');
  if (room.kind === 'COMMUNITY') return 'the community chat';
  if (room.kind === 'GROUP') return room.title ? `the ${room.title} group` : 'a group chat';
  return 'a direct message';
}

const person = (u) => (u ? { ...personFor(u), banned: Boolean(u.chatBannedAt) } : null);
const list = (names) => (names.length <= 1 ? names[0] || '' : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`);

export default async function ChatReportsPage(props) {
  const { user } = await requireAdminPage();
  const searchParams = await props.searchParams;
  const now = new Date();
  const { where: reportsWhere } = await openReports();
  const [open, resolved, banned, locked, undone] = await Promise.all([
    prisma.chatReport.findMany({
      where: reportsWhere,
      orderBy: { createdAt: 'desc' },
      take: 200,
      select: {
        id: true,
        reason: true,
        createdAt: true,
        bodyAtReport: true,
        reporter: { select: PERSON },
        // Earlier versions, oldest first: a reported message can't be edited
        // out of trouble.
        message: { select: { ...MESSAGE, edits: { select: { id: true, body: true, editedAt: true }, orderBy: { editedAt: 'asc' } } } }
      }
    }),
    prisma.chatReport.findMany({
      where: { status: { not: 'OPEN' }, resolvedAt: { not: null } },
      orderBy: { resolvedAt: 'desc' },
      take: 60,
      select: { status: true, resolvedAt: true, message: { select: { id: true, user: { select: PERSON }, room: { select: { kind: true, title: true, event: { select: { title: true } } } } } } }
    }),
    prisma.user.findMany({ where: { chatBannedAt: { not: null } }, orderBy: { chatBannedAt: 'desc' }, select: PERSON }),
    lockedPhotos(user.id),
    // Photos that were locked by mistake.
    prisma.undoneLock.findMany({ orderBy: { undoneAt: 'desc' }, take: 60, omit: { reports: true } })
  ]);

  // One item per reported message.
  const items = [];
  const byMessage = new Map();
  for (const r of open) {
    let item = byMessage.get(r.message.id);
    if (!item) {
      item = { message: r.message, reports: [] };
      byMessage.set(r.message.id, item);
      items.push(item);
    }
    item.reports.push(r);
  }
  const current = items.find((i) => i.message.id === searchParams?.message) || items[0] || null;
  // Hidden from the chat since it was reported (lib/heldPhotos.js).
  const isPhoto = current?.message.kind === 'IMAGE';
  const canLook = isPhoto && (await canLookAt(current.message.imageUrl));
  const stays = isPhoto ? await whyNotBack(await heldPhotoFor(current.message.imageUrl)) : null;
  // The text as first reported, when it has been edited or removed since.
  const reportedText = current ? asReported(reportedBody(current.reports), current.message.deletedAt ? null : current.message.body) || null : null;

  // The conversation around it: event and community chats only. Direct
  // messages and group chats show the reported message alone.
  let context = [];
  if (current && ['EVENT', 'COMMUNITY'].includes(current.message.room.kind)) {
    const [before, after] = await Promise.all([
      prisma.chatMessage.findMany({
        where: { roomId: current.message.roomId, createdAt: { lt: current.message.createdAt } },
        orderBy: { createdAt: 'desc' },
        take: 4,
        select: MESSAGE
      }),
      prisma.chatMessage.findMany({
        where: { roomId: current.message.roomId, createdAt: { gt: current.message.createdAt } },
        orderBy: { createdAt: 'asc' },
        take: 3,
        select: MESSAGE
      })
    ]);
    context = [...before.reverse(), current.message, ...after];
  } else if (current) {
    context = [current.message];
  }

  // Dealt with: one line per message, and the same outcome for the same
  // member on the same day as one line ("Dismissed three reports about Kit").
  const done = [];
  const seen = new Set();
  const byLine = new Map();
  const undoneTimes = new Set(undone.map((u) => Number(u.undoneAt)));
  for (const r of resolved) {
    // Closed because the lock was a mistake: that has its own line.
    if (seen.has(r.message.id) || undoneTimes.has(Number(r.resolvedAt))) continue;
    seen.add(r.message.id);
    const author = person(r.message.user);
    const when = r.resolvedAt ? shortDate(r.resolvedAt, now) : '';
    const key = [r.status === 'ACTIONED' ? 'removed' : 'dismissed', author?.id || 'gone', r.status === 'ACTIONED' ? where(r.message.room) : '', when].join('|');
    const line = byLine.get(key);
    if (line) {
      line.count += 1;
      continue;
    }
    const entry = { key, at: r.resolvedAt, r, author, when, count: 1 };
    byLine.set(key, entry);
    done.push(entry);
  }
  for (const u of undone) done.push({ key: u.id, at: u.undoneAt, line: undoneLine(u, shortDate(u.undoneAt, now)) });
  done.sort((a, b) => b.at - a.at);
  const DONE_SHOWN = 5;
  const doneLine = ({ line, r, author, when, count }) => {
    if (line) return line;
    const name = author?.firstName || 'a removed member';
    const text =
      r.status === 'ACTIONED'
        ? count === 1
          ? `Removed ${name}’s message in ${where(r.message.room)}.`
          : `Removed ${countWords(count)} of ${name}’s messages in ${where(r.message.room)}.`
        : count === 1
          ? `Dismissed a report about ${name}.`
          : `Dismissed ${countWords(count)} reports about ${name}.`;
    return `${text}${when ? ` ${when}.` : ''}`;
  };
  const bannedIds = new Set(banned.map((b) => b.id));

  const lead = items.length
    ? `${countWords(items.length, { capital: true })} to look at. Removing a message deletes it for everyone.`
    : 'No reported messages to look at. Reports about messages, members and photos show here.';

  return (
    <div className={styles.page}>
      <PageHeader title="Chat reports" lead={lead} />
      <LockedPhotos photos={locked.map((p) => ({ ...p, when: p.sentAt ? dateAndTime(p.sentAt, now) : null, reportedWhen: p.reportedAt ? shortDate(p.reportedAt, now) : null }))} />
      <div className={styles.crg}>
        <div className={styles.crl}>
          {items.length ? (
            <ul aria-label="Reported messages">
              {items.map((item) => {
                const author = person(item.message.user);
                const reporters = [...new Set(item.reports.map((r) => person(r.reporter)?.firstName || 'someone'))];
                const on = item === current;
                return (
                  <li key={item.message.id}>
                    <Link
                      href={`/admin/chat-reports?message=${item.message.id}`}
                      className={on ? `${styles.item} ${styles.on}` : styles.item}
                      aria-current={on ? 'true' : undefined}
                      scroll={false}
                    >
                      <b>{item.message.room.kind === 'DIRECT' ? `A direct ${item.message.kind === 'IMAGE' ? 'photo' : 'message'} from ${author?.firstName || 'a removed member'}` : `${author?.firstName || 'A removed member'}, in ${where(item.message.room)}`}</b>
                      <span>
                        Reported by {list(reporters)}, {ago(item.reports[item.reports.length - 1].createdAt, now)}.
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          ) : (
            <EmptyState>No reported messages waiting.</EmptyState>
          )}

          <ContentReports locked={locked.map((p) => p.id).join(' ')} />

          {done.length ? (
            <section className={styles.done}>
              <SectionHeading size="small">Dealt with</SectionHeading>
              <ul>
                {done.slice(0, DONE_SHOWN).map((entry) => (
                  <li key={entry.key}>
                    <span>{doneLine(entry)}</span>
                    {entry.author && bannedIds.has(entry.author.id) ? <LiftBan userId={entry.author.id} firstName={entry.author.firstName} /> : null}
                  </li>
                ))}
              </ul>
              {done.length > DONE_SHOWN ? (
                <details className={styles.moreDone}>
                  <summary>Show {countWords(done.length - DONE_SHOWN)} more</summary>
                  <ul>
                    {done.slice(DONE_SHOWN).map((entry) => (
                      <li key={entry.key}>
                        <span>{doneLine(entry)}</span>
                      </li>
                    ))}
                  </ul>
                </details>
              ) : null}
            </section>
          ) : null}

          {banned.length ? (
            <section className={styles.done}>
              <SectionHeading size="small" count={banned.length}>
                Banned from chat
              </SectionHeading>
              <ul>
                {banned.map((u) => {
                  const p = person(u);
                  return (
                    <li key={u.id}>
                      <span>
                        <Link href={p.href} className={styles.name}>
                          {p.name}
                        </Link>{' '}
                        can’t post, since {shortDate(u.chatBannedAt, now)}.
                      </span>
                      <LiftBan userId={u.id} firstName={p.firstName} />
                    </li>
                  );
                })}
              </ul>
            </section>
          ) : null}
        </div>

        {current ? (
          <section className={styles.crm} aria-label="The reported message">
            <p className={styles.where}>
              {where(current.message.room).replace(/^./, (c) => c.toUpperCase())}, {londonDateLabel(current.message.createdAt, now)}
            </p>
            <ol className={styles.thread}>
              {context.map((m) => {
                const author = person(m.user);
                const reported = m.id === current.message.id;
                return (
                  <li key={m.id} className={reported ? `${styles.msg} ${styles.rep}` : styles.msg}>
                    <Avatar src={author?.face} name={author?.name} size={28} />
                    <div>
                      <b>
                        {author ? (
                          <Link href={author.href} className={styles.name}>
                            {author.name}
                          </Link>
                        ) : (
                          'A removed member'
                        )}{' '}
                        <span className={styles.time}>{clockTime(m.createdAt)}</span>
                      </b>
                      <p>{reported && isPhoto && m.deletedAt ? <em className={styles.time}>A photo, hidden from everyone since it was reported</em> : m.deletedAt ? <em className={styles.time}>Removed</em> : m.kind === 'IMAGE' ? <em className={styles.time}>A photo</em> : m.body}</p>
                      {reported && reportedText !== null ? (
                        <div className={styles.history}>
                          <span className={styles.label}>As reported</span>
                          <p>{reportedText}</p>
                        </div>
                      ) : null}
                      {reported && m.edits.length ? (
                        <div className={styles.history}>
                          <span className={styles.label}>Edit history</span>
                          <ol>
                            {m.edits.map((e) => (
                              <li key={e.id}>
                                <p>{e.body || <em className={styles.time}>No caption</em>}</p>
                                <span className={styles.time}>Until {dateAndTime(e.editedAt, now)}</span>
                              </li>
                            ))}
                          </ol>
                        </div>
                      ) : null}
                      {reported ? (
                        <span className={styles.why}>
                          {current.reports
                            .map((r) => {
                              const who = person(r.reporter)?.firstName || 'Someone';
                              return r.reason && r.reason !== 'Reported from app' ? `${who}: “${r.reason}”` : `${who} reported it from the app.`;
                            })
                            .join(' ')}
                        </span>
                      ) : null}
                    </div>
                  </li>
                );
              })}
            </ol>
            <div className={styles.cra}>
              <ReportActions key={current.message.id} reportId={current.reports[0].id} photo={isPhoto} canLook={canLook} stays={stays} author={person(current.message.user)} />
            </div>
            <p className={styles.hint}>
              A ban stops {person(current.message.user)?.firstName || 'them'} posting in any chat until you lift it here or from their member page. They can still read
              chats and come to nights.
              {current.message.room.kind === 'DIRECT' || current.message.room.kind === 'GROUP' ? ' Private chats show only the reported message, never the rest of the conversation.' : ''}
            </p>
          </section>
        ) : null}
      </div>
    </div>
  );
}
