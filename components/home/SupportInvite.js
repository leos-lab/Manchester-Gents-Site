import bokeh from '@/components/night/bokeh.module.css';
import Button from '@/components/ui/Button';
import styles from './SupportInvite.module.css';

// The end of the home page, for members who don't support the club
// (documentation/mockups/support-home-section.html, design A). Never for
// visitors: the app's store listings link to our public pages, which mustn't
// ask for money. No amounts here either.
//   count   how many members already do
export default function SupportInvite({ count }) {
  return (
    <section id="support" className={styles.scene} aria-labelledby="support-title">
      <div className={`${bokeh.c3} ${styles.lights}`} aria-hidden="true" />
      <div className={styles.in}>
        <div>
          <h2 id="support-title">
            <span>If the club means something to you, </span>
            <span>you can help look after it.</span>
          </h2>
          <p className={styles.words}>
            Keeping Manchester Gents going has a few costs, and some members like to chip in. If you’d rather not, nothing changes.
          </p>
          <div className={styles.act}>
            <Button href="/support-the-club">Support the club</Button>
            {count ? <p className={styles.count}>{count === 1 ? '1 member already does.' : `${count} members already do.`}</p> : null}
          </div>
        </div>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/images/Logo.svg" alt="" width={162} height={194} className={styles.emblem} />
      </div>
    </section>
  );
}
