import { NativeTabs } from 'expo-router/native-tabs';
import { useAuth } from '../../src/context/AuthContext';
import { useChat } from '../../src/context/ChatContext';
import { colors } from '../../src/theme';

// iOS only: on Android the same option takes away the tab bar's spacing for
// every screen in the tab, so a chat opened from Home had its message box
// hidden behind the bar.
const OWN_INSETS = process.env.EXPO_OS === 'ios';

// Android's bar in the club's colours: deep navy, a gold pill behind the
// open tab, every tab labelled, and a gold ripple. (iOS draws its own glass.)
const ANDROID_BAR =
  process.env.EXPO_OS === 'android'
    ? {
        backgroundColor: colors.navyDeep,
        indicatorColor: colors.goldWash,
        rippleColor: colors.goldWash,
        labelVisibilityMode: 'labeled',
        iconColor: { default: colors.textMuted, selected: colors.gold },
        labelStyle: { default: { color: colors.textMuted }, selected: { color: colors.gold, fontWeight: '600' } }
      }
    : null;

// Native tab bar: Liquid Glass on iOS (in the side rail on a folded iPhone
// Duo), Material on Android. The Admin tab only exists for admins.
// Every tab has a one-word-ish label as well as its symbol; iOS decides
// whether the folded Duo's narrow rail shows the labels (NativeTabs has no
// iOS option to force them), and VoiceOver always reads them.
export default function TabsLayout() {
  const { user } = useAuth();
  const { unreadTotal } = useChat();
  return (
    // The bar stays full size: shrunk to one icon on scroll, organisers didn't
    // know to tap it, and it covered the Messages screen's Send button.
    <NativeTabs tintColor={colors.gold} minimizeBehavior="never" {...ANDROID_BAR}>
      {/* Home and Profile lead with a full-bleed cover under the bars, and a
          night's photos do in all three of these, so they handle their own
          insets on iOS. Otherwise the tab turns a page's "never" into
          "automatic" as it opens, and the cover starts below the header. */}
      <NativeTabs.Trigger name="home" disableAutomaticContentInsets={OWN_INSETS}>
        <NativeTabs.Trigger.Icon sf="house.fill" md="home" />
        <NativeTabs.Trigger.Label>Home</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="events" disableAutomaticContentInsets={OWN_INSETS}>
        <NativeTabs.Trigger.Icon sf="calendar" md="event" />
        <NativeTabs.Trigger.Label>What’s on</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="chats">
        <NativeTabs.Trigger.Icon sf="bubble.left.and.bubble.right.fill" md="forum" />
        <NativeTabs.Trigger.Label>Chats</NativeTabs.Trigger.Label>
        {unreadTotal > 0 ? <NativeTabs.Trigger.Badge>{unreadTotal > 99 ? '99+' : String(unreadTotal)}</NativeTabs.Trigger.Badge> : null}
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="profile" disableAutomaticContentInsets={OWN_INSETS}>
        <NativeTabs.Trigger.Icon sf="person.crop.circle.fill" md="account_circle" />
        <NativeTabs.Trigger.Label>Profile</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="admin" hidden={!user?.isAdmin}>
        <NativeTabs.Trigger.Icon sf="shield.lefthalf.filled" md="admin_panel_settings" />
        <NativeTabs.Trigger.Label>Admin</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>
    </NativeTabs>
  );
}
