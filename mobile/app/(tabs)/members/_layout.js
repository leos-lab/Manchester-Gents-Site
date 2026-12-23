import { Stack } from 'expo-router';
import { chatScreenOptions, stackScreenOptions } from '../../../src/navigation';

// A link that starts the app on one of these screens has this tab's first
// screen behind it, so there's always a way back (src/lib/tabRoutes.js).
export const unstable_settings = { anchor: 'index' };

export default function MembersStack() {
  return (
    <Stack screenOptions={stackScreenOptions}>
      <Stack.Screen name="index" options={{ title: 'Members' }} />
      {/* One row's "See all". */}
      <Stack.Screen name="list" options={{ title: 'Members' }} />
      {/* Nights and their photos open inside the tab, so the tab bar stays. */}
      <Stack.Screen name="event/[id]" options={{ title: '' }} />
      <Stack.Screen name="gallery/[eventId]" options={{ title: 'Photos' }} />
      {/* Profiles, chats and the notification inbox open inside the tab too (N10). */}
      <Stack.Screen name="member/[id]" options={{ title: '' }} />
      <Stack.Screen name="chat/[roomId]" options={{ title: 'Chat', ...chatScreenOptions }} />
      <Stack.Screen name="notifications" options={{ title: 'Notifications' }} />
    </Stack>
  );
}
