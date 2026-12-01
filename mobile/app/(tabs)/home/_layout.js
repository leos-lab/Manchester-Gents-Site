import { Stack } from 'expo-router';
import { stackScreenOptions } from '../../../src/navigation';

export default function HomeStack() {
  return (
    <Stack screenOptions={stackScreenOptions}>
      {/* Leads with a full-bleed cover that runs up under the (transparent) bar. */}
      <Stack.Screen name="index" options={{ title: 'Home', headerTitle: '', headerLargeTitle: false, headerTransparent: true }} />
    </Stack>
  );
}
