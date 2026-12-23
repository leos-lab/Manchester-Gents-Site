import { Stack } from 'expo-router';
import { useAuth } from '../../../src/context/AuthContext';
import { chatScreenOptions, coverHeaderOptions, sheetOptions, stackScreenOptions } from '../../../src/navigation';
import { colors } from '../../../src/theme';

// A link that starts the app on one of these screens has this tab's first
// screen behind it, so there's always a way back (src/lib/tabRoutes.js).
export const unstable_settings = { anchor: 'index' };

export default function HomeStack() {
  const { user } = useAuth();
  return (
    <Stack screenOptions={stackScreenOptions}>
      {/* Leads with a full-bleed cover that runs up under the (transparent) bar. */}
      <Stack.Screen name="index" options={{ title: 'Home', headerTitle: '', headerLargeTitle: false, ...coverHeaderOptions }} />
      {/* Nights and their photos open inside the tab, so the tab bar stays. */}
      <Stack.Screen name="event/[id]" options={{ title: '' }} />
      <Stack.Screen name="gallery/[eventId]" options={{ title: 'Photos' }} />
      {/* Profiles, chats and the notification inbox open inside the tab too (N10). */}
      <Stack.Screen name="member/[id]" options={{ title: '' }} />
      <Stack.Screen name="chat/[roomId]" options={{ title: 'Chat', ...chatScreenOptions }} />
      <Stack.Screen name="notifications" options={{ title: 'Notifications' }} />
      {/* Admin, from the shield on this tab's first screen: in the same stack,
          so Back, the swipe and the tab bar all work. The API checks too. */}
      <Stack.Protected guard={Boolean(user?.isAdmin)}>
        {/* A standard title, not a large one: after going back the large title
            stayed expanded over the scrolled rows, and in landscape it sat
            apart from the content column (round 3 M3, M4). */}
        <Stack.Screen name="admin/index" options={{ title: 'Admin' }} />
        <Stack.Screen name="admin/events" options={{ title: 'Nights' }} />
        <Stack.Screen name="admin/event/[id]" options={{ title: '' }} />
        <Stack.Screen name="admin/event-form" options={{ ...sheetOptions, title: 'Plan a night' }} />
        <Stack.Screen name="admin/members" options={{ title: 'Members' }} />
        <Stack.Screen name="admin/member/[id]" options={{ title: '' }} />
        <Stack.Screen name="admin/add-guests" options={{ ...sheetOptions, sheetAllowedDetents: [1], title: 'Add a gent' }} />
        <Stack.Screen name="admin/cover" options={{ ...sheetOptions, title: 'The cover' }} />
        <Stack.Screen name="admin/door" options={{ title: 'On the door' }} />
        <Stack.Screen name="admin/photos" options={{ title: 'Photos' }} />
        <Stack.Screen name="admin/share-card" options={{ ...sheetOptions, title: 'Sharing' }} />
        <Stack.Screen name="admin/add-to-event" options={{ ...sheetOptions, title: 'Add to a night' }} />
        <Stack.Screen name="admin/announce" options={{ title: 'Messages' }} />
        <Stack.Screen name="admin/reports" options={{ title: 'Reports' }} />
        {/* The website's path for Reports (older notifications use it): it
            hands straight over to reports, so it shouldn't slide in itself. */}
        <Stack.Screen name="admin/chat-reports" options={{ title: 'Reports', animation: 'none' }} />
        <Stack.Screen name="admin/beta" options={{ title: 'App access' }} />
        <Stack.Screen name="admin/reminders" options={{ title: 'Reminders' }} />
        <Stack.Screen name="admin/settings" options={{ title: 'Settings' }} />
        {/* A member's photo full size (src/screens/AdminMember.js). */}
        <Stack.Screen
          name="admin/photo"
          options={{ presentation: 'fullScreenModal', title: '', headerTransparent: true, contentStyle: { backgroundColor: colors.black } }}
        />
      </Stack.Protected>
    </Stack>
  );
}
