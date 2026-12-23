import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import * as SecureStore from 'expo-secure-store';
import { api } from './api';
import { colors } from '../theme';
import { EAS_PROJECT_ID } from '../config';
import { tabHref } from './tabRoutes';

// SDK 58 shows foreground notifications by default; we hide chat pushes for
// the room that's currently open on screen (see setActiveRoom).
let activeRoomId = null;
export function setActiveRoom(roomId) {
  activeRoomId = roomId;
}

Notifications.setNotificationHandler({
  handleNotification: async (notification) => {
    const roomId = notification.request.content.data?.roomId;
    const inThisRoom = roomId && roomId === activeRoomId;
    return {
      shouldShowBanner: !inThisRoom,
      shouldShowList: !inThisRoom,
      shouldPlaySound: !inThisRoom,
      shouldSetBadge: false
    };
  }
});

// The Expo push token is kept on the device so signing out can remove it
// from the server even after a relaunch (the DELETE needs no sign-in).
const PUSH_TOKEN_KEY = 'mg.push.token';

// Asks permission (once) and registers this phone for chat/announcement pushes.
export async function registerForPush() {
  if (!Device.isDevice) return null; // simulators can't receive pushes
  if (process.env.EXPO_OS === 'android') {
    await Notifications.setNotificationChannelAsync('chat', {
      name: 'Chats and announcements',
      importance: Notifications.AndroidImportance.HIGH,
      lightColor: colors.gold
    });
  }
  const current = await Notifications.getPermissionsAsync();
  let status = current.status;
  if (status !== 'granted' && current.canAskAgain !== false) {
    status = (await Notifications.requestPermissionsAsync()).status;
  }
  if (status !== 'granted') return null;
  if (!EAS_PROJECT_ID) {
    console.warn('Push disabled: set EAS_PROJECT_ID (run `eas init`).');
    return null;
  }
  const { data: token } = await Notifications.getExpoPushTokenAsync({ projectId: EAS_PROJECT_ID });
  // Stored first, so a sign-out straight after still removes it.
  await SecureStore.setItemAsync(PUSH_TOKEN_KEY, token).catch(() => {});
  await api.registerPushToken(token, process.env.EXPO_OS);
  return token;
}

// Signing out: this phone stops getting the member's pushes. Best effort:
// it never throws, and it doesn't need (or use) the sign-in token.
export async function unregisterPush() {
  const token = await SecureStore.getItemAsync(PUSH_TOKEN_KEY).catch(() => null);
  if (!token) return;
  try {
    await api.removePushToken(token);
    // Kept if the server couldn't be reached, so the next sign-out tries again.
    await SecureStore.deleteItemAsync(PUSH_TOKEN_KEY);
  } catch {}
}

// Opening a notification goes to its chat: data.url is mcrgents://chat/<roomId>.
export function notificationPath(response) {
  const data = response?.notification?.request?.content?.data || {};
  // Admin alerts (RSVPs, new members, chat reports) name the screen to open.
  if (typeof data.path === 'string' && data.path.startsWith('/')) return tabHref(data.path, null);
  if (data.roomId) return `/chat/${encodeURIComponent(data.roomId)}`;
  if (data.eventId) return `/event/${encodeURIComponent(data.eventId)}`;
  return null;
}
