import { ActionSheetIOS, Alert } from 'react-native';

// A short list of choices: the native action sheet on iOS, a sheet from the
// bottom on Android (src/components/ActionSheetHost.js; an Android alert
// shows only three buttons). items: [{ label, onPress, destructive }].
// header (optional, Android's sheet only): a React node drawn above the
// title, or a function `(dismiss) => node`, where `dismiss(fn)` closes the
// sheet and then runs fn (a chat message's reaction bar). The iOS system
// sheet can't show one, so it's ignored there.
let host = null;
export function setActionSheetHost(fn) {
  host = fn;
}

export function showActions({ title, message, items, header }) {
  const shown = (items || []).filter(Boolean);
  if (process.env.EXPO_OS === 'ios') {
    const labels = [...shown.map((a) => a.label), 'Cancel'];
    const destructive = shown.map((a, i) => (a.destructive ? i : -1)).filter((i) => i >= 0);
    ActionSheetIOS.showActionSheetWithOptions(
      { title, message, options: labels, cancelButtonIndex: labels.length - 1, destructiveButtonIndex: destructive, userInterfaceStyle: 'dark' },
      (i) => shown[i]?.onPress?.()
    );
    return;
  }
  if (host) {
    host({ title, message, items: shown, header });
    return;
  }
  Alert.alert(title || '', message, [
    ...shown.map((a) => ({ text: a.label, style: a.destructive ? 'destructive' : 'default', onPress: a.onPress })),
    { text: 'Cancel', style: 'cancel' }
  ]);
}
