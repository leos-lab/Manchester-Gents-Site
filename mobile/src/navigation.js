import { Platform } from 'react-native';
import { colors } from './theme';

// Shared native-stack header look. On iOS the header is transparent so the
// system draws Liquid Glass behind it as content scrolls.
export const stackScreenOptions = {
  headerTintColor: colors.gold,
  headerTitleStyle: { color: colors.text },
  // System type for titles: Thelorin is kept for night names and the big sentences.
  headerLargeTitleStyle: { color: colors.text },
  headerStyle: Platform.OS === 'android' ? { backgroundColor: colors.navy } : undefined,
  headerTransparent: Platform.OS === 'ios',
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
