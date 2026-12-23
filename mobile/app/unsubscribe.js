import { useState } from 'react';
import { useLocalSearchParams } from 'expo-router';
import { useAuth } from '../src/context/AuthContext';
import { api } from '../src/lib/api';
import { Button } from '../src/components/Button';
import { LinkScreen, useLinkScreen } from '../src/components/LinkScreen';
import { ThemedText } from '../src/components/ThemedText';

// Where "Turn them off" at the foot of an email opens when the app is on the
// phone. As on the website: it asks first, and works without signing in.
// A newer link opened over this one starts afresh (its own `key`).
export default function Unsubscribe() {
  const { t } = useLocalSearchParams();
  return <TurnOff key={t} token={t} />;
}

function TurnOff({ token }) {
  const { signedIn, refreshMe } = useAuth();
  const { leave } = useLinkScreen();
  const [done, setDone] = useState(false);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  const turnOff = async () => {
    setBusy(true);
    setError(null);
    try {
      await api.unsubscribe(String(token || ''));
      setDone(true);
      if (signedIn) refreshMe().catch(() => {});
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  if (done) {
    return (
      <LinkScreen sentence="All done." title="You’re unsubscribed">
        <ThemedText variant="callout" accessibilityLiveRegion="polite">
          We won’t email you about nights and club news any more. You can turn the emails back on in your profile.
        </ThemedText>
        <Button title="Done" onPress={leave} />
      </LinkScreen>
    );
  }
  return (
    <LinkScreen sentence="Fewer emails?" title="Turn off emails about nights?">
      <ThemedText variant="callout">
        You’ll stop getting emails about nights and club news. Account emails, like password resets, still arrive. You can turn them back on in your profile.
      </ThemedText>
      {error ? (
        <ThemedText variant="subhead" tone="danger" accessibilityLiveRegion="polite">
          {error}
        </ThemedText>
      ) : null}
      <Button title="Turn off these emails" onPress={turnOff} loading={busy} />
      <Button title="Keep them" variant="ghost" onPress={leave} disabled={busy} />
    </LinkScreen>
  );
}
