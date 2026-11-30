import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import prisma from '@/lib/prisma';
import { getPhotoNoticeConfig } from '@/lib/photoNoticeConfig';
import { photographyNotice } from '@/lib/consentContent';
import LongformPage, { LongformActions, LongformNote } from '@/components/longform/LongformPage';
import { recentNightCover } from '@/components/longform/recentCover';
import AgreeButton from './AgreeButton';
import styles from './page.module.css';

export const dynamic = 'force-dynamic';

export const metadata = {
  title: 'Photography notice | Manchester Gents'
};

const longDate = (value) =>
  value ? new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/London' }).format(new Date(value)) : null;

// Only paths on this site, so ?next= can't send anyone elsewhere.
const safeNext = (value) => (typeof value === 'string' && value.startsWith('/') && !value.startsWith('//') ? value : '/');

// The photography notice. Signed-in members whose agreement is missing or
// older than the notice (PhotoNoticeConfig.updatedAt) are sent here by the
// middleware with ?next=; they read it, agree, and go straight back. Everyone
// else sees the notice as it stands.
export default async function PhotoNoticePage(props) {
  const searchParams = await props.searchParams;
  const next = safeNext(searchParams?.next);
  const [session, config, cover] = await Promise.all([getServerSession(authOptions), getPhotoNoticeConfig(), recentNightCover()]);

  let agreedAt = null;
  if (session?.user?.id) {
    const user = await prisma.user
      .findUnique({ where: { id: session.user.id }, select: { photoNoticeAgreedAt: true } })
      .catch(() => null);
    agreedAt = user?.photoNoticeAgreedAt || (session.user.photoNoticeAgreedAt ? new Date(session.user.photoNoticeAgreedAt) : null);
  }
  const versionAt = config.updatedAt ? new Date(config.updatedAt) : null;
  const signedIn = Boolean(session?.user?.id);
  const changed = Boolean(agreedAt && versionAt && agreedAt < versionAt);
  const needsAgreement = signedIn && (!agreedAt || changed);
  const agreedOn = longDate(agreedAt);
  const versionOn = longDate(versionAt);

  const { paragraphs, contact } = photographyNotice;
  const instagram = `https://instagram.com/${contact.instagramHandle}`;
  const text = (
    <>
      {paragraphs.map((paragraph) => (
        <p key={paragraph}>{paragraph}</p>
      ))}
      <p>
        For questions, or to ask us to take a photo down, message{' '}
        <a href={instagram} target="_blank" rel="noopener noreferrer">
          @{contact.instagramHandle}
        </a>{' '}
        on Instagram or email <a href={`mailto:${contact.email}`}>{contact.email}</a>.
      </p>
    </>
  );
  const also = [
    { href: '/privacy', label: 'Privacy' },
    { href: '/guidelines', label: 'Community guidelines' }
  ];

  if (needsAgreement) {
    return (
      <LongformPage
        title={changed ? 'The photography notice has changed.' : 'Please read the photography notice.'}
        cover={cover}
        lede={
          changed
            ? `Please read it and agree before your next night. You last agreed on ${agreedOn}; this version is from ${versionOn}.`
            : 'Please read it and agree before your next night.'
        }
        updated="Takes about a minute to read"
        aside={
          <LongformNote title="Why you’re seeing this">
            {changed
              ? 'We’ve changed the notice since you last agreed. Once you agree, you’ll go straight back to what you were doing.'
              : 'Every member agrees to it before their first night. Once you agree, you’ll go straight back to what you were doing.'}
          </LongformNote>
        }
        also={also}
      >
        {text}
        <LongformActions>
          <AgreeButton next={next} />
          <p className={styles.questions}>
            Questions first? Message{' '}
            <a href={instagram} target="_blank" rel="noopener noreferrer">
              @{contact.instagramHandle}
            </a>{' '}
            on Instagram.
          </p>
        </LongformActions>
      </LongformPage>
    );
  }

  return (
    <LongformPage
      title="Photography notice"
      cover={cover}
      lede="We take photos and video at every night. This is how we use them, and what to do if you’d rather not be in a close-up."
      updated={signedIn && agreedOn ? `You agreed on ${agreedOn}.` : versionOn ? `Last updated ${versionOn}` : null}
      also={also}
    >
      {text}
    </LongformPage>
  );
}
