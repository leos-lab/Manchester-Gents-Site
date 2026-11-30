import Section from '@/components/ui/Section';
import styles from './profile.module.css';
import TextLink from '@/components/ui/TextLink';

function formatDate(value) {
  if (!value) return null;
  try {
    return new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/London' }).format(new Date(value));
  } catch {
    return null;
  }
}

// The photography notice replaces the old photo-preference switches: one
// notice every member agrees to, with the date they did.
export default function PhotographyNoticeStatus({ agreedAt }) {
  const agreedOn = formatDate(agreedAt);
  return (
    <Section id="photography-notice" title="Photography notice" intro="We take photos and video at every night. The notice explains how we use them.">
      <p className={styles.agreed}>
        <span>{agreedOn ? `You agreed on ${agreedOn}.` : 'You haven’t agreed to it yet.'}</span>
        <TextLink tone="inline" href="/photo-notice">
          {agreedOn ? 'Read it again' : 'Read and agree'}
        </TextLink>
      </p>
    </Section>
  );
}
