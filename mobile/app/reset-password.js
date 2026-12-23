import { useEffect, useState } from 'react';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useAuth } from '../src/context/AuthContext';
import { api } from '../src/lib/api';
import { Button } from '../src/components/Button';
import { Field } from '../src/components/Form';
import { LinkScreen, useLinkScreen } from '../src/components/LinkScreen';
import { ThemedText } from '../src/components/ThemedText';

const MIN_LENGTH = 8;

// Where the "Reset your password" link opens when the app is on the phone. As
// on the website: a new password, then straight in with it. Opening the link
// changes nothing by itself.
// A newer link opened over this one starts afresh (its own `key`).
export default function ResetPassword() {
  const { token } = useLocalSearchParams();
  return <NewPassword key={token} token={token} />;
}

function NewPassword({ token }) {
  const router = useRouter();
  const { signedIn, signIn, signOut } = useAuth();
  const { leave, toStart, toSignIn } = useLinkScreen();
  const [view, setView] = useState(token ? 'form' : 'expired'); // 'form' | 'expired' | 'saved'
  const [next, setNext] = useState('');
  const [again, setAgain] = useState('');
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);

  // Say so before they've typed a password. If it can't be checked, saving will.
  useEffect(() => {
    if (!token) return undefined;
    let gone = false;
    api
      .checkResetLink(String(token))
      .then(({ valid }) => !gone && !valid && setView('expired'))
      .catch(() => {});
    return () => {
      gone = true;
    };
  }, [token]);

  const save = async () => {
    if (busy) return;
    const problems = {};
    if (next.length < MIN_LENGTH) problems.next = `Use at least ${MIN_LENGTH} characters.`;
    if (again !== next) problems.again = 'This doesn’t match the new password.';
    setErrors(problems);
    if (Object.keys(problems).length) return;
    setBusy(true);
    try {
      const { identifier } = await api.resetPassword(String(token), next);
      // Whoever was signed in here has just been signed out by the change (or
      // is somebody else), so finish that before signing in.
      if (signedIn) await signOut();
      try {
        await signIn(identifier, next);
      } catch {
        setView('saved');
        return;
      }
      toStart();
    } catch (error) {
      setErrors({ form: error.message });
    } finally {
      setBusy(false);
    }
  };

  if (view === 'saved') {
    return (
      <LinkScreen sentence="You’re all set." title="Password saved">
        <ThemedText variant="callout">Sign in with your new password.</ThemedText>
        <Button title="Sign in" onPress={toSignIn} />
      </LinkScreen>
    );
  }
  if (view === 'expired') {
    return (
      <LinkScreen sentence="Let’s try again." title="That link has run out">
        <ThemedText variant="callout">Reset links work once, and only for a short while. We can email you a new one.</ThemedText>
        <Button title="Email me a new link" onPress={() => router.push('/forgot-password')} />
        <Button title="Not now" variant="ghost" onPress={leave} />
      </LinkScreen>
    );
  }
  return (
    <LinkScreen sentence="Nearly there." title="Set a new password">
      <ThemedText variant="callout">You’ll be signed in here straight after. Anywhere else will ask for the new password.</ThemedText>
      <Field
        label="New password"
        hint={`At least ${MIN_LENGTH} characters.`}
        value={next}
        onChangeText={setNext}
        secureTextEntry
        autoComplete="new-password"
        textContentType="newPassword"
        error={errors.next}
      />
      <Field
        label="Type it again"
        value={again}
        onChangeText={setAgain}
        secureTextEntry
        autoComplete="new-password"
        textContentType="newPassword"
        returnKeyType="go"
        onSubmitEditing={save}
        error={errors.again}
      />
      {errors.form ? (
        <ThemedText variant="subhead" tone="danger" accessibilityLiveRegion="polite">
          {errors.form}
        </ThemedText>
      ) : null}
      <Button title="Save and sign in" onPress={save} loading={busy} />
      <Button title="Not now" variant="ghost" onPress={leave} disabled={busy} />
    </LinkScreen>
  );
}
