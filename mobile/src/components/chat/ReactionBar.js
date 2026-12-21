import { StyleSheet, Text, View } from 'react-native';
import { PressableScale } from '../Motion';
import { Icon } from '../Icon';
import { QUICK_REACTIONS, reactLabel } from '../../lib/reactions';
import { colors, radius, space } from '../../theme';

// The quick reactions (❤️ 👍 😂 😮 😢 🥃) and a + for the full picker. Your
// current reaction is ringed in gold; picking it again takes it off (the
// chat decides that, `onPick` just says what was tapped). On Android it sits
// at the top of a message's action sheet (showActions' header); iOS puts
// the same six in the native context menu (MessageMenu.ios.js).
//   mine     your reaction to the message, or null
//   onPick   (emoji) => void
//   onMore   () => void: opens the full picker
export function ReactionBar({ mine, onPick, onMore }) {
  return (
    <View style={styles.bar} accessibilityRole="toolbar" accessibilityLabel="Reactions">
      {QUICK_REACTIONS.map(({ emoji }) => {
        const selected = emoji === mine;
        return (
          <PressableScale
            key={emoji}
            onPress={() => onPick(emoji)}
            ripple={false}
            style={[styles.button, selected && styles.selected]}
            accessibilityRole="button"
            accessibilityLabel={reactLabel(emoji)}
            accessibilityState={{ selected }}
            accessibilityHint={selected ? 'Your reaction. Tap to remove it' : undefined}
          >
            <Text style={styles.emoji} maxFontSizeMultiplier={1.2}>
              {emoji}
            </Text>
          </PressableScale>
        );
      })}
      <PressableScale onPress={onMore} ripple={false} style={[styles.button, styles.more]} accessibilityRole="button" accessibilityLabel="More emojis">
        <Icon name="plus" size={20} color={colors.gold} />
      </PressableScale>
    </View>
  );
}

// Seven across fit a 360pt-wide phone inside the sheet's padding.
const SIZE = 40;

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    alignSelf: 'stretch',
    gap: space.xs,
    padding: space.xs,
    borderRadius: radius.pill,
    backgroundColor: colors.navy,
    boxShadow: `inset 0 0 0 1px ${colors.hairline}`
  },
  button: { width: SIZE, height: SIZE, borderRadius: SIZE / 2, alignItems: 'center', justifyContent: 'center' },
  selected: { backgroundColor: colors.goldWash, boxShadow: `inset 0 0 0 2px ${colors.gold}` },
  emoji: { fontSize: 24, lineHeight: 30, textAlign: 'center' },
  more: { backgroundColor: colors.card }
});
