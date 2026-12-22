import { TextInput as SystemTextInput } from 'react-native';
import { colors } from '../theme';

// Every text field in the app: the cursor, its handles and selected text in
// the club's gold (Android's own are Material teal). iOS takes one colour and
// thins it for the selection itself; Android draws the selection exactly as
// it's given, so that one is see-through, with the words legible on it.
const TINT =
  process.env.EXPO_OS === 'android'
    ? { cursorColor: colors.gold, selectionHandleColor: colors.gold, selectionColor: colors.goldSelection }
    : { selectionColor: colors.gold };

export function TextInput(props) {
  return <SystemTextInput {...TINT} {...props} />;
}
