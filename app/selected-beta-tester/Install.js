'use client';

import { useState } from 'react';
import Button, { ButtonRow } from '@/components/ui/Button';
import Field from '@/components/ui/Field';
import FormMessage from '@/components/ui/FormMessage';
import NumberedSteps from '@/components/ui/NumberedSteps';
import { call } from '@/components/admin/request';
import { friendlyError } from '@/lib/friendlyError';
import { ANDROID_JOIN_URL } from '@/lib/testerTasks';
import styles from './page.module.css';

function IPhone({ url }) {
  if (!url) return <p className={styles.quiet}>The iPhone app isn’t ready to install yet. You can start on the website.</p>;
  return (
    <>
      <NumberedSteps label="Installing it on an iPhone" className={styles.steps}>
        <li>
          <b>Install TestFlight</b> from the App Store. It’s Apple’s app for trying things early.{' '}
          <a href="https://apps.apple.com/app/testflight/id899247664" target="_blank" rel="noopener noreferrer">
            Get TestFlight
          </a>
        </li>
        <li>
          <b>Tap the button below</b> on your iPhone, then <b>Accept</b> and <b>Install</b>.
        </li>
        <li>
          <b>Open MCR Gents</b> and sign in.
        </li>
      </NumberedSteps>
      <Button href={url}>Install with TestFlight</Button>
    </>
  );
}

// Google Play only shows the test app to accounts it's been told about. With a
// testers group they add themselves; without one, an admin adds them by hand.
function Android({ url, group, google }) {
  const [state, setState] = useState({ email: google.email, added: google.added, asking: !google.email });
  const [email, setEmail] = useState(google.email);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  if (!url) return <p className={styles.quiet}>The Android app isn’t ready to install yet. You can start on the website.</p>;

  if (group || (state.added && !state.asking)) {
    return (
      <>
        <NumberedSteps label="Installing it on Android" className={styles.steps}>
          {group ? (
            <li>
              <b>Join the testers group</b> with the Google account on your phone.{' '}
              <a href={group} target="_blank" rel="noopener noreferrer">
                Join the group
              </a>
            </li>
          ) : null}
          <li>
            <b>Tap the button below</b> on your phone, then <b>Install</b>.
          </li>
          <li>
            <b>Open MCR Gents</b> and sign in.
          </li>
        </NumberedSteps>
        <Button href={url}>Get it on Google Play</Button>
        <p>
          Google Play can’t find the app?{' '}
          <a href={ANDROID_JOIN_URL} target="_blank" rel="noopener noreferrer">
            Become a tester
          </a>{' '}
          first, then try again.
        </p>
      </>
    );
  }

  const send = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const saved = await call('/api/v1/tester/google-account', { method: 'POST', body: { email } });
      setState({ email: saved.email, added: saved.added, asking: false });
    } catch (err) {
      setError(friendlyError(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <NumberedSteps label="Installing it on Android" className={styles.steps}>
        <li>
          <b>Tell us the Google account on your phone.</b> Google Play only shows the test app to accounts we’ve added.
        </li>
        <li>
          <b>We’ll email you a link</b>, usually the same day.
        </li>
        <li>
          <b>Install MCR Gents</b> and sign in.
        </li>
      </NumberedSteps>
      {state.asking ? (
        <form onSubmit={send} className={styles.google}>
          <Field label="Google account email" type="email" required maxLength={200} autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
          <ButtonRow>
            <Button type="submit" disabled={busy}>
              {busy ? 'Sending…' : 'Add me'}
            </Button>
          </ButtonRow>
          <FormMessage tone="error">{error}</FormMessage>
        </form>
      ) : (
        <div role="status">
          <p className={styles.sentLine}>Thanks. We’ll email you the link once {state.email} is added.</p>
          <button type="button" className={styles.textButton} onClick={() => setState({ ...state, asking: true })}>
            Use a different account
          </button>
        </div>
      )}
    </>
  );
}

export default function Install({ links, google, android = false }) {
  const [phone, setPhone] = useState(android || google.email ? 'android' : 'ios');
  return (
    <section className={styles.install} id="install">
      <div>
        <h2 tabIndex={-1}>You’re already approved</h2>
        <p className={styles.quiet}>There’s nothing to request. Install the test app, then sign in with your usual Manchester Gents email and password.</p>
        <p className={styles.quiet}>It needs an iPhone on iOS 16.4 or later, or an Android phone on Android 7 or later.</p>
      </div>
      <div>
        <div className={styles.phones} role="group" aria-label="Your phone">
          {[
            ['ios', 'iPhone'],
            ['android', 'Android']
          ].map(([key, label]) => (
            <button key={key} type="button" aria-pressed={phone === key} onClick={() => setPhone(key)}>
              {label}
            </button>
          ))}
        </div>
        {phone === 'ios' ? <IPhone url={links.ios} /> : <Android url={links.android} group={links.androidGroup} google={google} />}
      </div>
    </section>
  );
}
