import { useState } from 'react';
import { Alert, ScrollView, StyleSheet, Text, TextInput } from 'react-native';
import { useAuth } from '../src/context/AuthContext';
import { Button } from '../src/components/Button';
import { SheetCancel } from '../src/components/SheetCancel';
import { colors, radius, space, type } from '../src/theme';
import { useSheetPadding } from '../src/lib/layout';
import { useKeyboardDone } from '../src/components/KeyboardDone';

// In-app account deletion (required by the App Store).
export default function DeleteAccount() {
  const keyboard = useKeyboardDone();
  const { deleteAccount } = useAuth();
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
    <ScrollView style={styles.screen} contentContainerStyle={[styles.content, useSheetPadding(space.xl)]} keyboardShouldPersistTaps="handled">
      <SheetCancel />
      <Text style={styles.text}>
        This removes your profile, your places at nights and your photos. Messages you’ve sent stay in chats without your name. It can’t be undone.
      </Text>
      <Text style={styles.hint}>Enter your password to confirm it’s you.</Text>
      <TextInput
          {...keyboard.inputProps}
        style={styles.input}
        accessibilityLabel="Your password"
        placeholder="Your password"
        placeholderTextColor={colors.textFaint}
        secureTextEntry
        value={password}
        onChangeText={setPassword}
        textContentType="password"
      />
        {keyboard.bar}
      <Button title="Delete my account" variant="danger" onPress={confirm} disabled={!password} loading={busy} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.navy },
  content: { padding: space.xl, gap: space.xl },
  text: { ...type.callout, color: colors.text },
  hint: { ...type.subhead, color: colors.textMuted, marginBottom: -space.md },
  input: { backgroundColor: colors.card, borderRadius: radius.md, borderCurve: 'continuous', color: colors.text, ...type.callout, paddingHorizontal: space.lg, paddingVertical: 13 }
});
