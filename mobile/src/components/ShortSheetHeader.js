import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { colors, space, type } from '../theme';
import { SheetCancel } from './SheetCancel';
import { SheetTitle } from './SheetTitle';

// The way out of a short sheet (fitSheetOptions in navigation.js), first in
// its scroll view. iOS shows the route's title and a Cancel in the sheet's
// own header; Android's form sheets have no header, so this draws both.
export function ShortSheetHeader({ title }) {
  const router = useRouter();
  if (process.env.EXPO_OS !== 'android') return <SheetCancel />;
  return <SheetHeaderRow title={title} onPress={() => router.back()} />;
}

export function SheetHeaderRow({ title, label = 'Cancel', onPress, style }) {
  return (
    <View style={[styles.row, style]}>
      <Pressable onPress={onPress} hitSlop={12} style={styles.button} accessibilityRole="button">
        <Text style={styles.label}>{label}</Text>
      </Pressable>
      <View style={styles.title}>
        <SheetTitle>{title}</SheetTitle>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space.lg },
  button: { minHeight: 48, justifyContent: 'center' },
  label: { ...type.body, color: colors.gold },
  title: { flex: 1 }
});
