import Link from 'next/link';
import styles from './Footer.module.css';

// The quiet line at the foot of every page: the wordmark, the pages people
// look for, and how to reach us.
export default function Footer() {
  const currentYear = new Date().getFullYear();

  return (
    <footer className={styles.footer}>
      <div className={styles.brand}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/images/Logo.svg" alt="" width={20} height={24} className={styles.mark} />
        <span className={styles.wordmark}>Manchester Gents</span>
      </div>
      <nav aria-label="Footer" className={styles.links}>
        <Link href="/events">What’s on</Link>
        <Link href="/get-the-app">Get the app</Link>
        <Link href="/guidelines">Community guidelines</Link>
        <Link href="/photo-notice">Photography notice</Link>
        <Link href="/privacy">Privacy</Link>
        <Link href="/delete-account">Delete account</Link>
        <a href="https://www.instagram.com/manchestergents/" rel="noopener noreferrer" target="_blank">
          Instagram
        </a>
        <a href="mailto:hello@manchestergents.com">Contact</a>
      </nav>
      <p className={styles.copy}>&copy; {currentYear} Manchester Gents</p>
    </footer>
  );
}
