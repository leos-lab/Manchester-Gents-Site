import { createElement } from 'react';
import { colors } from './theme';
import { SheetTitle } from './components/SheetTitle';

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

// A page that opens on a full-bleed cover: the header is see-through on
// Android too, where the navy above would cover the top of the picture.
export const coverHeaderOptions = {
  headerTransparent: true,
  ...(process.env.EXPO_OS === 'android' ? { headerStyle: { backgroundColor: 'transparent' } } : null)
};

// A full-height sheet on iOS. On Android a full-screen page: a form sheet
// there has no header, so there was no title, Cancel or Save.
export const sheetOptions = {
  presentation: process.env.EXPO_OS === 'android' ? 'modal' : 'formSheet',
  sheetGrabberVisible: true,
  headerTransparent: false,
  headerStyle: { backgroundColor: colors.navy },
  // Full cream and semibold, so a sheet's title never reads dim beside its
  // navy Cancel button. On iOS our own text: the system title went grey at a
  // sheet's smaller detent (L9).
  headerTitleStyle: { color: colors.text, fontWeight: '600' },
  ...(process.env.EXPO_OS === 'ios' ? { headerTitle: ({ children }) => createElement(SheetTitle, null, children) } : null)
};

// A short sheet sized to what's in it (Before you come, Change password,
// Report), instead of opening full height with an empty lower half. Its
// root scroll view uses `fitSheet` so it takes its contents' height, and
// scrolls once that's more than the screen allows.
// A real sheet on Android as well, with Material's rounded top corners.
export const fitSheetOptions = {
  ...sheetOptions,
  presentation: 'formSheet',
  sheetAllowedDetents: 'fitToContents',
  ...(process.env.EXPO_OS === 'android' ? { sheetCornerRadius: 28 } : null)
};
export const fitSheet = { flexGrow: 0, flexShrink: 1, backgroundColor: colors.navy };

// A conversation (an inverted list with a composer): a solid header, so
// nothing scrolls under it, and no scroll-edge effects (with the list
// flipped, iOS's top-edge blur landed over the messages).
const NO_EDGE_EFFECTS = { top: 'hidden', bottom: 'hidden', left: 'hidden', right: 'hidden' };
//
// Back is a swipe from the screen's edge only, not from anywhere (iOS 26's
// default): a swipe right on a message replies to it (SwipeReply).
export const chatScreenOptions = {
  headerTransparent: false,
  headerStyle: { backgroundColor: colors.navy },
  scrollEdgeEffects: NO_EDGE_EFFECTS,
  fullScreenGestureEnabled: false
};
