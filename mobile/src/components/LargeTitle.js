import { useCallback, useMemo } from 'react';
import { StyleSheet } from 'react-native';
import Animated, { Extrapolation, interpolate, useAnimatedStyle, useSharedValue } from 'react-native-reanimated';
import { colors, DISPLAY_MAX_SCALE, space } from '../theme';

const ANDROID = process.env.EXPO_OS === 'android';
// How far the list scrolls while the big title gives way to the bar's.
const SPAN = 48;

// Android's large title (iOS has its own, from headerLargeTitle): a big title
// at the top of a tab's list that fades as the list scrolls, while the same
// title fades into the bar. Returns the title to put first in the list, the
// screen options for the bar, and an onScroll for the list (with the list's
// own onScroll, if any). Off on iOS, and when `enabled` is false. `style`
// lines the title up with a list whose rows bring their own padding.
export function useLargeTitle(title, enabled = true, style) {
  const on = ANDROID && enabled;
  const progress = useSharedValue(0);
  const onScroll = useCallback(
    (event) => {
      const next = Math.min(1, Math.max(0, event.nativeEvent.contentOffset.y / SPAN));
      if (next !== progress.get()) progress.set(next);
    },
    [progress]
  );
  const options = useMemo(() => (on ? { headerTitle: () => <BarTitle title={title} progress={progress} /> } : null), [on, title, progress]);
  return {
    header: on ? <BigTitle title={title} progress={progress} style={style} /> : null,
    options,
    onScroll: on ? onScroll : undefined
  };
}

function BigTitle({ title, progress, style }) {
  const fade = useAnimatedStyle(() => ({ opacity: interpolate(progress.get(), [0, 0.8], [1, 0], Extrapolation.CLAMP) }));
  return (
    <Animated.Text style={[styles.big, style, fade]} accessibilityRole="header" maxFontSizeMultiplier={DISPLAY_MAX_SCALE}>
      {title}
    </Animated.Text>
  );
}

// The bar's copy is left to sight: TalkBack reads the big one.
function BarTitle({ title, progress }) {
  const rise = useAnimatedStyle(() => ({
    opacity: interpolate(progress.get(), [0.6, 1], [0, 1], Extrapolation.CLAMP),
    transform: [{ translateY: interpolate(progress.get(), [0.6, 1], [6, 0], Extrapolation.CLAMP) }]
  }));
  return (
    <Animated.Text
      style={[styles.bar, rise]}
      numberOfLines={1}
      maxFontSizeMultiplier={DISPLAY_MAX_SCALE}
      importantForAccessibility="no-hide-descendants"
      accessibilityElementsHidden
    >
      {title}
    </Animated.Text>
  );
}

const styles = StyleSheet.create({
  big: { fontSize: 34, lineHeight: 41, fontWeight: '700', letterSpacing: -0.3, color: colors.text, marginBottom: space.lg },
  bar: { fontSize: 20, lineHeight: 26, fontWeight: '600', color: colors.text }
});
