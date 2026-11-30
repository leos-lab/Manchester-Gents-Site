import Link from 'next/link';
import ui from './profile.module.css';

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
    <section className={ui.section} aria-labelledby="photography-notice">
      <h2 id="photography-notice" className={ui.sectionTitle}>
        Photography notice
      </h2>
      <p className={ui.intro}>We take photos and video at every night. The notice explains how we use them.</p>
      <div className={ui.agreed}>
        <span>{agreedOn ? `You agreed on ${agreedOn}.` : 'You haven’t agreed to it yet.'}</span>
        <Link href="/photo-notice" className={ui.goldLink}>
          {agreedOn ? 'Read it again' : 'Read and agree'}
        </Link>
      </div>
    </section>
  );
}
