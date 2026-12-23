import { useEffect, useRef, useState } from 'react';
import * as Updates from 'expo-updates';
import { launchStep } from '../lib/appUpdate';
import { notificationPath } from '../lib/push';
import { reopenApp, takeOpeningNotification } from '../lib/reopenApp';
import { openedByLink, rememberDownload } from '../lib/reopenPlace';
import { UpdateScreen } from './UpdateScreen';

const LOOK_MS = 200;

// Opening the app afresh: behind the splash screen, it hears whether there's an
// update (expo-updates asks by itself). If so, UpdateScreen while it downloads,
// then the app reopens where they were headed. Otherwise straight in. The rules
// are in src/lib/appUpdate.js. Nothing inside is mounted until then, so a link
// in an email is only used once, by the new version.
export function UpdateGate({ children }) {
  const updates = Updates.useUpdates();
  const [phase, setPhase] = useState(Updates.isEnabled ? 'wait' : 'open');
  const latest = useRef(updates);
  const times = useRef({ open: null, shown: null, timed: false, reopening: false });
  useEffect(() => {
    latest.current = updates;
  }, [updates]);

  useEffect(() => {
    if (phase === 'open') return undefined;
    const t = times.current;
    const look = () => {
      if (t.reopening) return;
      const now = Date.now();
      t.open ??= now;
      if (t.shown !== null && latest.current.isUpdatePending && !t.timed) {
        t.timed = true;
        rememberDownload(now - t.shown);
      }
      const step = launchStep({ updates: latest.current, sinceOpen: now - t.open, sinceShown: t.shown === null ? null : now - t.shown });
      if (step === 'open') setPhase('open');
      if (step === 'show' && t.shown === null) {
        t.shown = now;
        setPhase('show');
      }
      if (step === 'reopen') {
        t.reopening = true;
        const response = takeOpeningNotification();
        reopenApp((response && notificationPath(response)) || openedByLink()).then((reopened) => {
          if (!reopened) setPhase('open');
        });
      }
    };
    look();
    const timer = setInterval(look, LOOK_MS);
    return () => clearInterval(timer);
  }, [phase, updates]);

  if (phase === 'open') return children;
  return phase === 'show' ? <UpdateScreen ready={updates.isUpdatePending} /> : null;
}
