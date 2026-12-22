import { Stack } from 'expo-router';
import { chatScreenOptions, coverHeaderOptions, stackScreenOptions } from '../../../src/navigation';

export default function ProfileStack() {
  return (
    <Stack screenOptions={stackScreenOptions}>
      {/* Leads with a full-bleed cover that runs up under the (transparent) bar. */}
      <Stack.Screen name="index" options={{ title: 'Profile', headerTitle: '', headerLargeTitle: false, ...coverHeaderOptions }} />
      {/* Nights and their photos open inside the tab, so the tab bar stays. */}
      <Stack.Screen name="event/[id]" options={{ title: '' }} />
      <Stack.Screen name="gallery/[eventId]" options={{ title: 'Photos' }} />
      {/* Members, chats and the notification inbox open inside the tab too (N10). */}
      <Stack.Screen name="member/[id]" options={{ title: '' }} />
      <Stack.Screen name="chat/[roomId]" options={{ title: 'Chat', ...chatScreenOptions }} />
      <Stack.Screen name="notifications" options={{ title: 'Notifications' }} />
      <Stack.Screen name="members" options={{ title: 'Members' }} />
    </Stack>
  );
}
