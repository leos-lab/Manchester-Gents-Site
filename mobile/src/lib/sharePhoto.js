import { Share } from 'react-native';
import * as Sharing from 'expo-sharing';
import { photoType } from './photoType';

// Shares the picture in `file` (expo-file-system). React Native's Share sends
// a file on iOS only: on Android it left the picture out and sent the words
// (F17), so Android uses expo-sharing.
export async function sharePhoto(file) {
  if (process.env.EXPO_OS === 'android') await Sharing.shareAsync(file.uri, { mimeType: photoType(file.uri), dialogTitle: 'Share photo' });
  else await Share.share({ url: file.uri });
}
