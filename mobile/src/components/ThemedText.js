import { Text } from 'react-native';
import { colors, type, DISPLAY_MAX_SCALE } from '../theme';

const TONES = {
  default: colors.text,
  soft: colors.textSoft,
  muted: colors.textMuted,
  faint: colors.textFaint,
  gold: colors.gold,
  danger: colors.danger,
  dangerSoft: colors.dangerSoft,
  navy: colors.navy
};

// Text in a step of the type ramp (src/theme.js `type`) and a tone. Screens
// use this rather than setting font sizes. Thelorin steps (display*) stop
// growing at DISPLAY_MAX_SCALE so the big sentences still fit at large
// Dynamic Type sizes.
//   variant  a key of `type` (body by default)
//   tone     default | soft | muted | faint | gold | danger | dangerSoft | navy
//   weight   override the step's weight ('600' for a label in body size)
export function ThemedText({ variant = 'body', tone = 'default', weight, style, ...props }) {
  const display = variant.startsWith('display');
  return (
    <Text
      maxFontSizeMultiplier={display ? DISPLAY_MAX_SCALE : undefined}
      {...props}
      style={[type[variant] || type.body, { color: TONES[tone] || TONES.default }, weight && { fontWeight: weight }, style]}
    />
  );
}
