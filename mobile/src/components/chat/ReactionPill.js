import { useEffect, useRef } from 'react';
import { Pressable, StyleSheet, Text } from 'react-native';
import Animated, { Easing, ReduceMotion, useAnimatedStyle, useReducedMotion, useSharedValue, withSequence, withTiming } from 'react-native-reanimated';
import { pillEmojis, pillLabel } from '../../lib/reactions';
import { colors, motion, radius, space, type } from '../../theme';

const EASE_OUT = Easing.bezier(...motion.easeOut);

// Under a bubble's corner: up to three of its reactions and how many in all
// ("❤️😂 4"), outlined in gold when one of them is yours. Hidden with none.
// It pops a little when the count changes (not when the chat first loads),
// and stays still with Reduce Motion on. Tapping it shows who reacted.
//   reactions  the server's summary { counts, total, mine }
//   align      'flex-end' under your own bubbles, 'flex-start' under others'
export function ReactionPill({ reactions, onPress, align = 'flex-start' }) {
  const total = reactions?.total || 0;
  const reduced = useReducedMotion();
  const scale = useSharedValue(1);
  const last = useRef(total);
  useEffect(() => {
    if (last.current === total) return;
    last.current = total;
    if (reduced || !total) return;
    scale.set(
      withSequence(
        withTiming(1.15, { duration: motion.fast, easing: EASE_OUT, reduceMotion: ReduceMotion.System }),
        withTiming(1, { duration: motion.fast, easing: EASE_OUT, reduceMotion: ReduceMotion.System })
      )
    );
  }, [total, reduced, scale]);
  const animated = useAnimatedStyle(() => ({ transform: [{ scale: scale.get() }] }));
  if (!total) return null;
  return (
    <Animated.View style={[styles.wrap, { alignSelf: align }, align === 'flex-end' ? styles.mine : styles.theirs, animated]}>
      <Pressable
        onPress={onPress}
        hitSlop={8}
        style={({ pressed }) => [styles.pill, reactions.mine && styles.outlined, pressed && styles.pressed]}
        accessibilityRole="button"
        accessibilityLabel={pillLabel(reactions)}
      >
        <Text style={styles.emojis} maxFontSizeMultiplier={1.3}>
          {pillEmojis(reactions).join('')}
        </Text>
        <Text style={styles.count} maxFontSizeMultiplier={1.3}>
          {total}
        </Text>
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  // Overlaps the bubble's bottom edge, tucked in from its corner.
  wrap: { marginTop: -space.sm, zIndex: 1 },
  mine: { marginRight: space.sm },
  theirs: { marginLeft: space.sm },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.xs,
    minHeight: 24,
    paddingHorizontal: space.sm - 1,
    paddingVertical: space.xxs,
    borderRadius: radius.pill,
    backgroundColor: colors.bubbleTheirsSolid,
    boxShadow: `0 0 0 2px ${colors.navy}`
  },
  // Yours among them: a gold edge inside the navy gap.
  outlined: { boxShadow: `0 0 0 2px ${colors.navy}, inset 0 0 0 1.5px ${colors.gold}` },
  pressed: { opacity: 0.75 },
  emojis: { fontSize: 14, lineHeight: 18 },
  count: { ...type.caption, color: colors.text, fontWeight: '600', fontVariant: ['tabular-nums'] }
});
