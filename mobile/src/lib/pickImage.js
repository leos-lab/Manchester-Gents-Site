import { ActionSheetIOS, Linking } from 'react-native';
import { Alert } from './alert';
import { COMPATIBLE_PHOTOS } from './filePart';
import { TRY_AGAIN } from './plainError';
import * as ImagePicker from 'expo-image-picker';

// The camera was turned off for the app in Settings: say so, with a way there
// (as saving to Photos does, src/lib/saveBlocked.js).
export function explainCameraBlocked() {
  Alert.alert('Camera access is off', 'To take a photo, allow MCR Gents to use the camera in Settings.', [
    { text: 'Not now', style: 'cancel' },
    { text: 'Open Settings', onPress: () => Linking.openSettings().catch(() => {}) }
  ]);
}

// True when the camera can be used: asks the first time; once it's been
// refused (and the system won't ask again), explains how to turn it on. A
// "Don't allow" just now at the system prompt needs no second message.
export async function ensureCameraPermission() {
  const current = await ImagePicker.getCameraPermissionsAsync();
  if (current.granted) return true;
  if (current.canAskAgain !== false) {
    const asked = await ImagePicker.requestCameraPermissionsAsync();
    return asked.granted;
  }
  explainCameraBlocked();
  return false;
}

// The camera or the photo picker (the picker needs no permission). Null when
// cancelled; a camera that can't open (a simulator has none) says so.
export async function launchPicker(source, options) {
  return (await launchPhotos(source, options))?.[0] ?? null;
}

// The same for several at once (options.allowsMultipleSelection): a list, or null.
export async function launchPhotos(source, options) {
  if (source === 'camera' && !(await ensureCameraPermission())) return null;
  try {
    const result = source === 'camera' ? await ImagePicker.launchCameraAsync(options) : await ImagePicker.launchImageLibraryAsync(options);
    if (result.canceled || !result.assets?.length) return null;
    return result.assets;
  } catch (e) {
    Alert.alert(source === 'camera' ? 'Couldn’t open the camera' : 'Couldn’t open your photos', TRY_AGAIN);
    return null;
  }
}

// Asks "camera or library?", then returns the picked image asset (or null).
export async function pickImage({ title, message, aspect = [1, 1] } = {}) {
  const source = await new Promise((resolve) => {
    const labels = ['Choose from library', 'Take photo', 'Cancel'];
    if (process.env.EXPO_OS === 'ios') {
      ActionSheetIOS.showActionSheetWithOptions({ options: labels, cancelButtonIndex: 2, title, message, userInterfaceStyle: 'dark' }, (i) =>
        resolve(['library', 'camera', null][i])
      );
    } else {
      Alert.alert(title || 'Photo', message, [
        { text: labels[0], onPress: () => resolve('library') },
        { text: labels[1], onPress: () => resolve('camera') },
        { text: 'Cancel', style: 'cancel', onPress: () => resolve(null) }
      ]);
    }
  });
  if (!source) return null;
  const options = { mediaTypes: ['images'], allowsEditing: true, aspect, quality: 0.85, ...COMPATIBLE_PHOTOS };
  const asset = await launchPicker(source, options);
  if (!asset) return null;
  return { uri: asset.uri, mimeType: asset.mimeType || 'image/jpeg', fileName: asset.fileName || 'photo.jpg' };
}
