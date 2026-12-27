import { Stack, useRouter } from 'expo-router';
import { colors } from '../theme';
import { useCloseSheet } from './SheetCancel';

// Back as our own header button on iOS, in the look of the header's other
// buttons (HeaderActions.js), for pages where the system's had no name for
// VoiceOver: iOS makes that name up from the page before, and on Sign in,
// Join and Admin's Nights it came out empty. Here it's simply given. It takes
// the system button's place in the bar, and as that does, it isn't there with
// nothing to go back to. The swipe back stays. Android's arrow has a name.
export function HeaderBack() {
  const router = useRouter();
  if (!router.canGoBack()) return null;
  return <BackButton onPress={() => router.back()} />;
}

// The same for a sheet that's only there to be read (app/info/[page].js), in
// place of Cancel (SheetCancel.js): back to whatever opened it, and always there,
// as a link can start the app on it.
export function SheetBack() {
  return <BackButton onPress={useCloseSheet()} />;
}

function BackButton({ onPress }) {
  if (process.env.EXPO_OS !== 'ios') return null;
  return (
    <Stack.Toolbar placement="left">
      <Stack.Toolbar.Button icon="chevron.left" onPress={onPress} variant="prominent" tintColor={colors.headerTint} accessibilityLabel="Back" />
    </Stack.Toolbar>
  );
}
