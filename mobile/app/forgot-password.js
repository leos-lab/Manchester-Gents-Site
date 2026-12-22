import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { api } from '../src/lib/api';
import { useSheetPadding } from '../src/lib/layout';
import { Button } from '../src/components/Button';
import { SheetCancel } from '../src/components/SheetCancel';
import { SheetScrollView } from '../src/components/SheetScrollView';
import { Field } from '../src/components/Form';
import { colors, space, type } from '../src/theme';

// Emails a reset link (the same one the website sends); the link opens the
// website's reset page.
export default function ForgotPassword() {
  const router = useRouter();
  const gutter = useSheetPadding(space.xl);
  // ?identifier= prefills it (from Change password, the member's email).
  const params = useLocalSearchParams();
  const [identifier, setIdentifier] = useState(typeof params.identifier === 'string' ? params.identifier : '');
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState(null);

  const submit = async () => {
    if (busy) return;
    if (identifier.trim().length < 2) {
      setError('Enter your email or Instagram username.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await api.forgotPassword(identifier.trim());
      setSent(true);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <SheetScrollView style={styles.screen} contentContainerStyle={[styles.content, gutter]} keyboardShouldPersistTaps="handled">
      <SheetCancel />
      {sent ? (
        <View style={styles.done}>
          <Text style={styles.text}>
            If there’s an account for {identifier.trim()}, we’ve emailed a link to reset your password. It may take a minute to arrive.
          </Text>
          <Button title="Done" onPress={() => router.back()} />
        </View>
      ) : (
        <>
          <Text style={styles.text}>Enter the email or Instagram username you joined with and we’ll email you a reset link.</Text>
          {/* Labelled as on Sign in (L1). */}
          <Field
            label="Email or Instagram username"
            autoCapitalize="none"
            autoCorrect={false}
            autoComplete="username"
            keyboardType="email-address"
            value={identifier}
            onChangeText={setIdentifier}
            returnKeyType="send"
            onSubmitEditing={submit}
            autoFocus
          />
          {error ? <Text style={styles.error}>{error}</Text> : null}
          <Button title="Email me a link" onPress={submit} loading={busy} />
        </>
      )}
    </SheetScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.navy },
  content: { padding: space.xl, gap: space.lg },
  done: { gap: space.xl },
  text: { ...type.callout, color: colors.text, lineHeight: 23 },
  error: { ...type.subhead, color: colors.danger }
});
