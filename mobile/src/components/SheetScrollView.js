import { ScrollView } from 'react-native';
import { KeyboardAwareScrollView } from 'react-native-keyboard-controller';
import { space } from '../theme';

// The scroll view of any page with a form (Sign in, Join, Edit profile, a
// night's details). On iOS a plain one, which makes room for the keyboard
// itself (`automaticallyAdjustKeyboardInsets`). Android ignores that prop, and
// nothing there gets shorter for the keyboard, so it covered the lower fields
// and the page couldn't be scrolled to them. This one adds the keyboard's
// height to the page and scrolls to the field you're typing in, by where that
// field is on the glass, so headers and tab bars don't throw it off.
// Not for the short sheets (fitSheetOptions): Android lifts those itself.
export function SheetScrollView(props) {
  if (process.env.EXPO_OS === 'android') return <KeyboardAwareScrollView bottomOffset={space.xxl} {...props} />;
  return <ScrollView {...props} />;
}
