import { Alert as SystemAlert } from 'react-native';

// Alert.alert with the app's own look on Android: a navy dialog with gold,
// sentence-case buttons (src/components/DialogHost.js) instead of the system's
// white box with teal capitals, and no three-button limit. iOS keeps the
// system alert. Same arguments as React Native's Alert.alert.
let host = null;
export function setAlertHost(fn) {
  host = fn;
}

export const Alert = {
  alert(title, message, buttons, options) {
    if (process.env.EXPO_OS !== 'android' || !host) {
      SystemAlert.alert(title, message, buttons, options);
      return;
    }
    host({
      title: title || '',
      message: message || '',
      buttons: buttons?.length ? buttons : [{ text: 'OK' }],
      options: options || {}
    });
  }
};
