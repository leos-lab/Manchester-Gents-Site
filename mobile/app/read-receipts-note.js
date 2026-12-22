import { StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';
import { ReadReceiptsNoteSheet } from '../src/components/chat/ReadReceiptsNote';
import { SheetHeaderRow } from '../src/components/ShortSheetHeader';
import { colors, space } from '../src/theme';

// The one-time note about read receipts, a short sheet opened from the Chats
// tab (src/components/chat/ReadReceiptsNote.js). Android's form sheets have no
// header, so its title and way out are drawn here. "Close", not "Cancel":
// closing keeps what was chosen, as Done does.
export default function ReadReceiptsNoteRoute() {
  const router = useRouter();
  if (process.env.EXPO_OS !== 'android') return <ReadReceiptsNoteSheet />;
  return (
    <View style={styles.sheet}>
      <SheetHeaderRow title="Read receipts" label="Close" onPress={() => router.back()} style={styles.header} />
      <ReadReceiptsNoteSheet />
    </View>
  );
}

const styles = StyleSheet.create({
  sheet: { backgroundColor: colors.navy },
  header: { paddingHorizontal: space.xl, paddingTop: space.md }
});
