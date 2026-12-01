import { Stack } from 'expo-router';
import { stackScreenOptions } from '../../../src/navigation';

export default function ProfileStack() {
  return (
    <Stack screenOptions={stackScreenOptions}>
      {/* Leads with a full-bleed cover that runs up under the (transparent) bar. */}
      <Stack.Screen name="index" options={{ title: 'Profile', headerTitle: '', headerLargeTitle: false, headerTransparent: true }} />
    </Stack>
  );
}
