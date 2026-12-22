import { StyleSheet, TextInput as SystemTextInput } from 'react-native';
import { oneLine } from '../lib/oneLine';
import { colors } from '../theme';

// Every text field in the app: the cursor, its handles and selected text in
// the club's gold (Android's own are Material teal). iOS takes one colour and
// thins it for the selection itself; Android draws the selection exactly as
// it's given, so that one is see-through, with the words legible on it.
const TINT =
  process.env.EXPO_OS === 'android'
    ? { cursorColor: colors.gold, selectionHandleColor: colors.gold, selectionColor: colors.goldSelection }
    : { selectionColor: colors.gold };

// In a one-line field the words sit in the middle of the box (oneLine.js).
export function TextInput({ style, ...props }) {
  return <SystemTextInput {...TINT} {...props} style={props.multiline ? style : oneLine(StyleSheet.flatten(style))} />;
}
