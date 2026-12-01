import { Stack } from 'expo-router';
import { stackScreenOptions } from '../../../src/navigation';

export default function EventsStack() {
  return (
    <Stack screenOptions={stackScreenOptions}>
      <Stack.Screen name="index" options={{ title: 'What’s on', headerLargeTitle: true }} />
      {/* Nights and their photos open inside the tab, so the tab bar stays. */}
      <Stack.Screen name="event/[id]" options={{ title: '' }} />
      <Stack.Screen name="gallery/[eventId]" options={{ title: 'Photos' }} />
    </Stack>
  );
}
