'use client';

import { useEffect } from 'react';
import styles from './support.module.css';

// The club's logo, large. A supporter's has the badge's crown on it.
//   crowned  with the crown
//   settle   the crown drops into place, once: they've just joined
export default function SupportEmblem({ crowned = false, settle = false }) {
  // ?thanks=1 has done its job, so a refresh doesn't play it again.
  useEffect(() => {
    if (settle) window.history.replaceState(null, '', '/support-the-club');
  }, [settle]);

  return (
    <div className={styles.emblem} aria-hidden="true">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/images/Logo.svg" alt="" width={162} height={194} />
      {crowned ? (
        // The logo sits at 0 0 in this box, 162 by 194.
        <svg viewBox="-34 -66 230 270" fill="currentColor" className={settle ? `${styles.crown} ${styles.settle}` : styles.crown}>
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
