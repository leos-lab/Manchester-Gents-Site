import { ActivityIndicator, Pressable, StyleSheet, Text } from 'react-native';
import { colors, radius, shadows, space, type, ripple } from '../theme';

const ANDROID = process.env.EXPO_OS === 'android';

// The app's button. No haptic of its own: the screen fires one when the
// press commits something (an RSVP, a send), not on every tap.
//   variant  primary (gold) | secondary | outline (the second button on a
//            cover) | ghost (gold text) | danger | dangerOutline (danger on a
//            cover) | dangerPrimary (danger, when it's the answer they've given)
//   size     md | sm (a row of smaller buttons)
export function Button({ title, onPress, variant = 'primary', size = 'md', loading = false, disabled = false, style, accessibilityHint }) {
  const v = VARIANTS[variant] || VARIANTS.primary;
  return (
    <Pressable
      accessibilityRole="button"
      // Always said here, not left to the words inside: while it's busy those
      // are a spinner, and Android then named the button "busy" and kept that
      // name afterwards. Now it's "Sign in, busy", then "Sign in".
      accessibilityLabel={title}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled: disabled || loading, busy: loading }}
      disabled={disabled || loading}
      onPress={onPress}
      android_ripple={ripple}
      style={({ pressed }) => [
        styles.base,
        size === 'sm' && styles.small,
        v.container,
        // Android shows the ripple instead.
        pressed && !ANDROID && styles.pressed,
        loading && styles.disabled,
        disabled && !loading && (v.disabled ? v.disabled.container : styles.disabled),
        style
      ]}
    >
      {loading ? <ActivityIndicator color={v.text.color} /> : <Text style={[styles.label, v.text, disabled && v.disabled?.text]}>{title}</Text>}
    </Pressable>
  );
}

const VARIANTS = {
  // Disabled, the gold button keeps its shape as a faint gold outline with
  // faint gold words: a see-through gold fill over navy read as muddy olive.
  primary: {
    container: { backgroundColor: colors.gold },
    text: { color: colors.navy },
    disabled: { container: { backgroundColor: 'transparent', boxShadow: shadows.goldEdge }, text: { color: colors.goldFaint } }
  },
  secondary: {
    container: { backgroundColor: colors.card, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border },
    text: { color: colors.text }
  },
  danger: { container: { backgroundColor: colors.dangerFill }, text: { color: colors.danger } },
  dangerOutline: { container: { backgroundColor: 'transparent', boxShadow: shadows.dangerEdge }, text: { color: colors.danger } },
  dangerPrimary: { container: { backgroundColor: colors.danger }, text: { color: colors.navy } },
  ghost: { container: { backgroundColor: 'transparent' }, text: { color: colors.gold } },
  outline: { container: { backgroundColor: 'transparent', boxShadow: shadows.outline }, text: { color: colors.text } }
};

const styles = StyleSheet.create({
  base: {
    minHeight: 50,
    borderRadius: radius.pill,
    paddingHorizontal: space.xl,
    alignItems: 'center',
    justifyContent: 'center',
    // Keeps Android's ripple inside the pill.
    overflow: 'hidden'
  },
  small: { minHeight: 42, paddingHorizontal: space.lgx },
  label: { ...type.headline, textAlign: 'center' },
  pressed: { opacity: 0.8, transform: [{ scale: 0.985 }] },
  disabled: { opacity: 0.4 }
});
