import { ScrollView, StyleSheet } from 'react-native';
import { useRouter } from 'expo-router';
import { useAuth } from '../src/context/AuthContext';
import { ChangeEmailForm } from '../src/components/ChangeEmailForm';
import { ShortSheetHeader } from '../src/components/ShortSheetHeader';
import { ThemedText } from '../src/components/ThemedText';
import { useSheetPadding } from '../src/lib/layout';
import { fitSheet } from '../src/navigation';
import { space } from '../src/theme';

// Changing your email address, from Profile: a sheet like Change password.
export default function ChangeEmail() {
  const gutter = useSheetPadding(space.xl);
  const router = useRouter();
  const { user } = useAuth();
  return (
    <ScrollView
      style={fitSheet}
      contentContainerStyle={[styles.content, gutter]}
      contentInsetAdjustmentBehavior="never"
      keyboardShouldPersistTaps="handled"
      automaticallyAdjustKeyboardInsets
    >
      <ShortSheetHeader title="Change email address" />
      <ThemedText variant="callout" tone="muted">
        {user?.email ? `It’s ${user.email} now. ` : ''}Your nights and chats pause until you’ve opened the link we send to the new address.
      </ThemedText>
      {/* Close the sheet first, so "Check your email" replaces the tabs, not the sheet. */}
      <ChangeEmailForm onDone={() => router.back()} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { paddingTop: space.xl, paddingBottom: space.xl, gap: space.lg }
});
