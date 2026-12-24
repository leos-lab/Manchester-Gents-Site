import { useEffect, useRef, useState } from 'react';
import { StyleSheet } from 'react-native';
import { Alert } from '../src/lib/alert';
import { useNavigation, useRouter } from 'expo-router';
import { api } from '../src/lib/api';
import { closeSheet } from '../src/lib/closeSheet';
import { useAuth } from '../src/context/AuthContext';
import { useSheetPadding } from '../src/lib/layout';
import { Button } from '../src/components/Button';
import { Field } from '../src/components/Form';
import { SheetCancel } from '../src/components/SheetCancel';
import { SheetScrollView } from '../src/components/SheetScrollView';
import { formSheet } from '../src/navigation';
import { ThemedText } from '../src/components/ThemedText';
import { space } from '../src/theme';

const MIN_LENGTH = 8;

// Changing your password (POST /api/profile/password). The server signs out
// every other device and sends this one a fresh token, so you stay signed in
// here.
export default function ChangePassword() {
  const router = useRouter();
  const gutter = useSheetPadding(space.xl);
  const { replaceToken, user } = useAuth();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [again, setAgain] = useState('');
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);
  // The reply, or OK on the message, can come after Cancel.
  const navigation = useNavigation();
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const close = () => closeSheet({ mounted: mounted.current, isFocused: () => navigation.isFocused(), back: () => router.back() });

  const problems = (values = { current, next, again }) => {
    const e = {};
    if (!values.current) e.current = 'Enter your current password.';
    if (values.next.length < MIN_LENGTH) e.next = `Use at least ${MIN_LENGTH} characters.`;
    else if (values.next === values.current) e.next = 'Choose a password you haven’t used here.';
    if (values.again !== values.next) e.again = 'This doesn’t match the new password.';
    return e;
  };

  // A field's red error clears as soon as that field is right.
  const update = (key, setter) => (value) => {
    setter(value);
    setErrors((shown) => {
      if (!shown[key]) return shown;
      const values = { current, next, again, [key]: value };
      const now = problems(values);
      const { [key]: _gone, ...rest } = shown;
      return now[key] ? { ...shown, [key]: now[key] } : rest;
    });
  };

  const save = async () => {
    const e = problems();
    setErrors(e);
    if (Object.keys(e).length) return;
    setBusy(true);
    try {
      const reply = await api.changePassword(current, next);
      // Signed out meanwhile: nothing to say about staying signed in, just close.
      if (reply?.signedOut || (reply?.token && !(await replaceToken(reply.token)))) {
        close();
        return;
      }
      Alert.alert('Password changed', 'You’re still signed in here. Other phones and browsers will ask you to sign in again.', [
        { text: 'OK', onPress: close }
      ]);
    } catch (err) {
      if (err.status === 400 || err.status === 401 || err.status === 403) setErrors({ current: err.message || 'That isn’t your current password.' });
      else Alert.alert('Couldn’t change your password', err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <SheetScrollView
      style={formSheet}
      contentContainerStyle={[styles.content, gutter]}
      contentInsetAdjustmentBehavior="never"
      keyboardShouldPersistTaps="handled"
      automaticallyAdjustKeyboardInsets
    >
      <SheetCancel />
      <ThemedText variant="callout" tone="muted">
        You’ll stay signed in on this phone. Anywhere else you’re signed in will ask for the new password.
      </ThemedText>
      <Field
        label="Current password"
        value={current}
        onChangeText={update('current', setCurrent)}
        secureTextEntry
        autoComplete="current-password"
        textContentType="password"
        error={errors.current}
      />
      <ThemedText variant="subhead" tone="muted">
        Forgotten it?{' '}
        <ThemedText
          variant="subhead"
          tone="gold"
          weight="600"
          onPress={() => router.push({ pathname: '/forgot-password', params: { identifier: user?.email || '' } })}
          accessibilityRole="link"
        >
          Reset by email
        </ThemedText>
      </ThemedText>
      <Field
        label="New password"
        hint={`At least ${MIN_LENGTH} characters.`}
        value={next}
        onChangeText={update('next', setNext)}
        secureTextEntry
        autoComplete="new-password"
        textContentType="newPassword"
        error={errors.next}
      />
      <Field
        label="Type it again"
        value={again}
        onChangeText={update('again', setAgain)}
        secureTextEntry
        autoComplete="new-password"
        textContentType="newPassword"
        error={errors.again}
      />
      <Button title="Change password" onPress={save} loading={busy} />
    </SheetScrollView>
  );
}

const styles = StyleSheet.create({
  content: { paddingTop: space.xl, paddingBottom: space.xl, gap: space.lg }
});
