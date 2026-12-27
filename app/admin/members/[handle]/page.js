import { cache } from 'react';
import { getSession } from '@/lib/session';
import { notFound } from 'next/navigation';
import prisma from '@/lib/prisma';
import PageHeader from '@/components/ui/PageHeader';
import SectionHeading from '@/components/ui/SectionHeading';
import PersonLine from '@/components/ui/PersonLine';
import TextLink from '@/components/ui/TextLink';
import EmptyState from '@/components/ui/EmptyState';
import NightThumb from '@/components/admin/NightThumb';
import MemberActions from '@/components/admin/MemberActions';
import Under18Box from '@/components/admin/Under18Box';
import MemberDetailsForm from '@/components/admin/MemberDetailsForm';
import AddToNight from '@/components/admin/AddToNight';
import { coversForEvents } from '@/lib/covers';
import { personFor, PERSON_SELECT, agreedToLatest } from '@/lib/adminData';
import { agreedToGuidelines } from '@/lib/guidelinesVersion';
import { getPhotoNoticeConfig } from '@/lib/photoNoticeConfig';
import { profileLockedAt } from '@/lib/heldPhotos';
import { photoSrc } from '@/lib/memberPhotoRef';
import { PAYMENT_SELECT, PLACE_HELD, boxFor, isPlaceHeld } from '@/lib/under18';
import { fullDate, shortDate, londonDateLabel, countWords } from '@/lib/adminTime';
import a from '@/components/admin/admin.module.css';
import styles from './page.module.css';
import { requireAdminPage } from '@/lib/adminPage';

export const dynamic = 'force-dynamic';
export async function generateMetadata(props) {
  await requireAdminPage();
  const params = await props.params;
  const member = await getMember(params.handle).catch(() => null);
  return { title: `${member ? personFor(member).name : 'Member'} | Manchester Gents admin` };
}

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const STATUS = { CONFIRMED: 'Going', WAITLISTED: 'On the waiting list', CANCELLED: 'Gave his place back' };

const SELECT = {
  ...PERSON_SELECT,
  email: true,
  phoneNumber: true,
  role: true,
  isPlaceholder: true,
  createdAt: true,
  chatBannedAt: true,
  under18At: true,
  supporter: PAYMENT_SELECT,
  betaApprovedAt: true,
  photoNoticeAgreedAt: true,
  termsAgreed: true,
  termsSignedAt: true,
  guidelinesVersion: true,
  guidelinesAgreedAt: true,
  profilePhotoOriginalUrl: true,
  betaRequests: { where: { status: 'PENDING' }, orderBy: { createdAt: 'asc' }, take: 1, select: { id: true, platform: true, createdAt: true } },
  eventsSignedUp: {
    orderBy: { event: { startTime: 'desc' } },
    select: {
      status: true,
      checkedInAt: true,
      event: { select: { id: true, slug: true, title: true, location: true, startTime: true, endTime: true, coverImageUrl: true, coverFocus: true, featuredPhotoIds: true } }
    }
  }
};

// Cached per request: the page and its title both ask.
const getMember = cache(async (identifier) => {
  const handle = decodeURIComponent(identifier).replace(/^@/, '').toLowerCase();
  return (
    (await prisma.user.findUnique({ where: { instagramHandle: handle }, select: SELECT })) ||
    prisma.user.findUnique({ where: { id: decodeURIComponent(identifier) }, select: SELECT })
  );
});

export default async function MemberDetailPage(props) {
  await requireAdminPage();
  const params = await props.params;
  const [member, session, notice] = await Promise.all([getMember(params.handle), getSession(), getPhotoNoticeConfig()]);
  if (!member) notFound();
  const now = new Date();
  const person = personFor(member);
  const n = person.firstName;

  const [photoLockedAt, reportedThisWeek, upcomingNights] = await Promise.all([
    profileLockedAt(member.id),
    prisma.chatReport.count({ where: { createdAt: { gte: new Date(now - 7 * 86_400_000) }, message: { userId: member.id } } }),
    prisma.event.findMany({
      where: { startTime: { gte: now }, attendees: { none: { userId: member.id } } },
      orderBy: { startTime: 'asc' },
      select: { id: true, title: true, startTime: true, published: true }
    })
  ]);

  const signups = member.eventsSignedUp;
  const covers = await coversForEvents(signups.map((s) => s.event));
  // They've said they're under 18: the places they had are held.
  const blocked = member.under18At;
  const going = signups.filter((s) => s.status === 'CONFIRMED' && !isPlaceHeld(s, blocked));
  const past = going.filter((s) => new Date(s.event.startTime) < now);
  const next = [...going].reverse().find((s) => new Date(s.event.startTime) >= now);
  const joined = new Date(member.createdAt);
  const joinedText = `${MONTHS[joined.getUTCMonth()]} ${joined.getUTCFullYear()}`;
  const contact = [member.instagramHandle ? `@${member.instagramHandle}` : null, member.isPlaceholder ? null : member.email].filter(Boolean).join(', ');
  const lead = [
    contact ? `${contact}.` : null,
    member.isPlaceholder ? 'A profile we added for someone not signed up yet, from Instagram.' : `Joined in ${joinedText}.`,
    past.length ? `${countWords(past.length, { capital: true })} ${past.length === 1 ? 'night' : 'nights'} with us, most recently ${past[0].event.title}.` : 'No nights with us yet.',
    next && !blocked ? `${n} is going to ${next.event.title}.` : null
  ]
    .filter(Boolean)
    .join(' ');

  const agreed = agreedToLatest(member.photoNoticeAgreedAt, notice.updatedAt);
  // The community guidelines: the first time, and to the latest version.
  const firstAgreed = fullDate(member.termsSignedAt);
  const latestAgreed = fullDate(member.guidelinesAgreedAt || member.termsSignedAt);
  const reference = photoSrc(member.profilePhotoUrl, 'medium');
  const referenceFull = photoSrc(member.profilePhotoOriginalUrl || member.profilePhotoUrl, 'original');

  return (
    <div className={styles.mdet}>
      <aside className={styles.refc}>
        {reference ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img className={styles.ref} src={reference} alt={`Reference photo of ${person.name}`} />
        ) : (
          <div className={`${styles.ref} ${styles.refNone}`}>
            <span>{member.isPlaceholder ? 'He hasn’t signed up yet, so there’s no reference photo.' : 'No reference photo yet.'}</span>
          </div>
        )}
        <p className={styles.refNote}>
          Private reference photo: a clear photo that shows {n}’s face, or something that makes him easy to recognise. Only the team and {n} see it. It helps us recognise him if there’s ever a problem with a photo, for example if he asks us to take one down.
        </p>
        {photoLockedAt ? (
          <p className={styles.refNote}>
            {n}’s profile photo was locked on {shortDate(photoLockedAt, now)}, because someone in it may be under 18. A reference photo from before then may be the same picture, so it isn’t shown here.
          </p>
        ) : null}
        {reference ? (
          <TextLink href={referenceFull} target="_blank" rel="noreferrer">
            Open full size
          </TextLink>
        ) : null}
        <PersonLine className={styles.avatar} name={member.avatarUrl ? `${n}’s avatar` : 'No avatar yet'} avatarName={person.name} line="What other members see" src={member.avatarUrl} seed={member.id} size={44} />
      </aside>

      <div className={styles.main}>
        <PageHeader title={person.name} back={{ href: '/admin/members', label: 'All members' }} lead={lead} />
        <Under18Box memberId={member.id} box={boxFor(member, n)} />

        {member.isPlaceholder ? null : (
          <section>
            <SectionHeading size="small">Photography notice</SectionHeading>
            <ul className={styles.plain}>
              <li className={agreed ? undefined : styles.attention}>
                {agreed
                  ? `Agreed to the photography notice on ${fullDate(member.photoNoticeAgreedAt)}.`
                  : member.photoNoticeAgreedAt
                    ? `Hasn’t agreed to the latest photography notice. ${n} agreed to an earlier one on ${fullDate(member.photoNoticeAgreedAt)}.`
                    : 'Hasn’t agreed to the latest photography notice.'}
              </li>
              {member.termsSignedAt ? (
                <li className={a.dimText}>
                  {!agreedToGuidelines(member)
                    ? `Hasn’t agreed to the latest community guidelines. ${n} agreed to earlier ones on ${firstAgreed}.`
                    : `Agreed to the community guidelines on ${latestAgreed}${latestAgreed === firstAgreed ? '' : `, and first on ${firstAgreed}`}.`}
                </li>
              ) : null}
            </ul>
          </section>
        )}

        <section>
          <SectionHeading size="small">Name{member.isPlaceholder ? '' : ' and contact details'}</SectionHeading>
          <MemberDetailsForm member={{ ...member, eventsSignedUp: undefined, betaRequests: undefined, supporter: undefined }} />
        </section>

        <section>
          <SectionHeading size="small" count={signups.length || null}>
            Nights
          </SectionHeading>
          {signups.length === 0 ? <EmptyState>{n} hasn’t signed up to a night yet.</EmptyState> : null}
          <ul className={styles.nights}>
            {signups.map((s) => {
              const isPast = new Date(s.event.startTime) < now;
              const state = isPlaceHeld(s, blocked) ? PLACE_HELD : isPast ? (s.status === 'CONFIRMED' ? (s.checkedInAt ? 'Came' : 'Was going') : STATUS[s.status]) : STATUS[s.status];
              return (
                <li key={s.event.id}>
                  <a href={`/events/${s.event.slug}/admin`} className={styles.night}>
                    <NightThumb cover={covers.get(s.event.id)} seed={s.event.id} width={64} />
                    <span>
                      <b className={a.nn}>{s.event.title}</b>
                      <span>
                        {state}, {londonDateLabel(s.event.startTime, now)}
                      </span>
                    </span>
                  </a>
                </li>
              );
            })}
          </ul>
          {blocked ? null : (
            <AddToNight
              memberId={member.id}
              firstName={n}
              nights={upcomingNights.map((e) => ({ id: e.id, title: e.title, label: `${e.title}, ${londonDateLabel(e.startTime, now)}${e.published ? '' : ' (draft)'}` }))}
            />
          )}
        </section>

        <section>
          <SectionHeading size="small">Admin</SectionHeading>
          <MemberActions
            member={{
              id: member.id,
              name: person.name,
              firstName: n,
              isPlaceholder: member.isPlaceholder,
              isAdmin: member.role === 'ADMIN',
              isSelf: session?.user?.id === member.id,
              chatBannedAt: member.chatBannedAt?.toISOString() || null,
              betaApprovedAt: member.betaApprovedAt?.toISOString() || null,
              betaRequest: member.betaRequests[0] ? { ...member.betaRequests[0], createdAt: member.betaRequests[0].createdAt.toISOString() } : null,
              reportedThisWeek
            }}
          />
        </section>
      </div>
    </div>
  );
}
