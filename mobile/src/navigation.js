import { createElement } from 'react';
import { DarkTheme } from 'expo-router';
import { colors } from './theme';
import { SheetTitle } from './components/SheetTitle';

// The app is always dark, whatever the phone is set to. Without a theme of our
// own the navigation used its light one, and told every iOS header so: on a
// phone in light mode Back was light grey glass with a black arrow, and a
// header's menus opened light. Set once, in app/_layout.js.
export const navigationTheme = {
  ...DarkTheme,
  colors: { ...DarkTheme.colors, primary: colors.gold, background: colors.navy, card: colors.navy, text: colors.text, border: colors.border }
};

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
  // The clock and battery are always light, on every screen. Without this iOS
  // asks the screen, not <StatusBar> in app/_layout.js, and react-native-screens
  // answers from whatever light or dark setting is current at that moment:
  // now and then that was light, and they went black on navy (after a fold,
  // the photo picker, or a header search).
  ...(process.env.EXPO_OS === 'ios' ? { statusBarStyle: 'light' } : null),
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

// A short sheet sized to what's in it (Change email address, Delete
// account), instead of opening full height with an empty lower half. Its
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

// A short sheet whose form can be taller than the room above Android's
// keyboard (Before you come, Change password, Report). Android lifts a sheet
// no further than the top of the screen and leaves the rest of it, the last
// field included, behind the keyboard. So there it's a page like the taller
// sheets, with their Cancel (SheetCancel) and a SheetScrollView.
const PAGE = process.env.EXPO_OS === 'android';
export const formSheetOptions = PAGE ? sheetOptions : fitSheetOptions;
export const formSheet = PAGE ? { flex: 1, backgroundColor: colors.navy } : fitSheet;

// The header of a list that has its detail beside it when there's room
// (`split`, src/lib/duo.js). Side by side it's a small title on solid navy:
// a large one changes height as the list scrolls, and iOS 27 hides a
// see-through bar altogether, and both moved the pane beside the list. Every
// key is given both ways, as options left out keep their last value.
// useKeptScroll needs to know: { solid: true }, and says whether the large
// title may show (`large`: kept.largeTitle).
export const listHeaderOptions = (split, large = true) => ({
  headerLargeTitle: !split && large,
  headerTransparent: process.env.EXPO_OS === 'ios' && !split,
  headerStyle: split || process.env.EXPO_OS === 'android' ? { backgroundColor: colors.navy } : undefined
});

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
