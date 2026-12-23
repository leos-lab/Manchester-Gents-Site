import { useCallback, useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Stack, useFocusEffect, useRouter } from 'expo-router';
import * as Notifications from 'expo-notifications';
import { api } from '../lib/api';
import { useTabHref } from '../lib/useNightActions';
import { Icon } from './Icon';
import { colors, space, type, radius } from '../theme';

function useUnreadNotifications() {
  const [unread, setUnread] = useState(0);
  const refresh = useCallback(() => {
    api
      .notifications()
      .then((r) => setUnread(r.unread))
      .catch(() => {});
  }, []);
  useFocusEffect(refresh);
  useEffect(() => {
    const sub = Notifications.addNotificationReceivedListener(refresh);
    return () => sub.remove();
  }, [refresh]);
  return unread;
}

const upTo9 = (n) => (n > 9 ? '9+' : String(n));

function Badge({ count }) {
  return (
    <View style={styles.badge}>
      <Text style={styles.badgeText}>{upTo9(count)}</Text>
    </View>
  );
}

// Native header toolbar for the main tabs (in the side rail on a folded iPhone
// Duo): a bell for the notification inbox, with the unread count, plus any
// screen-specific actions ({ icon, label, onPress, badge }) before it. Every tab
// shows the same bell in the same place, so that corner never means something
// else on one screen.
// The buttons are `prominent` with a navy tint: iOS then fills their Liquid
// Glass with navy instead of picking light or dark glass from what's behind
// them (it went light grey over bright covers on the open iPhone Duo, with
// gold icons at about 1.6:1), so the bell looks the same over a photo, over
// navy and in the folded rail. Android's toolbar can't draw SF Symbols, so
// there they're plain header buttons.
export function NotificationToolbar({ actions = [] }) {
  const router = useRouter();
  const href = useTabHref();
  const unread = useUnreadNotifications();
  const label = unread ? `Notifications, ${unread} unread` : 'Notifications';
  // The inbox opens inside the tab, so the tab bar stays (N10).
  const openInbox = () => router.push(href('/notifications'));

  if (process.env.EXPO_OS === 'android') {
    return (
      <Stack.Screen
        options={{
          headerRight: () => (
            <View style={styles.buttons}>
              {actions.map((a) => (
                <Pressable key={a.icon} onPress={a.onPress} hitSlop={12} accessibilityRole="button" accessibilityLabel={a.label} style={styles.bell}>
                  <Icon name={a.icon} size={22} color={colors.gold} />
                  {a.badge ? <Badge count={a.badge} /> : null}
                </Pressable>
              ))}
              <Pressable onPress={openInbox} hitSlop={12} accessibilityRole="button" accessibilityLabel={label} style={styles.bell}>
                <Icon name={unread ? 'bell.badge' : 'bell'} size={22} color={colors.gold} />
                {unread ? <Badge count={unread} /> : null}
              </Pressable>
            </View>
          )
        }}
      />
    );
  }

  return (
    <Stack.Toolbar placement="right">
      {actions.map((a) => (
        <Stack.Toolbar.Button key={a.icon} onPress={a.onPress} variant="prominent" tintColor={colors.headerTint} accessibilityLabel={a.label}>
          <Stack.Toolbar.Icon sf={a.icon} />
          <Stack.Toolbar.Label>{a.label}</Stack.Toolbar.Label>
          {a.badge ? <Stack.Toolbar.Badge>{upTo9(a.badge)}</Stack.Toolbar.Badge> : null}
        </Stack.Toolbar.Button>
      ))}
      <Stack.Toolbar.Button onPress={openInbox} variant="prominent" tintColor={colors.headerTint} accessibilityLabel={label}>
        <Stack.Toolbar.Icon sf={unread ? 'bell.badge' : 'bell'} />
        <Stack.Toolbar.Label>{label}</Stack.Toolbar.Label>
        {unread ? <Stack.Toolbar.Badge>{upTo9(unread)}</Stack.Toolbar.Badge> : null}
      </Stack.Toolbar.Button>
    </Stack.Toolbar>
  );
}

const styles = StyleSheet.create({
  buttons: { flexDirection: 'row', alignItems: 'center', gap: space.lg },
  // Room for the badge: the header clips anything outside the button.
  bell: { padding: 6 },
  badge: {
    position: 'absolute',
    top: 0,
    right: 0,
    minWidth: 16,
    height: 16,
    paddingHorizontal: 3,
    borderRadius: radius.pill,
    backgroundColor: colors.danger,
    alignItems: 'center',
    justifyContent: 'center'
  },
  badgeText: { ...type.caption2, color: colors.white, fontWeight: '700', fontVariant: ['tabular-nums'] }
});
