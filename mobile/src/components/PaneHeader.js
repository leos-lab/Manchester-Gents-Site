import { StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, space } from '../theme';

export const PANE_HEADER_HEIGHT = 52;

// Title bar for a detail pane beside a list (see SplitView). The screen's own
// header belongs to the list, so the pane's title and actions sit at the top
// of the pane, next to the content they affect. `title` can be a string or an
// element (e.g. a DM's avatar and name); `right` holds the action buttons.
export function PaneHeader({ title, right }) {
  const { left: insetLeft, right: insetRight } = useSafeAreaInsets();
  return (
    <View style={[styles.bar, { paddingLeft: space.lg + insetLeft, paddingRight: space.lg + insetRight }]}>
      <View style={styles.title}>
        {typeof title === 'string' ? (
          <Text style={styles.titleText} numberOfLines={1} accessibilityRole="header">
            {title}
          </Text>
        ) : (
          title
        )}
      </View>
      {right ? <View style={styles.right}>{right}</View> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    height: PANE_HEADER_HEIGHT,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
    backgroundColor: colors.navy
  },
  title: { flex: 1, minWidth: 0 },
  titleText: { color: colors.text, fontSize: 17, fontWeight: '600' },
  right: { flexDirection: 'row', alignItems: 'center' }
});
