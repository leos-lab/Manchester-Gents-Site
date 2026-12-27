import prisma from '@/lib/prisma';
import { WRITE_TO_WHERE, notRepliedWhere } from '@/lib/memberCounts';
import PageHeader from '@/components/ui/PageHeader';
import SectionHeading from '@/components/ui/SectionHeading';
import EmptyState from '@/components/ui/EmptyState';
import { getDisplayName } from '@/lib/displayName';
import { personFor, PERSON_SELECT } from '@/lib/adminData';
import { parseAddress } from '@/lib/email';
import { londonDateLabel, shortDate } from '@/lib/adminTime';
import { venueShortName } from '@/lib/tonight';
import MessageComposer from './MessageComposer';
import NotRepliedList from './NotRepliedList';
import TestSiteWarning from './TestSiteWarning';
import { sendsToRealMembersFromTest } from './testSite';
import styles from './MessageComposer.module.css';

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const AUDIENCES = new Set(['ALL', 'GOING', 'NOT_RSVPED']);

// Admin → Messages: one composer for announcements and reminders to people
// who haven't replied
// (/admin/messages, /admin/announcements, /admin/rsvp-reminders).
// preset { nightId, audience } chooses where it starts.
export default async function MessagesPage({ preset = {} }) {
  const now = new Date();
  // One definition of who the club writes to, and of "hasn't replied" (lib/memberCounts.js).
  const members = WRITE_TO_WHERE;
  const nights = await prisma.event.findMany({
    where: { startTime: { gte: new Date(now.getTime() - 14 * 86_400_000) } },
    orderBy: { startTime: 'asc' },
    select: { id: true, slug: true, title: true, startTime: true, location: true, capacity: true, published: true, isTest: true }
  });
  // The next real night leads; a test night is only chosen on purpose.
  const upcoming = nights.find((n) => n.published && !n.isTest && n.startTime >= now) || nights.find((n) => !n.isTest) || null;
  const audience = AUDIENCES.has(preset.audience) ? preset.audience : 'NOT_RSVPED';
  const nightId = nights.some((n) => n.id === preset.nightId) ? preset.nightId : audience === 'ALL' && !preset.nightId ? '' : upcoming?.id || '';

  const [all, allApp, perNight, history] = await Promise.all([
    prisma.user.count({ where: members }),
    prisma.user.count({ where: { ...members, pushTokens: { some: {} } } }),
    Promise.all(
      nights.map(async (n) => {
        const going = { ...members, eventsSignedUp: { some: { eventId: n.id, status: 'CONFIRMED' } } };
        const notReplied = notRepliedWhere(n.id);
        const [g, gApp, nr, nrApp] = await Promise.all([
          prisma.user.count({ where: going }),
          prisma.user.count({ where: { ...going, pushTokens: { some: {} } } }),
          prisma.user.count({ where: notReplied }),
          prisma.user.count({ where: { ...notReplied, pushTokens: { some: {} } } })
        ]);
        return [n.id, { going: g, goingApp: gApp, notReplied: nr, notRepliedApp: nrApp }];
      })
    ).then(Object.fromEntries),
    prisma.announcement.findMany({
      orderBy: { createdAt: 'desc' },
      take: 12,
      select: {
        id: true,
        title: true,
        audience: true,
        recipients: true,
        createdAt: true,
        event: { select: { title: true } },
        createdBy: { select: PERSON_SELECT }
      }
    })
  ]);

  const night = nights.find((n) => n.id === nightId) || null;
  let notReplied = [];
  let lastReminder = null;
  // A test night never lists (or reminds) the real members who haven't replied.
  if (night && !night.isTest) {
    const [people, reminder] = await Promise.all([
      prisma.user.findMany({
        where: notRepliedWhere(night.id),
        orderBy: { createdAt: 'desc' },
        select: {
          ...PERSON_SELECT,
          eventsSignedUp: {
            where: { status: 'CONFIRMED', event: { startTime: { lt: now } } },
            orderBy: { event: { startTime: 'desc' } },
            take: 1,
            select: { event: { select: { startTime: true } } }
          }
        }
      }),
      prisma.announcement.findFirst({ where: { eventId: night.id, audience: 'NOT_RSVPED' }, orderBy: { createdAt: 'desc' }, select: { createdAt: true } })
    ]);
    notReplied = people.map((u) => {
      const last = u.eventsSignedUp[0]?.event.startTime;
      const p = personFor(u);
      return {
        id: u.id,
        name: p.name,
        handle: p.handle,
        face: p.face,
        href: p.href,
        lastCame: last ? `Came in ${MONTHS[new Date(last).getUTCMonth()]}${new Date(last).getUTCFullYear() !== now.getUTCFullYear() ? ` ${new Date(last).getUTCFullYear()}` : ''}` : 'Not been yet'
      };
    });
    lastReminder = reminder?.createdAt || null;
  }

  const testSite = await sendsToRealMembersFromTest();
  const from = parseAddress(process.env.EMAIL_FROM || 'Manchester Gents <no-reply@manchestergents.com>');
  const audienceWords = { ALL: 'every member', GOING: 'everyone going to', NOT_RSVPED: 'those who hadn’t replied to' };

  return (
    <div className={styles.page}>
      <PageHeader title="Messages" lead="Send a note to members’ phones, with an email for anyone who doesn’t have the app if you choose." />
      <MessageComposer
        nights={nights.map((n) => ({
          id: n.id,
          slug: n.slug,
          title: n.title,
          startTime: n.startTime.toISOString(),
          label: `${n.title}, ${londonDateLabel(n.startTime, now)}${n.isTest ? ' (test night)' : n.published ? '' : ' (draft)'}`,
          isTest: Boolean(n.isTest),
          venue: venueShortName(n.location),
          capacity: n.capacity,
          ...perNight[n.id]
        }))}
        initialNightId={nightId}
        initialAudience={audience}
        totals={{ all, allApp }}
        emailFrom={typeof from === 'string' ? from : from.email}
        emailRedirected={Boolean(process.env.EMAIL_REDIRECT_TO)}
        testSite={testSite}
      />

      <div className={styles.lower}>
        {night?.isTest ? (
          <section>
            <SectionHeading>Haven’t replied</SectionHeading>
            <EmptyState>{night.title} is a test night, so there’s nobody to remind: members aren’t asked about it.</EmptyState>
          </section>
        ) : night ? (
          <section>
            <SectionHeading
              sub={`${notReplied.length} ${notReplied.length === 1 ? 'member' : 'members'}${lastReminder ? `. Reminders last went out on ${shortDate(lastReminder, now)}` : '. No reminders sent yet'}.`}
            >
              Haven’t replied to {night.title}
            </SectionHeading>
            <TestSiteWarning show={testSite} />
            <NotRepliedList eventId={night.id} people={notReplied} />
          </section>
        ) : (
          <section>
            <SectionHeading>Haven’t replied</SectionHeading>
            <EmptyState>Choose a night to see who hasn’t replied.</EmptyState>
          </section>
        )}
        <section>
          <SectionHeading>Sent before</SectionHeading>
          {history.length === 0 ? <EmptyState>Nothing sent yet.</EmptyState> : null}
          <ul className={styles.sent}>
            {history.map((h) => (
              <li key={h.id}>
                <b>{h.title}</b>
                <span>
                  To {h.audience === 'ALL' ? 'every member' : `${audienceWords[h.audience] || 'members about'} ${h.event?.title || 'a night'}`}, {h.recipients}{' '}
                  {h.recipients === 1 ? 'gent' : 'gents'}. {h.createdBy ? `${getDisplayName(h.createdBy).split(' ')[0]}, ` : ''}
                  {shortDate(h.createdAt, now)}.
                </span>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </div>
  );
}
