import { Linking } from 'react-native';
import { Alert } from './alert';

// Saving to Photos was refused: say what to allow, with a way to Settings.
export function explainSaveBlocked() {
  Alert.alert('Can’t save to Photos', 'To save photos, allow MCR Gents to add to your Photos.', [
    { text: 'Not now', style: 'cancel' },
    { text: 'Open Settings', onPress: () => Linking.openSettings().catch(() => {}) }
  ]);
}

export const isSaveBlocked = (error) => error?.code === 'save-blocked';
