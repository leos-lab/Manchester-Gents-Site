import Link from 'next/link';
import Button from '@/components/ui/Button';
import styles from './support.module.css';

const BACK = `?redirect=${encodeURIComponent('/support-the-club')}`;

// For someone who isn't signed in, where a member has the button to chip in
// (SupportOffer.js): only members can, so they sign in first.
export default function VisitorOffer() {
  return (
    <div className={`${styles.act} ${styles.two}`}>
      <div>
        <Button href={`/login${BACK}`} block>
          Sign in to support the club
        </Button>
        <p className={styles.after}>
          Not a member yet?{' '}
          <Link href={`/register${BACK}`} className={styles.join}>
            Join the club
          </Link>
        </p>
      </div>
      <div className={styles.small}>
        <p>Members can chip in £4.99 a month, or an amount they choose, and stop whenever they like. You’ll see the details before you pay anything.</p>
        <p>It goes to PinstripeHQ Ltd, which runs the website and app for the club. It’s a company, not a charity.</p>
      </div>
    </div>
  );
}
