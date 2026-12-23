'use client';

import { useEffect, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import styles from './support.module.css';
import SupporterPanel from './SupporterPanel';
import { takeFocus } from './takeFocus';

// A member's own support, on /support-the-club and their profile: the panel for
// a supporter, `children` for anyone else. When their support ends here, a line
// above says so. It outlives the panel and the page's refresh.
//   support     getSupport()'s answer, or null
//   name, avatarUrl, justJoined, inSection   as SupporterPanel has them
export default function YourSupport({ support, name, avatarUrl, justJoined = false, inSection = false, children }) {
  const router = useRouter();
  // True until the fresh page is here. What `along` sets appears with it, not before.
  const [refreshing, startRefresh] = useTransition();
  const refresh = (along) =>
    startRefresh(() => {
      along?.();
      router.refresh();
    });

  // Our API's answer to their last change: { support, refreshed: its own refresh
  // is here, page: what that brought }. It's shown over that page, which can be
  // behind if our database failed. Any page after that is newer.
  const [answer, setAnswer] = useState(null);
  if (answer && (!support || (answer.page && answer.page !== support))) setAnswer(null);
  else if (answer?.refreshed && !answer.page) setAnswer({ ...answer, page: support });

  const [over, setOver] = useState(null); // { words, since: when the support that ended had started }
  // The page may still have the support that ended. One that started at another
  // time means they've joined again.
  if (over && support && support.since !== over.since) setOver(null);

  // Brought back by the browser just as it was, by the Back button: they may have
  // changed something since.
  useEffect(() => {
    const onShow = (event) => {
      if (!event.persisted) return;
      // Next has a listener for this too, which would throw away a refresh asked
      // for before it: ours waits its turn.
      setTimeout(() =>
        startRefresh(() => {
          setAnswer(null);
          router.refresh();
        })
      );
    };
    window.addEventListener('pageshow', onShow);
    return () => window.removeEventListener('pageshow', onShow);
  }, [router]);

  const changed = (now) => {
    setAnswer({ support: now });
    // If they change something else before it's here, that answer replaces this one.
    refresh(() => setAnswer((was) => was && { ...was, refreshed: true }));
  };
  const outdated = (along) =>
    refresh(() => {
      setAnswer(null);
      along();
    });
  const ended = (words) => {
    setAnswer(null);
    setOver({ words, since: support.since });
    refresh();
  };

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
            support={answer?.support || support}
            name={name}
            avatarUrl={avatarUrl}
            justJoined={justJoined}
            inSection={inSection}
            refreshing={refreshing}
            onChanged={changed}
            onOutdated={outdated}
            onOver={ended}
          />
        ) : (
          children
        )}
      </div>
    </>
  );
}
