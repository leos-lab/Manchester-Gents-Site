import { Stack } from 'expo-router';
import { chatScreenOptions, stackScreenOptions } from '../../../src/navigation';

// A link that starts the app on one of these screens has this tab's first
// screen behind it, so there's always a way back (src/lib/tabRoutes.js).
export const unstable_settings = { anchor: 'index' };

// Header buttons (New message, notifications) come from the screen's
// native toolbar (see app/(tabs)/chats/index.js).
export default function ChatsStack() {
  return (
    <Stack screenOptions={stackScreenOptions}>
      <Stack.Screen name="index" options={{ title: 'Chats', headerLargeTitle: true }} />
      {/* A chat pushed from the list (the folded iPhone Duo, or a phone) opens
          inside the tab, so the tab bar and the folded rail stay (N10). */}
      {/* Members, chats and the notification inbox open inside the tab too (N10). */}
      <Stack.Screen name="member/[id]" options={{ title: '' }} />
      <Stack.Screen name="chat/[roomId]" options={{ title: 'Chat', ...chatScreenOptions }} />
      <Stack.Screen name="notifications" options={{ title: 'Notifications' }} />
    </Stack>
  );
}
