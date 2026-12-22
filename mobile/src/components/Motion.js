import { useEffect } from 'react';
import { Pressable, StyleSheet } from 'react-native';
import * as Haptics from 'expo-haptics';
import Animated, {
  Easing,
  ReduceMotion,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming
} from 'react-native-reanimated';
import { colors, motion, radius, ripple as RIPPLE } from '../theme';

const EASE_OUT = Easing.bezier(...motion.easeOut);
const PRESS = { duration: 120, easing: EASE_OUT, reduceMotion: ReduceMotion.System };

// A pressable that eases down slightly while held (press feedback, on the UI
// thread), with a gold ripple over it on Android, kept to its rounded corners
// (`ripple={false}` for one whose ring sits outside its edge). No haptic by
// default: haptics are for commits (an RSVP, a door tick, sending a
// message), not for opening things. Pass `haptic` for one.
export function PressableScale({ onPress, style, children, haptic = false, ripple = true, ...props }) {
  const scale = useSharedValue(1);
  const animated = useAnimatedStyle(() => ({ transform: [{ scale: scale.get() }] }));
  const androidRipple = process.env.EXPO_OS === 'android' && ripple;
  const corner = androidRipple ? StyleSheet.flatten(style)?.borderRadius : undefined;
  return (
    <Pressable
      {...props}
      {...(androidRipple ? { android_ripple: RIPPLE, style: { borderRadius: corner || 0, borderCurve: 'continuous', overflow: 'hidden' } } : null)}
      onPress={(e) => {
        if (haptic) Haptics.selectionAsync().catch(() => {});
        onPress?.(e);
      }}
      onPressIn={(e) => {
        scale.set(withTiming(0.97, PRESS));
        props.onPressIn?.(e);
      }}
      onPressOut={(e) => {
        scale.set(withTiming(1, PRESS));
        props.onPressOut?.(e);
      }}
    >
      <Animated.View style={[style, animated]}>{children}</Animated.View>
    </Pressable>
  );
}

// A softly pulsing shape while content loads; still (at 0.6) with Reduce
// Motion on.
export function Placeholder({ style }) {
  const reduced = useReducedMotion();
  const opacity = useSharedValue(0.6);
  useEffect(() => {
    if (reduced) {
      opacity.set(0.6);
      return;
    }
    opacity.set(withRepeat(withSequence(withTiming(0.85, { duration: 700 }), withTiming(0.45, { duration: 700 })), -1));
  }, [opacity, reduced]);
  const animated = useAnimatedStyle(() => ({ opacity: opacity.get() }));
  return <Animated.View style={[{ backgroundColor: colors.placeholder, borderRadius: radius.md, borderCurve: 'continuous' }, style, animated]} />;
}
