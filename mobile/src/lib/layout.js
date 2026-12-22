import { StyleSheet, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useHeaderHeight } from 'expo-router/react-navigation';
import { sheetSides } from './fit';

// iPhone Duo: folded, iOS puts the status bar, back button and tab bar in a
// vertical rail on one side and reserves it with an 84pt left or right safe
// area inset (the side can change, e.g. in Split View). Native headers and
// tabs avoid it themselves; our own padding, lists and floating controls add
// these insets so nothing sits under the rail. Elsewhere they're 0 in portrait.

// Horizontal padding of `base` plus the side insets.
export function useGutter(base = 0) {
  const { left, right } = useSafeAreaInsets();
  return { paddingLeft: base + left, paddingRight: base + right };
}

// The same for a sheet, without the insets where it floats clear of them
// (sheetSides in lib/fit.js). On Android these screens fill the window.
export function useSheetGutter(base = 0) {
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const { left, right } = process.env.EXPO_OS === 'ios' ? sheetSides({ width, height, left: insets.left, right: insets.right }) : insets;
  return { paddingLeft: base + left, paddingRight: base + right };
}

// Padding for a sheet's scrolling content: the side gutter plus room at the
// bottom for the home indicator. On iOS 26 a form sheet's content is pushed
// down by its title bar without being made shorter, so its last part sits that
// far below the visible sheet: the bottom padding includes the title bar's
// height to bring the last button back into view.
export function useSheetPadding(base = 0) {
  const gutter = useSheetGutter(base);
  const { bottom } = useSafeAreaInsets();
  const header = useHeaderHeight();
  return { ...gutter, paddingBottom: (process.env.EXPO_OS === 'ios' ? header : 0) + Math.max(bottom, 16) + 24 };
}

// Adds the side insets to whatever horizontal padding a style already has.
export function withSideInsets(style, { left, right }) {
  const flat = StyleSheet.flatten(style) || {};
  const pick = (side) => flat[side] ?? flat.paddingHorizontal ?? flat.padding ?? 0;
  return [flat, { paddingLeft: pick('paddingLeft') + left, paddingRight: pick('paddingRight') + right }];
}

// For a list built by a screen but shown inside a SplitView pane: the render
// prop gets the gutter for the pane it ends up in, not the whole screen's.
export function Gutter({ base = 0, children }) {
  return children(useGutter(base));
}
