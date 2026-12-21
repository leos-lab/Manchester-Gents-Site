import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Icon } from './Icon';
import { colors, radius, ripple, space, type } from '../theme';

const ANDROID = process.env.EXPO_OS === 'android';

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
      android_ripple={ripple}
      // Android shows the ripple instead.
      style={({ pressed }) => [styles.row, pressed && !ANDROID && styles.pressed]}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
    >
      {body}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: space.sm },
  head: { gap: space.xxs, marginHorizontal: space.xs },
  title: { ...type.headline, color: colors.text },
  sub: { ...type.subhead, color: colors.textMuted },
  group: { backgroundColor: colors.card, borderRadius: radius.lg, borderCurve: 'continuous', overflow: 'hidden' },
  footer: { ...type.footnote, color: colors.textFaint, marginHorizontal: space.xs },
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
  text: { flex: 1, gap: space.xxs },
  rowTitle: { ...type.callout, color: colors.text },
  subtitle: { ...type.footnote, color: colors.textMuted },
  right: { ...type.subhead, color: colors.textMuted, fontVariant: ['tabular-nums'] },
  chevron: { width: 13, height: 13 },
  destructive: { color: colors.danger }
});
