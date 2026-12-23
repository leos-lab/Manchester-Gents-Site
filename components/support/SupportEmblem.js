'use client';

import { useEffect, useState } from 'react';
import styles from './support.module.css';

// The crown has dropped since the page was loaded. Set only in the browser.
let dropped = false;

// The club's logo, large. A supporter's has the badge's crown on it.
//   crowned  with the crown
//   settle   the crown drops into place, once: they've just joined
export default function SupportEmblem({ crowned = false, settle = false }) {
  // Settled when it first appears: a refresh doesn't cut the drop short, and
  // coming back to this page with the Back button doesn't play it again.
  const [drops] = useState(() => settle && !dropped);

  // ?thanks=1 has done its job, so it goes from the address. Not at once: on a
  // full page load this runs before Next's router is listening to the address,
  // which would break the Back button and bring ?thanks=1 back at a refresh.
  useEffect(() => {
    if (!drops) return undefined;
    const later = setTimeout(() => {
      dropped = true;
      window.history.replaceState(null, '', '/support-the-club');
    });
    return () => clearTimeout(later);
  }, [drops]);

  return (
    <div className={styles.emblem} aria-hidden="true">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/images/Logo.svg" alt="" width={162} height={194} />
      {crowned ? (
        // The logo sits at 0 0 in this box, 162 by 194.
        <svg viewBox="-34 -66 230 270" fill="currentColor" className={drops ? `${styles.crown} ${styles.settle}` : styles.crown}>
          <path
            transform="translate(0 -36)"
            fillRule="evenodd"
            d="M53 27 48-5 66 8 81-15 96 8 114-5 109 27ZM58.500 21 55.500 5 67.500 14 81-6 94.500 14 106.500 5 103.500 21Z"
          />
        </svg>
      ) : null}
    </div>
  );
}
