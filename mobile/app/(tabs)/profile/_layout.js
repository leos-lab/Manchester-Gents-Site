import { Stack } from 'expo-router';
import { stackScreenOptions } from '../../../src/navigation';

export default function ProfileStack() {
  return (
    <Stack screenOptions={stackScreenOptions}>
      {/* Leads with a full-bleed cover that runs up under the (transparent) bar. */}
      <Stack.Screen name="index" options={{ title: 'Profile', headerTitle: '', headerLargeTitle: false, headerTransparent: true }} />
      {/* Nights and their photos open inside the tab, so the tab bar stays. */}
      <Stack.Screen name="event/[id]" options={{ title: '' }} />
      <Stack.Screen name="gallery/[eventId]" options={{ title: 'Photos' }} />
    </Stack>
  );
}
