import { Pressable, StyleSheet, Text } from 'react-native';
import { colors, space, type } from '../../theme';

// Under your latest message: "Read 9.41pm", "Read by 3", "Seen by 42" or
// "Sent" (src/lib/receipts.js). Tapping it opens Message info: who has read
// it and when, and who hasn't yet.
//   text          the line
//   announcement  under an announcement card (which has wider margins)
export function ReceiptLine({ text, onPress, announcement = false }) {
  return (
    <Pressable
      onPress={onPress}
      hitSlop={8}
      style={({ pressed }) => [styles.wrap, announcement && styles.announcement, pressed && styles.pressed]}
      accessibilityRole="button"
      accessibilityLabel={text}
      accessibilityHint="Shows who has read your message"
    >
      <Text style={styles.text}>{text}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  wrap: { alignSelf: 'flex-end', marginHorizontal: space.xs, marginTop: 1 },
  announcement: { marginRight: space.lg, marginTop: -space.xs, marginBottom: space.sm },
  pressed: { opacity: 0.6 },
  text: { ...type.caption, color: colors.textFaint, fontVariant: ['tabular-nums'] }
});
