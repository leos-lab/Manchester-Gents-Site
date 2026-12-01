import { ActionSheetIOS, Alert } from 'react-native';

// A short list of choices: the native action sheet on iOS, an alert on
// Android. items: [{ label, onPress, destructive }].
export function showActions({ title, message, items }) {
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
  Alert.alert(title || '', message, [
    ...shown.map((a) => ({ text: a.label, style: a.destructive ? 'destructive' : 'default', onPress: a.onPress })),
    { text: 'Cancel', style: 'cancel' }
  ]);
}
