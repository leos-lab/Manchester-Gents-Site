'use client';

import { useCallback, useEffect, useState } from 'react';
import { buttonClass } from '@/components/ui/Button';
import { DISMISSED_KEY, HOME_SCREEN_TEXT, TURN_ON_TEXT, bannerView, isAppleMobile, isStandalone } from '@/lib/webNotify';
import { getPublicKey, notifyOwner, pushSupported, subscribeAndSave } from '@/lib/webPushClient';
import styles from './ChatApp.module.css';

// Chat's one-time offer of browser notifications (the spec's "Turn on
// notifications"), at the top of the chats list. The rules are bannerView in
// lib/webNotify.js:
//   - hidden where the browser can't, once the browser has been asked,
//     after "Not now" (localStorage mg.notify.dismissed), and while web push
//     is off (no public key);
//   - allowed in this browser but for another member (a shared computer:
//     localStorage mg.notify.owner isn't this member), it's offered with the
//     same words, and a tap subscribes without asking the browser again;
//   - on iPhone and iPad in a browser tab, where Apple only allows
//     notifications for a site opened from the Home Screen, it explains how
//     to add it instead;
//   - it waits for the read receipts note (`waiting`), and only appears when
//     no other dialog or message menu is open. Once on screen it stays put.
// It asks the browser's permission only when tapped, never on page load.
// Denied: it goes, and doesn't ask again. The browser's prompt closed
// without an answer: it goes for this visit. Subscribing or saving failed:
// it says so and can be tried again.

const ERROR = 'Couldn’t turn on notifications. Please try again.';
const OTHERS_OPEN = 'dialog[open], details[data-pop][open]';

// Whether this browser's notifications are this member's; unknown (storage
// blocked) leaves the banner hidden, as nothing could be remembered anyway.
const ownedBy = (owner, userId) => (owner === undefined ? undefined : owner === userId);

function askPermission() {
  // Older Safari only has the callback form.
  return new Promise((resolve) => {
    const asked = Notification.requestPermission(resolve);
    if (asked && typeof asked.then === 'function') asked.then(resolve, () => resolve(Notification.permission));
  });
}

export default function NotificationsBanner({ userId, waiting = false }) {
  const [env, setEnv] = useState(null);
  const [dismissed, setDismissed] = useState(false);
  const [publicKey, setPublicKey] = useState(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [closed, setClosed] = useState(false);
  const [othersOpen, setOthersOpen] = useState(true);
  const [onScreen, setOnScreen] = useState(false);

  // What this browser is, read once it's in the browser (so the server's
  // render and the first one match). The key is only fetched if it may show.
  useEffect(() => {
    let cancelled = false;
    let wasDismissed = false;
    try {
      wasDismissed = window.localStorage.getItem(DISMISSED_KEY) === '1';
    } catch {
      // Storage blocked: it can't be remembered, so it's offered again.
    }
    const next = {
      supported: pushSupported(),
      permission: 'Notification' in window ? Notification.permission : undefined,
      // Allowed here: whether it's this member's (lib/webPushClient.js removes
      // anyone else's on load).
      subscribed: 'Notification' in window && Notification.permission === 'granted' ? ownedBy(notifyOwner(), userId) : undefined,
      appleMobile: isAppleMobile({ userAgent: navigator.userAgent, platform: navigator.platform, maxTouchPoints: navigator.maxTouchPoints || 0 }),
      standalone: isStandalone({
        navigatorStandalone: navigator.standalone,
        displayModeStandalone: Boolean(window.matchMedia?.('(display-mode: standalone)').matches)
      })
    };
    setEnv(next);
    setDismissed(wasDismissed);
    if (bannerView({ ...next, dismissed: wasDismissed, publicKey: 'unknown yet' }) === 'hidden') return undefined;
    getPublicKey()
      .then((key) => !cancelled && setPublicKey(key))
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [userId]);

  // What it would show if nothing else were first. While it's turning on
  // (permission granted, still saving), it stays.
  const candidate = env ? bannerView({ ...env, dismissed, publicKey, waiting: false, failed: failed || busy, closed }) : 'hidden';
  const due = candidate !== 'hidden' && !waiting && !onScreen;

  // Another dialog or a message menu is open: wait until there's none.
  // Watched only while it's due to appear.
  useEffect(() => {
    if (!due) return undefined;
    const check = () => setOthersOpen(Boolean(document.querySelector(OTHERS_OPEN)));
    check();
    const observer = new MutationObserver(check);
    observer.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['open'] });
    return () => observer.disconnect();
  }, [due]);

  const view = waiting || (!onScreen && othersOpen) ? 'hidden' : candidate;

  useEffect(() => {
    if (view !== 'hidden' && !onScreen) setOnScreen(true);
  }, [view, onScreen]);

  const turnOn = useCallback(async () => {
    setBusy(true);
    setFailed(false);
    try {
      const permission = Notification.permission === 'default' ? await askPermission() : Notification.permission;
      setEnv((e) => ({ ...e, permission }));
      if (permission === 'default') setClosed(true);
      if (permission !== 'granted') return;
      await subscribeAndSave(publicKey, { owner: userId });
      setEnv((e) => ({ ...e, subscribed: true }));
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }, [publicKey, userId]);

  const notNow = () => {
    try {
      window.localStorage.setItem(DISMISSED_KEY, '1');
    } catch {
      // Hidden for this visit only.
    }
    setDismissed(true);
  };

  if (view === 'hidden') return null;
  const homeScreen = view === 'homeScreen';
  return (
    <section className={styles.notify} aria-label="Notifications">
      {homeScreen ? (
        <>
          <p className={styles.notifyTitle}>{HOME_SCREEN_TEXT}</p>
          <p className={styles.notifyText}>Tap Share, then Add to Home Screen. Open Manchester Gents from your Home Screen to turn them on there.</p>
        </>
      ) : (
        <p className={styles.notifyText}>Hear about new messages when chat isn’t open.</p>
      )}
      {failed ? (
        <p className={styles.notifyError} role="alert">
          {ERROR}
        </p>
      ) : null}
      <div className={styles.notifyButtons}>
        {homeScreen ? null : (
          <button type="button" className={buttonClass({ size: 'sm' })} onClick={turnOn} disabled={busy}>
            {busy ? 'Turning on…' : TURN_ON_TEXT}
          </button>
        )}
        <button type="button" className={buttonClass({ variant: 'line', size: 'sm' })} onClick={notNow} disabled={busy}>
          Not now
        </button>
      </div>
    </section>
  );
}
