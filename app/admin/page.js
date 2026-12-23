import { openReports } from '@/lib/heldPhotos';
import Link from 'next/link';
import prisma from '@/lib/prisma';
import { Cover, NightSentence } from '@/components/night';
import NightThumb from '@/components/admin/NightThumb';
import { currentNight, nightSentence, venueShortName } from '@/lib/tonight';
import { coverForEvent, coversForEvents } from '@/lib/covers';
import { realNights } from '@/lib/testNights';
import { newMembersWhere } from '@/lib/memberCounts';
import { NIGHT_SELECT, signupCounts, personFor, PERSON_SELECT } from '@/lib/adminData';
import { londonDateLabel, countWords, shortDate } from '@/lib/adminTime';
import Button from '@/components/ui/Button';
import TextLink from '@/components/ui/TextLink';
import Meter from '@/components/ui/Meter';
import PageHeader from '@/components/ui/PageHeader';
import SectionHeading from '@/components/ui/SectionHeading';
import ActionList from '@/components/ui/ActionList';
import a from '@/components/admin/admin.module.css';
import styles from './page.module.css';
import { requireAdminPage } from '@/lib/adminPage';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Overview | Manchester Gents admin' };

const DAY = 86_400_000;

function listNames(names) {
  if (names.length <= 1) return names[0] || '';
  return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
}

const place = (event) => (event.location ? ` at ${event.location.trim()}` : '');

// The line under the big sentence: where the night stands, for admins.
function nightLine(event, phase, counts, lastReminder, now) {
  const { going, waiting, gaveBack, arrived } = counts;
  if (phase === 'tonight') {
    const host = going ? `${arrived} of ${going} are here.` : 'Nobody is on the guest list yet.';
    return `${host}${waiting ? ` ${countWords(waiting, { capital: true })} ${waiting === 1 ? 'is' : 'are'} on the waiting list.` : ''}`;
  }
  if (phase === 'after') {
    const came = arrived || going;
    return `${came} came. Choose the best photos for the gallery and the next cover.`;
  }
  const taken =
    going === 0
      ? `No one has said they’re coming yet${event.capacity ? `, and there are ${event.capacity} places` : ''}`
      : event.capacity
        ? `${going} of ${event.capacity} places are taken`
        : `${going} ${going === 1 ? 'gent is' : 'gents are'} going`;
  const waitingText = waiting ? ` and ${countWords(waiting)} ${waiting === 1 ? 'gent is' : 'gents are'} on the waiting list` : '';
  const gave = gaveBack ? ` ${countWords(gaveBack, { capital: true })} gave ${gaveBack === 1 ? 'his place' : 'their places'} back.` : '';
  const reminders = lastReminder
    ? ` Reminders went out ${Math.round((now - lastReminder) / DAY) < 7 ? `on ${londonDateLabel(lastReminder, now).split(' ')[0]}` : `on ${shortDate(lastReminder, now)}`}.`
    : ' Reminders haven’t gone out yet.';
  return `${londonDateLabel(event.startTime, now)}${place(event)}. ${taken}${waitingText}.${gave}${reminders}`;
}

export default async function AdminOverviewPage() {
  await requireAdminPage();
  const now = new Date();
  const { where: reportsWhere, waiting: lockedWaiting } = await openReports();
  const [events, reports, betaRequests, newMembers] = await Promise.all([
    prisma.event.findMany({
      where: { startTime: { gte: new Date(now.getTime() - 5 * DAY) } },
      orderBy: { startTime: 'asc' },
      select: NIGHT_SELECT
    }),
    prisma.chatReport.findMany({
      where: reportsWhere,
      orderBy: { createdAt: 'desc' },
      take: 50,
      select: {
        messageId: true,
        message: {
          select: { kind: true, user: { select: PERSON_SELECT }, room: { select: { kind: true, event: { select: { title: true } } } } }
        }
      }
    }),
    prisma.betaRequest.findMany({
      where: { status: 'PENDING' },
      orderBy: { createdAt: 'asc' },
      select: { platform: true, instagramHandle: true, user: { select: PERSON_SELECT } }
    }),
    prisma.user.findMany({
      where: newMembersWhere(now),
      select: { id: true, profilePhotoUrl: true }
    })
  ]);

  const published = events.filter((e) => e.published);
  // Test nights stay under Coming up but never lead (lib/testNights.js).
  const current = currentNight(realNights(published), now);
  const night = current?.event || null;
  const [cover, lastReminder] = night
    ? await Promise.all([
        coverForEvent(night),
        prisma.announcement
          .findFirst({ where: { eventId: night.id, audience: 'NOT_RSVPED' }, orderBy: { createdAt: 'desc' }, select: { createdAt: true } })
          .then((r) => r?.createdAt || null)
      ])
    : [null, null];
  const counts = night ? signupCounts(night.attendees) : null;
  const said = night ? nightSentence(night, now) : null;

  // Coming up: every night after the one at the top, drafts included.
  const upcoming = events.filter((e) => e.id !== night?.id && new Date(e.startTime) > now).slice(0, 4);
  const covers = await coversForEvents(upcoming.concat(published.filter((e) => new Date(e.startTime) > now && !e.coverImageUrl)));

  // Needs you, most urgent first.
  const todo = [];
  if (lockedWaiting) {
    todo.push({
      text: `Urgent: ${lockedWaiting === 1 ? 'a photo is' : `${countWords(lockedWaiting)} photos are`} locked, because someone in ${lockedWaiting === 1 ? 'it' : 'them'} may be under 18. Report ${lockedWaiting === 1 ? 'it' : 'them'} today.`,
      action: 'What to do',
      href: '/admin/chat-reports'
    });
  }
  const byMessage = new Map();
  for (const r of reports) {
    const entry = byMessage.get(r.messageId) || { count: 0, message: r.message };
    entry.count += 1;
    byMessage.set(r.messageId, entry);
  }
  for (const [messageId, { count, message }] of [...byMessage.entries()].slice(0, 3)) {
    const author = personFor(message.user)?.firstName || 'someone';
    const where = message.room.kind === 'EVENT' ? `in the ${message.room.event?.title || 'night’s'} chat` : message.room.kind === 'COMMUNITY' ? 'in the community chat' : 'in a private chat';
    todo.push({
      text: `${count === 1 ? 'A member' : `${countWords(count, { capital: true })} members`} reported a ${message.kind === 'IMAGE' ? 'photo' : 'message'} from ${author} ${where}.`,
      action: 'Review',
      href: `/admin/chat-reports?message=${encodeURIComponent(messageId)}`
    });
  }
  if (byMessage.size > 3) {
    todo.push({ text: `${countWords(byMessage.size - 3, { capital: true })} more reported messages are waiting.`, action: 'See them all', href: '/admin/chat-reports' });
  }

  if (betaRequests.length) {
    const platform = (p) => (p === 'IOS' ? 'the iPhone app' : 'Android');
    const named = betaRequests.slice(0, 2).map((r, i) => {
      const who = personFor(r.user);
      const name = i === 0 ? `${who.firstName}${who.handle ? ` (@${who.handle})` : ''}` : who.firstName;
      return `${name} asked for ${platform(r.platform)}`;
    });
    const rest = betaRequests.length - named.length;
    todo.push({
      text: `${listNames(named)}${rest ? `, and ${countWords(rest)} more ${rest === 1 ? 'is' : 'are'} waiting` : ''}.`,
      action: 'Approve or decline',
      href: '/admin/settings#app-access'
    });
  }

  if (night && counts && (current.phase === 'thisWeek' || current.phase === 'tonight' || current.phase === 'announced') && counts.waiting) {
    const free = night.capacity ? night.capacity - counts.going : 0;
    if (free > 0) {
      todo.push({
        text: `${countWords(free, { capital: true })} ${free === 1 ? 'place is' : 'places are'} free for ${night.title}, and ${countWords(counts.waiting)} ${counts.waiting === 1 ? 'gent is' : 'gents are'} waiting.`,
        action: counts.waiting === 1 ? 'Move him' : 'Move them',
        href: `/events/${night.slug}/admin?show=waiting`
      });
    }
  }

  for (const e of published.filter((e) => new Date(e.startTime) > now && !e.coverImageUrl).slice(0, 2)) {
    const fallback = covers.get(e.id);
    const from =
      fallback?.source === 'venue'
        ? ` Until you choose one, it uses the cover from ${fallback.from.title}, the last night at the same venue.`
        : fallback?.source === 'club'
          ? ' Until you choose one, it uses the club’s home page photo.'
          : '';
    todo.push({ text: `${e.title} doesn’t have a cover yet.${from}`, action: 'Choose a cover', href: `/events/${e.slug}/admin?tab=details` });
  }

  if (newMembers.length) {
    const noPhoto = newMembers.filter((m) => !m.profilePhotoUrl).length;
    const total = newMembers.length;
    const photoNote =
      noPhoto === 0
        ? ''
        : noPhoto === total
          ? total === 1
            ? ', and he hasn’t added a reference photo'
            : ', and none of them have added a reference photo'
          : noPhoto === 1
            ? ', and one hasn’t added a reference photo'
            : `, and ${countWords(noPhoto)} haven’t added a reference photo`;
    todo.push({
      text: `${countWords(total, { capital: true })} ${total === 1 ? 'gent' : 'gents'} joined this week${photoNote}.`,
      action: 'See who',
      href: '/admin/members?show=new'
    });
  }

  const phase = current?.phase;
  const guestListHref = night ? `/events/${night.slug}/admin` : null;
  // Reminders only make sense in the last week before the night.
  const finalWeek = night && new Date(night.startTime).getTime() - now.getTime() <= 7 * DAY;
  const primary =
    phase === 'tonight'
      ? { label: 'Open the door list', href: `/events/${night.slug}/admin/door` }
      : phase === 'after'
        ? { label: 'Choose the photos', href: `/admin/photos?night=${night.id}` }
        : night && finalWeek
          ? { label: 'Send reminders', href: `/admin/messages?night=${night.id}&to=NOT_RSVPED` }
          : night
            ? { label: 'Open the guest list', href: guestListHref }
            : null;

  return (
    <div className={styles.page}>
      {night ? (
        <Cover
          cover={cover}
          seed={night.id}
          size="band"
          className={styles.card}
          credit={cover?.credit || null}
          aside={
            <div className={styles.act}>
              {primary ? <Button href={primary.href}>{primary.label}</Button> : null}
              {primary?.href !== guestListHref ? (
                <TextLink href={guestListHref} tone="gold">
                  Open the guest list
                </TextLink>
              ) : null}
            </div>
          }
        >
          <NightSentence size="page" tone={phase === 'tonight' ? 'gold' : 'cream'} className={styles.say}>
            {said?.sentence}
          </NightSentence>
          <p className={styles.sub}>{nightLine(night, phase, counts, lastReminder, now)}</p>
          {night.capacity && phase !== 'after' ? (
            <Meter value={counts.going} max={night.capacity} label={`${counts.going} of ${night.capacity} places taken`} className={styles.fill} />
          ) : null}
        </Cover>
      ) : (
        <PageHeader
          title="No nights coming up."
          lead="Plan the next one and it will lead this page, with its cover and the sentence members see."
          actions={<Button href="/admin/create-event">Plan a night</Button>}
        />
      )}

      <div className={a.two}>
        <section aria-labelledby="needs-you">
          <SectionHeading
            id="needs-you"
            sub={
              todo.length === 0
                ? 'Nothing right now. Reports, app requests and new members will show here.'
                : todo.length === 1
                  ? 'One thing.'
                  : `${countWords(todo.length, { capital: true })} things, most urgent first.`
            }
          >
            {phase === 'tonight' ? 'Needs you tonight' : 'Needs you'}
          </SectionHeading>
          <ActionList items={todo} label="Needs you" />
        </section>

        <section aria-labelledby="coming-up">
          <SectionHeading id="coming-up" sub={night ? `After ${night.title}.` : 'Drafts and nights still to come.'}>
            Coming up
          </SectionHeading>
          {upcoming.length === 0 ? <p className={a.status}>Nothing else is planned yet.</p> : null}
          {upcoming.map((e) => {
            const c = signupCounts(e.attendees);
            const short = venueShortName(e.location);
            const line = !e.published
              ? `${londonDateLabel(e.startTime, now)}${short ? ` at ${short}` : ''}. A draft, so only admins can see it.`
              : `${londonDateLabel(e.startTime, now)}${short ? ` at ${short}` : '. No venue yet'}. ${e.capacity ? `${c.going} of ${e.capacity} going.` : `${c.going} going.`}${e.coverImageUrl ? '' : ' No cover yet.'}`;
            return (
              <Link key={e.id} href={`/events/${e.slug}/admin`} className={styles.up}>
                <NightThumb cover={covers.get(e.id)} seed={e.id} width={76} />
                <span>
                  <b className={a.nn}>{e.title}</b>
                  <span>{line}</span>
                </span>
              </Link>
            );
          })}
          <p className={styles.plan}>
            <TextLink href="/admin/create-event" tone="gold">
              Plan a night
            </TextLink>
          </p>
        </section>
      </div>
    </div>
  );
}
