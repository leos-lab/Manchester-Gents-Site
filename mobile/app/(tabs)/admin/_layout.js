import { Stack } from 'expo-router';
import { stackScreenOptions, sheetOptions } from '../../../src/navigation';
import { colors } from '../../../src/theme';

// Opening an admin screen from elsewhere (a notification, a push) keeps the
// Admin home beneath it, so there's always a back button.
export const unstable_settings = { initialRouteName: 'index' };

// Admin dashboard (the tab only shows for admins; the API checks too).
export default function AdminStack() {
  return (
    <Stack screenOptions={stackScreenOptions}>
      <Stack.Screen name="index" options={{ title: 'Admin', headerLargeTitle: true }} />
      <Stack.Screen name="events" options={{ title: 'Nights' }} />
      <Stack.Screen name="event/[id]" options={{ title: '' }} />
      <Stack.Screen name="event-form" options={{ ...sheetOptions, title: 'Plan a night' }} />
      <Stack.Screen name="members" options={{ title: 'Members' }} />
      <Stack.Screen name="member/[id]" options={{ title: '' }} />
      <Stack.Screen name="add-guests" options={{ ...sheetOptions, title: 'Add a gent' }} />
      <Stack.Screen name="cover" options={{ ...sheetOptions, title: 'The cover' }} />
      <Stack.Screen name="door" options={{ title: 'On the door' }} />
      <Stack.Screen name="photos" options={{ title: 'Photos' }} />
      <Stack.Screen name="share-card" options={{ ...sheetOptions, title: 'Sharing' }} />
      <Stack.Screen name="add-to-event" options={{ ...sheetOptions, title: 'Add to a night' }} />
      <Stack.Screen name="announce" options={{ title: 'Messages' }} />
      <Stack.Screen name="reports" options={{ title: 'Reports' }} />
      <Stack.Screen name="beta" options={{ title: 'App access' }} />
      <Stack.Screen name="reminders" options={{ title: 'Reminders' }} />
      <Stack.Screen name="settings" options={{ title: 'Settings' }} />
      {/* A member's photo full size (src/screens/AdminMember.js). */}
      <Stack.Screen
        name="photo"
        options={{ presentation: 'fullScreenModal', title: '', headerTransparent: true, contentStyle: { backgroundColor: colors.black } }}
      />
      {/* The bell's inbox, inside the tab (N10). */}
      <Stack.Screen name="notifications" options={{ title: 'Notifications' }} />
    </Stack>
  );
}
