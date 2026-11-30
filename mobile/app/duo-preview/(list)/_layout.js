import { Stack } from 'expo-router';
import { stackScreenOptions } from '../../../src/navigation';

export default function DuoPreviewStack() {
  return (
    <Stack screenOptions={stackScreenOptions}>
      <Stack.Screen name="index" options={{ title: 'Duo layout', headerLargeTitle: true }} />
    </Stack>
  );
}
