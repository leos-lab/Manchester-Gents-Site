import { colors } from './theme';

// Shared native-stack header look. On iOS the header is transparent so the
// system draws Liquid Glass behind it as content scrolls.
export const stackScreenOptions = {
  headerTintColor: colors.gold,
  headerTitleStyle: { color: colors.text },
  // System type for titles: Thelorin is kept for night names and the big sentences.
  headerLargeTitleStyle: { color: colors.text },
  headerStyle: process.env.EXPO_OS === 'android' ? { backgroundColor: colors.navy } : undefined,
  headerTransparent: process.env.EXPO_OS === 'ios',
  headerShadowVisible: false,
  headerBackButtonDisplayMode: 'minimal',
  contentStyle: { backgroundColor: colors.navy }
};

export const sheetOptions = {
  presentation: 'formSheet',
  sheetGrabberVisible: true,
  headerTransparent: false,
  headerStyle: { backgroundColor: colors.navy }
};

// A conversation (an inverted list with a composer): a solid header, so
// nothing scrolls under it, and no scroll-edge effects (with the list
// flipped, iOS's top-edge blur landed over the messages).
const NO_EDGE_EFFECTS = { top: 'hidden', bottom: 'hidden', left: 'hidden', right: 'hidden' };
export const chatScreenOptions = {
  headerTransparent: false,
  headerStyle: { backgroundColor: colors.navy },
  scrollEdgeEffects: NO_EDGE_EFFECTS
};
