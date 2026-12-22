import { ScrollView } from 'react-native';
import { KeyboardAwareScrollView } from 'react-native-keyboard-controller';
import { space } from '../theme';

// The scroll view of a sheet with a long form (Edit profile, a night's
// details, Sharing). On iOS a plain one, which makes room for the keyboard
// itself (`automaticallyAdjustKeyboardInsets`). Android ignores that prop and
// opens these as full-screen pages (sheetOptions in navigation.js), where the
// keyboard would cover the lower fields: this one keeps the field you're
// typing in above it.
export function SheetScrollView(props) {
  if (process.env.EXPO_OS === 'android') return <KeyboardAwareScrollView bottomOffset={space.xxl} {...props} />;
  return <ScrollView {...props} />;
}
