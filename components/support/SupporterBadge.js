import styles from './SupporterBadge.module.css';

// What a supporter gets: the crowned bow tie, its paths as they are in
// documentation/mockups/supporter-badge.svg.
//   withWord   a gold-ringed pill reading "Supporter" (a member's page);
//              without it, the mark alone, named for screen readers
export default function SupporterBadge({ withWord = false }) {
  const mark = (
    // With the word beside it, the mark is hidden so it isn't read twice.
    <svg className={styles.mark} viewBox="-9 -4 180 180" fill="currentColor" {...(withWord ? { 'aria-hidden': true } : { role: 'img', 'aria-label': 'Supporter' })}>
      <g transform="translate(81 128) scale(2.750) translate(-81 -13.800)">
        <path fillRule="evenodd" d="M54.2817 2.04238C54.2817 7.92422 55.0383 25.5666 55.0383 25.5666L83.5333 15.88L54.2817 2.04238Z" />
        <path fillRule="evenodd" d="M107.725 2.04231L78.4795 15.8799L106.968 25.5665C106.968 25.5665 107.725 7.92415 107.725 2.04231Z" />
      </g>
      <g transform="translate(81 48) scale(1.900) translate(-81 -6)">
        <path fillRule="evenodd" d="M53 27 48-5 66 8 81-15 96 8 114-5 109 27Z" />
      </g>
    </svg>
  );
  if (!withWord) return mark;
  return (
    <span className={styles.pill}>
      {mark}
      Supporter
    </span>
  );
}
