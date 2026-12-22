import { useState } from 'react';
import { ScrollView, StyleSheet } from 'react-native';
import { Alert } from '../src/lib/alert';
import { useRouter } from 'expo-router';
import { useAuth } from '../src/context/AuthContext';
import { Button } from '../src/components/Button';
import { Field } from '../src/components/Form';
import { ShortSheetHeader } from '../src/components/ShortSheetHeader';
import { ThemedText } from '../src/components/ThemedText';
import { space } from '../src/theme';
import { useSheetPadding } from '../src/lib/layout';
import { fitSheet } from '../src/navigation';

// In-app account deletion (required by the App Store). A sheet sized to what's
// in it, like Change password, with a way to reset a forgotten password (L6).
export default function DeleteAccount() {
  const router = useRouter();
  const { user, deleteAccount } = useAuth();
  const gutter = useSheetPadding(space.xl);
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);

  const confirm = () =>
    Alert.alert('Delete your account?', 'This can’t be undone.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          setBusy(true);
          try {
            await deleteAccount(password);
          } catch (e) {
            Alert.alert('Couldn’t delete your account', e.message);
            setBusy(false);
          }
        }
      }
    ]);

  return (
    <ScrollView
      style={fitSheet}
      contentContainerStyle={[styles.content, gutter]}
      contentInsetAdjustmentBehavior="never"
      keyboardShouldPersistTaps="handled"
      automaticallyAdjustKeyboardInsets
    >
      <ShortSheetHeader title="Delete account" />
      <ThemedText variant="callout">
        This removes your profile, your places at nights and your photos. Messages you’ve sent stay in chats without your name. It can’t be undone.
      </ThemedText>
      <Field
        label="Your password"
        hint="To confirm it’s you."
        secureTextEntry
        value={password}
        onChangeText={setPassword}
        autoComplete="current-password"
        textContentType="password"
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
      <Button title="Delete my account" variant="danger" onPress={confirm} disabled={!password} loading={busy} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: space.xl, gap: space.xl }
});
