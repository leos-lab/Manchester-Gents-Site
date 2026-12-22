import { StyleSheet } from 'react-native';
import Animated, { Extrapolation, interpolate, useAnimatedScrollHandler, useAnimatedStyle, useSharedValue } from 'react-native-reanimated';
import { SafeAreaProvider, useSafeAreaFrame, useSafeAreaInsets } from 'react-native-safe-area-context';
import { WindowFoot } from '../lib/footPadding';
import { colors } from '../theme';

// For a screen whose content runs under its bars (Home and Profile, with
// disableAutomaticContentInsets on their tabs, and a night's page): a nested
// SafeAreaProvider measures this screen's own view, so useSafeAreaInsets()
// inside it includes the bars iOS places around the screen. That matters on
// iPhone Duo, where the tab bar can stand on the side of the open display
// (landscape) or the folded one: the window's insets alone don't include it,
// and foreground content (a cover's "1 going") would sit under it. Starts
// from the window's insets so the first frame isn't empty.
export function ScreenInsets({ children }) {
  const insets = useSafeAreaInsets();
  const frame = useSafeAreaFrame();
  return (
    <WindowFoot value={insets.bottom}>
      <SafeAreaProvider initialMetrics={{ insets, frame }} style={styles.fill}>
        {children}
      </SafeAreaProvider>
    </WindowFoot>
  );
}

// A full-bleed page's scroll edge: once it scrolls, a navy fade grows behind
// the status bar and the header's buttons so they never sit on bare content
// (the system's scroll-edge effect is off on these pages, so the cover is
// clean at rest).
//   const edge = useScrollEdge();
//   <Animated.ScrollView onScroll={edge.onScroll} scrollEventThrottle={16} …/>
//   <ScrollEdgeFade edge={edge} height={headerHeight + 24} />
export function useScrollEdge() {
  const offset = useSharedValue(0);
  const onScroll = useAnimatedScrollHandler((event) => {
    offset.set(event.contentOffset.y);
  });
  return { offset, onScroll };
}

// Solid navy down to the header's foot (`height` less FADE), then a short
// fade: a fade over the whole height let a big Thelorin title show through
// under the back button and the clock (M13).
const FADE = 24;
export function ScrollEdgeFade({ edge, height }) {
  const style = useAnimatedStyle(() => ({
    opacity: interpolate(edge.offset.get(), [0, 56], [0, 1], Extrapolation.CLAMP)
  }));
  const solid = Math.max(0, Math.min(100, Math.round(((height - FADE) / height) * 100)));
  const backgroundImage = `linear-gradient(180deg, ${colors.navy} 0%, ${colors.navy} ${solid}%, ${colors.navy}00 100%)`;
  return <Animated.View pointerEvents="none" style={[styles.fade, { height, backgroundImage }, style]} />;
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  fade: { position: 'absolute', top: 0, left: 0, right: 0 }
});
