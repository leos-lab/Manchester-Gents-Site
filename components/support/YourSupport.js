'use client';

import { useState } from 'react';
import styles from './support.module.css';
import SupporterPanel from './SupporterPanel';
import { takeFocus } from './takeFocus';

// A member's own support, on /support-the-club and their profile: the panel for
// a supporter, `children` for anyone else. When their support ends here, a line
// above says so. It outlives the panel and the page's refresh.
//   support, name, avatarUrl, justJoined, inSection   as SupporterPanel has them
export default function YourSupport({ support, name, avatarUrl, justJoined = false, inSection = false, children }) {
  const [over, setOver] = useState(null); // { words, since: when the support that ended had started }
  // The page may still have the support that ended. One that started at another
  // time means they've joined again.
  if (over && support && support.since !== over.since) setOver(null);

  return (
    <>
      {over ? (
        <p ref={takeFocus} tabIndex={-1} className={styles.over}>
          {over.words}
        </p>
      ) : null}
      <div className={inSection ? styles.below : styles.act}>
        {support && !over ? (
          <SupporterPanel
            support={support}
            name={name}
            avatarUrl={avatarUrl}
            justJoined={justJoined}
            inSection={inSection}
            onOver={(words) => setOver({ words, since: support.since })}
          />
        ) : (
          children
        )}
      </div>
    </>
  );
}
