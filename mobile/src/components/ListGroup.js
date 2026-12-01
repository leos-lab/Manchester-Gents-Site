import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Icon } from './Icon';
import { colors, radius, space } from '../theme';

// Grouped list in the style of iOS Settings, used across the admin screens
// and chat info. The title is a plain sentence-case heading (system font,
// cream); `sub` is an optional line under it ("Five things, most urgent first.").
export function ListGroup({ title, sub, footer, children }) {
  return (
    <View style={styles.wrap}>
      {title || sub ? (
        <View style={styles.head}>
          {title ? (
            <Text style={styles.title} accessibilityRole="header">
              {title}
            </Text>
          ) : null}
          {sub ? <Text style={styles.sub}>{sub}</Text> : null}
        </View>
      ) : null}
      <View style={styles.group}>{children}</View>
      {footer ? <Text style={styles.footer}>{footer}</Text> : null}
    </View>
  );
}

export function ListRow({ title, subtitle, symbol, symbolColor, left, right, onPress, destructive, chevron = Boolean(onPress), accessibilityLabel }) {
  const body = (
    <>
      {left || (symbol ? <Icon name={symbol} size={20} color={symbolColor || colors.gold} style={styles.icon} /> : null)}
      <View style={styles.text}>
        <Text style={[styles.rowTitle, destructive && styles.destructive]} numberOfLines={2}>
          {title}
        </Text>
        {subtitle ? (
          <Text style={styles.subtitle} numberOfLines={4}>
            {subtitle}
          </Text>
        ) : null}
      </View>
      {typeof right === 'string' || typeof right === 'number' ? <Text style={styles.right}>{right}</Text> : right}
      {/* The system chevron (SF Symbol / Material), not a text "›". */}
      {chevron ? <Icon name="chevron.right" size={13} color={colors.textFaint} style={styles.chevron} /> : null}
    </>
  );
  if (!onPress) return <View style={styles.row}>{body}</View>;
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [styles.row, pressed && styles.pressed]}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
    >
      {body}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: space.sm },
  head: { gap: 2, marginHorizontal: space.xs },
  title: { color: colors.text, fontSize: 17, fontWeight: '600' },
  sub: { color: colors.textMuted, fontSize: 14, lineHeight: 19 },
  group: { backgroundColor: colors.card, borderRadius: radius.lg, borderCurve: 'continuous', overflow: 'hidden' },
  footer: { color: colors.textFaint, fontSize: 13, marginHorizontal: space.xs, lineHeight: 18 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingHorizontal: space.lg,
    paddingVertical: space.md,
    minHeight: 52,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border
  },
  pressed: { backgroundColor: colors.cardPressed },
  icon: { width: 24, height: 24 },
  text: { flex: 1, gap: 2 },
  rowTitle: { color: colors.text, fontSize: 16 },
  subtitle: { color: colors.textMuted, fontSize: 13, lineHeight: 18 },
  right: { color: colors.textMuted, fontSize: 15, fontVariant: ['tabular-nums'] },
  chevron: { width: 13, height: 13 },
  destructive: { color: colors.danger }
});
