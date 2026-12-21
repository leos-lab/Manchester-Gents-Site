import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import Animated, {
  Easing,
  Extrapolation,
  interpolate,
  ReduceMotion,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withSequence,
  withSpring,
  withTiming
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import * as Haptics from 'expo-haptics';
import { colors, motion, space } from '../../theme';
import { Icon } from '../Icon';

// How far right a message is dragged to reply, in points; past it, it moves
// a quarter as far as the finger.
export const REPLY_THRESHOLD = 64;
// The screen's left edge is the back swipe's (and Android's back gesture):
// a drag starting this close to it isn't a reply.
const EDGE = 28;
// The highlight on a quoted message you've jumped to.
export const HIGHLIGHT_MS = 1200;

const EASE_OUT = Easing.bezier(...motion.easeOut);
const SNAP_BACK = { damping: 22, stiffness: 280, reduceMotion: ReduceMotion.System };

// A message's row, which can be dragged right to reply: a reply icon shows
// behind it, and a light tap at the threshold says letting go will reply.
// Only sideways drags count (a little up or down and the list scrolls
// instead), and never from the screen's edge. The same row carries the gold
// wash shown when a quote is opened (`highlighted`): it fades out over 1.2 s;
// with Reduce Motion it shows at once and goes after 1.2 s, with no fade.
// With Reduce Motion the reply icon fades in without growing.
//   enabled      the message can be replied to
//   onReply      starts the reply
//   highlighted  just jumped to: a number that changes with each jump (0
//                for none), so the same message jumped to twice washes twice
export function SwipeReply({ enabled, onReply, highlighted, children }) {
  const reduced = useReducedMotion();
  const x = useSharedValue(0);
  const armed = useSharedValue(false);
  const glow = useSharedValue(0);

  const tick = () => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
  const reply = () => onReply?.();
  const pan = usePanGesture({
    enabled: Boolean(enabled && onReply),
    maxPointers: 1,
    activeOffsetX: 14, // rightwards only
    failOffsetX: -10,
    failOffsetY: [-10, 10], // up or down is the list's
    hitSlop: { left: -EDGE },
    onUpdate: (e) => {
      'worklet';
      const t = Math.max(0, e.translationX);
      x.set(t <= REPLY_THRESHOLD ? t : REPLY_THRESHOLD + (t - REPLY_THRESHOLD) * 0.25);
      if (!armed.get() && t >= REPLY_THRESHOLD) {
        armed.set(true);
        scheduleOnRN(tick);
      } else if (armed.get() && t < REPLY_THRESHOLD) {
        armed.set(false);
      }
    },
    onDeactivate: (e) => {
      'worklet';
      if (armed.get() && !e.canceled) scheduleOnRN(reply);
    },
    onFinalize: () => {
      'worklet';
      armed.set(false);
      x.set(withSpring(0, SNAP_BACK));
    }
  });

  useEffect(() => {
    if (!highlighted) return undefined;
    if (reduced) {
      glow.set(1);
      const timer = setTimeout(() => glow.set(0), HIGHLIGHT_MS);
      return () => {
        clearTimeout(timer);
        glow.set(0);
      };
    }
    glow.set(
      withSequence(
        withTiming(1, { duration: motion.fast, easing: EASE_OUT }),
        withDelay(HIGHLIGHT_MS - motion.fast - motion.slow, withTiming(0, { duration: motion.slow, easing: EASE_OUT }))
      )
    );
    return undefined;
  }, [highlighted, reduced, glow]);

  const slide = useAnimatedStyle(() => ({ transform: [{ translateX: x.get() }] }));
  const icon = useAnimatedStyle(() => {
    const shown = interpolate(x.get(), [space.md, REPLY_THRESHOLD], [0, 1], Extrapolation.CLAMP);
    return { opacity: shown, transform: [{ scale: reduced ? 1 : 0.6 + 0.4 * shown }] };
  });
  const wash = useAnimatedStyle(() => ({ opacity: glow.get() }));

  return (
    <GestureDetector gesture={pan}>
      <View collapsable={false}>
        <Animated.View style={[StyleSheet.absoluteFill, styles.wash, wash]} />
        {enabled ? (
          <Animated.View style={[styles.icon, icon]}>
            <View style={styles.iconCircle}>
              <Icon name="arrowshape.turn.up.left.fill" size={16} color={colors.gold} />
            </View>
          </Animated.View>
        ) : null}
        <Animated.View style={slide}>{children}</Animated.View>
      </View>
    </GestureDetector>
  );
}

const styles = StyleSheet.create({
  wash: { backgroundColor: colors.highlight, pointerEvents: 'none' },
  icon: { position: 'absolute', left: space.md, top: 0, bottom: 0, justifyContent: 'center', pointerEvents: 'none' },
  iconCircle: { width: 32, height: 32, borderRadius: 16, backgroundColor: colors.card, alignItems: 'center', justifyContent: 'center' }
});
