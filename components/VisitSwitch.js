'use client';

import { useEffect, useState } from 'react';
import SettingRow from '@/components/ui/SettingRow';
import Switch from '@/components/ui/Switch';
import { setVisitsAllowed, visitsAllowed } from '@/lib/visitChoice';
import styles from './VisitSwitch.module.css';

const LABEL = 'Don’t count my visits';

const storage = () => {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
};

// The opt-out on the privacy page. It starts off, as the server draws it, and
// then shows what this browser has saved. With Global Privacy Control there's
// nothing to choose.
export default function VisitSwitch() {
  const [off, setOff] = useState(false);
  const [asked, setAsked] = useState(false); // by the browser itself
  const [unsaved, setUnsaved] = useState(false);

  useEffect(() => {
    setAsked(navigator.globalPrivacyControl === true);
    setOff(!visitsAllowed({ storage: storage(), navigator }));
  }, []);

  const change = (next) => {
    const saved = setVisitsAllowed(storage(), !next);
    setUnsaved(!saved);
    if (saved) setOff(next);
  };

  return (
    <SettingRow title={LABEL} className={styles.row} control={<Switch checked={off} onChange={change} disabled={asked} label={LABEL} />}>
      {asked ? (
        'Your browser already asks us not to.'
      ) : unsaved ? (
        <span role="alert" className={styles.error}>
          Your browser wouldn’t save this.
        </span>
      ) : null}
    </SettingRow>
  );
}
