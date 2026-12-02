import { StyleSheet, Text } from 'react-native';
import { colors, type } from '../theme';
import { HEADER_MAX_SCALE } from './PaneHeader';

// A sheet's title as our own text: iOS drew the system title grey while a
// sheet sat at a smaller detent (Before you come, Report, Change password,
// Add photos), so it read as disabled beside the navy Cancel (L9).
export function SheetTitle({ children }) {
  return (
    <Text style={styles.title} numberOfLines={1} accessibilityRole="header" maxFontSizeMultiplier={HEADER_MAX_SCALE}>
      {children}
    </Text>
  );
}

const styles = StyleSheet.create({
  title: { ...type.headline, color: colors.text }
});
