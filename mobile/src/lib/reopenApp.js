import * as Notifications from 'expo-notifications';
import * as Updates from 'expo-updates';
import { forgetKeptPhotos, keepUnsentPhotos } from './photoSends';
import { forgetPlace, keepPlace } from './reopenPlace';
import { colors } from '../theme';

// Starts the app again on the update that's been downloaded, at `path`.
// Resolves false if it couldn't, and nothing has changed.
export async function reopenApp(path) {
  // Photos that failed to send are there again afterwards.
  if (!keepUnsentPhotos()) return false;
  keepPlace(path);
  try {
    await Updates.reloadAsync({ reloadScreenOptions: { backgroundColor: colors.navy, spinner: { color: colors.gold } } });
    return true;
  } catch (e) {
    console.warn('Couldn’t reopen the app', e?.message);
    forgetKeptPhotos();
    forgetPlace();
    return false;
  }
}

// The notification that opened the app, handled by opening its screen after
// the update instead (Android would otherwise open it twice).
export function takeOpeningNotification() {
  try {
    const response = Notifications.getLastNotificationResponse();
    if (response) Notifications.clearLastNotificationResponse();
    return response;
  } catch {
    return null;
  }
}
