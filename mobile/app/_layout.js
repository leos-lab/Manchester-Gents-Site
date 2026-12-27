import { useEffect, useRef, useState } from 'react';
import { Stack, ThemeProvider, usePathname, useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import * as SplashScreen from 'expo-splash-screen';
import * as Notifications from 'expo-notifications';
import * as Updates from 'expo-updates';
import { useFonts } from 'expo-font';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { KeyboardProvider } from 'react-native-keyboard-controller';
import { AuthProvider, useAuth } from '../src/context/AuthContext';
import { ChatProvider } from '../src/context/ChatContext';
import { ActionSheetHost } from '../src/components/ActionSheetHost';
import { DialogHost } from '../src/components/DialogHost';
import { registerForPush, notificationPath } from '../src/lib/push';
import { loadAppStats } from '../src/lib/appStats';
import { needsEmailCheck } from '../src/lib/emailCheck';
import { LINK_SCREENS, membersOpen } from '../src/lib/emailLinks';
import { asksAgain, whatsNewStep } from '../src/lib/story';
import { colors } from '../src/theme';
import { MaintenanceOverlay } from '../src/components/MaintenanceScreen';
import { UpdateGate } from '../src/components/UpdateGate';
import { UpdateOffer } from '../src/components/UpdateOffer';
import { UrgentUpdates } from '../src/components/UrgentUpdates';
import { useMaintenanceRecoveries } from '../src/lib/maintenance';
import { chatScreenOptions, fitSheetOptions, formSheetOptions, navigationTheme, stackScreenOptions, sheetOptions } from '../src/navigation';

SplashScreen.preventAutoHideAsync().catch(() => {});
// Whether to say which versions this phone has, read before the first request
// (never waited for: until it's known, nothing is said).
loadAppStats();

function Navigator() {
  const { loading, signedIn, emailPending, user, refreshMe } = useAuth();
  // Signed in with a confirmed email: everything's open.
  const ready = signedIn && !emailPending;
  const router = useRouter();
  const offeredWhatsNew = useRef(false);
  const [offered, setOffered] = useState(false); // and it's had its turn to open
  // A link from an email that has its own screen goes first, then the story.
  const pathname = usePathname();
  const answeringLink = LINK_SCREENS.includes(pathname);
  const showing = useRef(pathname);
  useEffect(() => {
    showing.current = pathname;
  }, [pathname]);

  useEffect(() => {
    if (!loading) SplashScreen.hideAsync().catch(() => {});
  }, [loading]);

  // After sign-in: register for pushes and open chats from notification taps.
  useEffect(() => {
    if (!ready) return undefined;
    registerForPush().catch((error) => console.warn('Push registration failed', error));
    const open = (response) => {
      const path = notificationPath(response);
      if (path) router.push(path, { withAnchor: true });
    };
    // The tap that launched the app; cleared once handled, so signing out
    // and in again doesn't open that chat a second time.
    Notifications.getLastNotificationResponseAsync()
      .then((response) => {
        if (!response) return;
        Notifications.clearLastNotificationResponseAsync?.().catch(() => {});
        open(response);
      })
      .catch(() => {});
    const sub = Notifications.addNotificationResponseReceivedListener(open);
    return () => sub.remove();
  }, [ready, router]);

  // A night they opened from an email before signing in: on to it now. (Already
  // signed in, the link that started the app has opened it.)
  useEffect(() => {
    const path = membersOpen(ready);
    if (!path) return undefined;
    const timer = setTimeout(() => {
      if (showing.current !== path) router.push(path, { withAnchor: true });
    }, 0);
    return () => clearTimeout(timer);
  }, [ready, router]);

  // Once per member: the "what's new" story, and choosing a public photo.
  useEffect(() => {
    if (!ready) {
      offeredWhatsNew.current = false;
      setOffered(false);
      return;
    }
    if (answeringLink || offeredWhatsNew.current) return;
    offeredWhatsNew.current = true;
    refreshMe()
      .catch(() => null)
      .then((me) => {
        setTimeout(() => {
          if (me && !needsEmailCheck(me) && whatsNewStep(me)) router.push('/whats-new');
          setOffered(true);
        }, 600);
      });
  }, [ready, answeringLink, refreshMe, router]);

  // Its first two questions aren't left behind like the rest: whatever a link or a
  // notification opened instead, they come back over that.
  const again = ready && offered && asksAgain(user, pathname);
  useEffect(() => {
    if (!again) return undefined;
    const timer = setTimeout(() => router.push('/whats-new'), 600);
    return () => clearTimeout(timer);
  }, [again, router]);

  if (loading) return null;

  return (
    <Stack screenOptions={stackScreenOptions}>
      <Stack.Protected guard={ready}>
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="event/[id]" options={{ title: '' }} />
        {/* A chat is an inverted list: under a see-through header, iOS's
            scroll-edge blur covered every message and the title sat on top of
            them. Chats get a solid navy header and no edge effects. */}
        <Stack.Screen name="chat/[roomId]" options={{ title: 'Chat', ...chatScreenOptions }} />
        {/* Transparent, so dragging the photo down shows the chat behind it. */}
        <Stack.Screen
          name="chat-photo"
          options={{ presentation: 'transparentModal', headerShown: false, animation: 'fade', contentStyle: { backgroundColor: 'transparent' } }}
        />
        {/* Photos picked for a chat, with a caption, before they're sent. */}
        <Stack.Screen name="send-photos" options={{ presentation: 'fullScreenModal', headerShown: false }} />
        <Stack.Screen name="member/[id]" options={{ title: '' }} />
        <Stack.Screen name="gallery/[eventId]" options={{ title: 'Photos' }} />
        <Stack.Screen name="edit-profile" options={{ ...sheetOptions, title: 'Edit profile' }} />
        <Stack.Screen name="new-message" options={{ ...sheetOptions, title: 'New message', sheetAllowedDetents: [0.6, 1] }} />
        {/* Full screen, and only its own buttons (or Android's back) close it. */}
        <Stack.Screen name="whats-new" options={{ presentation: 'fullScreenModal', animation: 'fade', gestureEnabled: false, headerShown: false }} />
        <Stack.Screen name="notifications" options={{ title: 'Notifications' }} />
        <Stack.Screen name="new-group" options={{ ...sheetOptions, title: 'New group' }} />
        <Stack.Screen name="rsvp" options={{ ...formSheetOptions, title: 'Before you come' }} />
        <Stack.Screen name="change-password" options={{ ...formSheetOptions, title: 'Change password' }} />
        <Stack.Screen name="change-email" options={{ ...fitSheetOptions, title: 'Change email address' }} />
        {/* Reporting a member, photo, group or message (a reason, then send). */}
        <Stack.Screen name="report" options={{ ...formSheetOptions, title: 'Report' }} />
        {/* An admin, putting back a photo that was locked by mistake. It has its
            own title and buttons. */}
        <Stack.Screen name="photo-mistake" options={{ ...sheetOptions, headerShown: false }} />
        {/* Who to credit for photos being added to a night's gallery. */}
        <Stack.Screen name="upload-credit" options={{ ...formSheetOptions, title: 'Add photos' }} />
        <Stack.Screen name="chat-info" options={{ title: '' }} />
        <Stack.Screen name="chat-search" options={{ title: 'Search' }} />
        {/* A message's reactions and who's read it, and every emoji to react
            with: a sheet on iOS, a modal on Android. */}
        <Stack.Screen name="message-info" options={{ ...sheetOptions, title: 'Message info', sheetAllowedDetents: [0.5, 1] }} />
        <Stack.Screen name="emoji-picker" options={{ ...sheetOptions, title: 'Choose a reaction', sheetAllowedDetents: [0.6, 1] }} />
        {/* Once per member: read receipts are here, with the switch (src/components/chat/ReadReceiptsNote.js). */}
        <Stack.Screen name="read-receipts-note" options={{ ...fitSheetOptions, title: 'Read receipts' }} />
        <Stack.Screen
          name="photos"
          // Transparent, so dragging a photo down shows the gallery behind it.
          options={{
            presentation: 'transparentModal',
            animation: 'fade',
            title: '',
            headerTransparent: true,
            contentStyle: { backgroundColor: 'transparent' }
          }}
        />
      </Stack.Protected>
      {/* Until they open the link we emailed them. When a guard changes, the
          app goes to "/" and app/index.js picks the screen. */}
      <Stack.Protected guard={emailPending}>
        <Stack.Screen name="check-email" options={{ headerShown: false, gestureEnabled: false }} />
      </Stack.Protected>
      {/* Open to them too, confirmed or not. */}
      <Stack.Protected guard={signedIn}>
        <Stack.Screen name="delete-account" options={{ ...fitSheetOptions, title: 'Delete account' }} />
      </Stack.Protected>
      <Stack.Protected guard={!signedIn}>
        <Stack.Screen name="welcome" options={{ headerShown: false }} />
        <Stack.Screen name="sign-in" options={{ title: '' }} />
        <Stack.Screen name="register" options={{ title: 'Join' }} />
      </Stack.Protected>
      {/* Open signed in too: Change password links here ("Forgotten it?"). */}
      <Stack.Screen name="forgot-password" options={{ ...sheetOptions, title: 'Reset password' }} />
      {/* Links from our emails, signed in or not (src/components/LinkScreen.js). */}
      <Stack.Screen name="verify-email" options={{ headerShown: false, gestureEnabled: false }} />
      <Stack.Screen name="reset-password" options={{ headerShown: false, gestureEnabled: false }} />
      <Stack.Screen name="unsubscribe" options={{ headerShown: false, gestureEnabled: false }} />
      {/* Someone who's told us they're under 18: as they say so, and each time
          they sign in after that. Only its own buttons (or Android's Back) close it. */}
      <Stack.Screen name="adults-only" options={{ headerShown: false, animation: 'fade', gestureEnabled: false }} />
      {/* The guidelines (short and full), privacy and the photography notice: open to everyone. */}
      <Stack.Screen name="info/[page]" options={{ ...sheetOptions, title: '' }} />
      {/* Development builds: sign in from a link (scripts/sim-sign-in.sh). Elsewhere it redirects home. */}
      <Stack.Screen name="dev-sign-in" options={{ headerShown: false, animation: 'none' }} />
      {/* The way in (app/index.js sends you on): no header, or its name flashes as the app opens. */}
      <Stack.Screen name="index" options={{ headerShown: false }} />
      {/* Developer-only iPhone Duo layout preview (development builds). */}
      <Stack.Screen name="duo-preview" options={{ headerShown: false }} />
      <Stack.Screen name="duo-preview-item/[id]" options={{ title: '' }} />
    </Stack>
  );
}

export default function RootLayout() {
  const [fontsLoaded] = useFonts({
    Thelorin: require('../assets/fonts/Thelorin.otf'),
    PlayfairDisplay: require('../assets/fonts/PlayfairDisplay-Medium.ttf')
  });
  // After maintenance, start the screens afresh so they reload their data.
  const recoveries = useMaintenanceRecoveries();
  if (!fontsLoaded) return null;
  return (
    <GestureHandlerRootView style={{ flex: 1, backgroundColor: colors.navy }}>
      <SafeAreaProvider>
        {/* Keyboard frames on the UI thread, so the chat composer and form
            fields move with the keyboard instead of after it. */}
        <KeyboardProvider>
          <AuthProvider>
            <ChatProvider>
              <StatusBar style="light" />
              {/* Dark headers, menus and Back buttons, whatever the phone is set to. */}
              <ThemeProvider value={navigationTheme}>
                {/* A new version first, if there is one: before any link or notification opens. */}
                <UpdateGate>
                  <Navigator key={recoveries} />
                  {Updates.isEnabled ? <UpdateOffer /> : null}
                </UpdateGate>
              </ThemeProvider>
              <MaintenanceOverlay />
              {/* Over-the-air updates marked urgent apply on return to the app (docs/ota-updates.md). */}
              {Updates.isEnabled ? <UrgentUpdates /> : null}
              {process.env.EXPO_OS !== 'ios' ? <ActionSheetHost /> : null}
              {process.env.EXPO_OS === 'android' ? <DialogHost /> : null}
            </ChatProvider>
          </AuthProvider>
        </KeyboardProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
