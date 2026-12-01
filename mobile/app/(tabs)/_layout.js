import { NativeTabs } from 'expo-router/native-tabs';
import { useAuth } from '../../src/context/AuthContext';
import { useChat } from '../../src/context/ChatContext';
import { colors } from '../../src/theme';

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
    <NativeTabs tintColor={colors.gold} minimizeBehavior="never">
      {/* Home and Profile lead with a full-bleed cover under the bars, so they
          handle their own insets (otherwise iOS insets their first scroll view). */}
      <NativeTabs.Trigger name="home" disableAutomaticContentInsets>
        <NativeTabs.Trigger.Icon sf="house.fill" md="home" />
        <NativeTabs.Trigger.Label>Home</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="events">
        <NativeTabs.Trigger.Icon sf="calendar" md="event" />
        <NativeTabs.Trigger.Label>What’s on</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="chats">
        <NativeTabs.Trigger.Icon sf="bubble.left.and.bubble.right.fill" md="forum" />
        <NativeTabs.Trigger.Label>Chats</NativeTabs.Trigger.Label>
        {unreadTotal > 0 ? (
          <NativeTabs.Trigger.Badge>{unreadTotal > 99 ? '99+' : String(unreadTotal)}</NativeTabs.Trigger.Badge>
        ) : null}
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="profile" disableAutomaticContentInsets>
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
