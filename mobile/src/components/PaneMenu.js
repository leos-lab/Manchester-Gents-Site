import { Pressable, StyleSheet } from 'react-native';
import { showActions } from '../lib/actionSheet';
import { Icon } from './Icon';
import { colors, space } from '../theme';

// Android (and anywhere without SwiftUI): the pane's "…" opens the list of
// actions (PaneMenu.ios.js is the native pull-down menu).
export function PaneMenu({ items, label = 'More', title }) {
  if (!items?.length) return null;
  return (
    <Pressable onPress={() => showActions({ title, items })} hitSlop={12} accessibilityRole="button" accessibilityLabel={label} style={styles.more}>
      <Icon name="ellipsis.circle" size={22} color={colors.gold} />
    </Pressable>
  );
}

const styles = StyleSheet.create({ more: { padding: space.xs } });
