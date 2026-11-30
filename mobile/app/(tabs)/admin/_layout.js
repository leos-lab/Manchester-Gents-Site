import { Stack } from 'expo-router';
import { stackScreenOptions, sheetOptions } from '../../../src/navigation';

// Opening an admin screen from elsewhere (a notification, a push) keeps the
// Admin home beneath it, so there's always a back button.
export const unstable_settings = { initialRouteName: 'index' };

// Admin dashboard (the tab only shows for admins; the API checks too).
export default function AdminStack() {
  return (
    <Stack screenOptions={stackScreenOptions}>
      <Stack.Screen name="index" options={{ title: 'Admin', headerLargeTitle: true }} />
      <Stack.Screen name="events" options={{ title: 'Events' }} />
      <Stack.Screen name="event/[id]" options={{ title: '' }} />
      <Stack.Screen name="event-form" options={{ ...sheetOptions, title: 'Event' }} />
      <Stack.Screen name="members" options={{ title: 'Members' }} />
      <Stack.Screen name="member/[id]" options={{ title: '' }} />
      <Stack.Screen name="add-guests" options={{ ...sheetOptions, title: 'Add guests' }} />
      <Stack.Screen name="cover" options={{ ...sheetOptions, title: 'Cover photo' }} />
      <Stack.Screen name="door" options={{ title: 'Door list' }} />
      <Stack.Screen name="photos" options={{ title: 'Photos' }} />
      <Stack.Screen name="share-card" options={{ ...sheetOptions, title: 'Share card' }} />
      <Stack.Screen name="add-to-event" options={{ ...sheetOptions, title: 'Add to an event' }} />
      <Stack.Screen name="announce" options={{ title: 'Announcement' }} />
      <Stack.Screen name="reports" options={{ title: 'Chat reports' }} />
      <Stack.Screen name="beta" options={{ title: 'Beta testers' }} />
      <Stack.Screen name="reminders" options={{ title: 'RSVP reminders' }} />
      <Stack.Screen name="settings" options={{ title: 'Security' }} />
    </Stack>
  );
}
