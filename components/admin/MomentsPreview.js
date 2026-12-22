'use client';

import { CoverImage } from '@/components/night';
import { posterSerif } from '@/components/night/posterSerif';
import { nightHeadline } from '@/lib/tonight';
import styles from './NightEditor.module.css';
import SectionHeading from '@/components/ui/SectionHeading';

const DAY = 86_400_000;

// The four moments of a night, with a made-up "now" for each.
const MOMENTS = [
  { key: 'announced', title: 'Weeks before', when: 'From the day you publish until a week before.', now: (t) => t - 14 * DAY },
  { key: 'thisWeek', title: 'The week of', when: 'From the Saturday before.', now: (t) => t - 3 * DAY },
  { key: 'tonight', title: 'On the night', when: 'From midday on the day.', now: (t) => t + 30 * 60 * 1000 },
  { key: 'after', title: 'The morning after', when: 'Until the next night takes over.', now: (t) => t + DAY }
];

// How the home page will look at each moment: the cover (or the fallback the
// home page would use) with the words lib/tonight.js writes. Updates as the
// name, one-liner, venue, date and focus point change.
export default function MomentsPreview({ night, cover, seed }) {
  const start = night.startTime ? new Date(night.startTime).getTime() : NaN;
  return (
    <section className={styles.preview} aria-labelledby="moments-title">
      <SectionHeading id="moments-title">
        How the home page will look
      </SectionHeading>
      <p className={styles.previewSub}>
        Your name and one-liner, then a line that writes itself from the date and the guest list.
      </p>
      {Number.isNaN(start) ? (
        <p className={styles.previewSub}>Add the date and start time to see it.</p>
      ) : (
        <div className={styles.strip}>
          {MOMENTS.map((m) => {
            const said = nightHeadline(night, new Date(m.now(start)));
            return (
              <div key={m.key}>
                <div className={styles.mini}>
                  <span className={styles.miniPic}>
                    <CoverImage cover={cover} seed={seed} crop="wide" />
                  </span>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img className={styles.miniLogo} src="/images/Logo.svg" alt="" width={14} height={17} />
                  <b className={`${styles.miniSay} ${m.key === 'tonight' ? styles.miniGold : ''}`}>{said?.title || night.title}</b>
                  {said?.tagline ? <span className={`${posterSerif.className} ${styles.miniTagline}`}>{said.tagline}</span> : null}
                  {said ? <span className={styles.miniDetails}>{said.details}</span> : null}
                  <span className={styles.miniBtn} aria-hidden="true" />
                </div>
                <b className={styles.momentTitle}>{m.title}</b>
                <span className={styles.momentWhen}>{m.when}</span>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
