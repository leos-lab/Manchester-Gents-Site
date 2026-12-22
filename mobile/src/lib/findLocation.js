import { Linking } from 'react-native';
import * as Location from 'expo-location';
import { Alert } from './alert';
import { TRY_AGAIN } from './plainError';

const explain = (title, message) =>
  Alert.alert(title, message, [
    { text: 'Not now', style: 'cancel' },
    { text: 'Open Settings', onPress: () => Linking.openSettings().catch(() => {}) }
  ]);

// Asks the first time. Once it's been refused, says how to turn it on (as the
// camera does, pickImage.js); a "Don't allow" just now needs no second message.
async function allowed() {
  const current = await Location.getForegroundPermissionsAsync();
  if (current.granted) return true;
  if (current.canAskAgain !== false) return (await Location.requestForegroundPermissionsAsync()).granted;
  explain('Location access is off', 'To share where you are, allow MCR Gents to use your location in Settings.');
  return false;
}

// Where the phone is, { latitude, longitude, name } (a street and city, or
// null), or null when it can't be had: the member's been told why.
export async function findLocation() {
  try {
    if (!(await allowed())) return null;
    const { coords } = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
    const { latitude, longitude } = coords;
    const place = (await Location.reverseGeocodeAsync({ latitude, longitude }).catch(() => []))[0];
    const name = place ? [...new Set([place.name, place.city].filter(Boolean))].join(', ') : null;
    return { latitude, longitude, name };
  } catch {
    const on = await Location.hasServicesEnabledAsync().catch(() => true);
    if (on) Alert.alert('Couldn’t get your location', TRY_AGAIN);
    else explain('Location is off', 'To share where you are, turn on location for this phone in Settings.');
    return null;
  }
}
