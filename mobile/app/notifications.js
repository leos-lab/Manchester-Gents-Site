import { useCallback, useMemo, useRef, useState } from 'react';
import { Pressable, RefreshControl, SectionList, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { api } from '../src/lib/api';
import { inboxTime } from '../src/lib/format';
import { notificationTitle } from '../src/lib/notificationWords';
import { groupByDay } from '../src/lib/dayGroups';
import { useTabHref } from '../src/lib/useNightActions';
import { useGutter } from '../src/lib/layout';
import { EmptyState } from '../src/components/EmptyState';
import { colors, radius, space, MAX_CONTENT_WIDTH, type } from '../src/theme';

// The notification inbox: announcements, reminders, new events and (for
// admins) sign-ups, app requests and reports. Opening it marks everything
// read; what was unread when it opened stays under "New" while the screen is
// open, the rest is "Earlier". Both are grouped under Today, Yesterday,
// weekdays and older headings, so each row shows its time, or its date where
// the heading isn't one day.
export default function NotificationsScreen() {
  const router = useRouter();
  // What a notification opens stays in the tab the inbox is in (N10).
  const href = useTabHref();
  const gutter = useGutter(space.lg);
  const [items, setItems] = useState(null);
  const [tab, setTab] = useState(null); // 'new' | 'read', chosen on first load
  const [refreshing, setRefreshing] = useState(false);
  const fresh = useRef(new Set()); // unread when they were shown

  const load = useCallback(async () => {
    try {
      const { notifications, unread } = await api.notifications();
      notifications.forEach((n) => !n.readAt && fresh.current.add(n.id));
      setItems(notifications);
      setTab((current) => current || (fresh.current.size ? 'new' : 'read'));
      if (unread) api.markNotificationsRead().catch(() => {});
    } catch {
      setItems((current) => current || []);
    }
  }, []);

  const sections = useMemo(() => {
    const list = (items || []).filter((n) => (tab === 'new') === fresh.current.has(n.id));
    return groupByDay(list, (n) => n.createdAt);
  }, [items, tab]);
  const newCount = (items || []).filter((n) => fresh.current.has(n.id)).length;

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  return (
    <SectionList
      style={styles.screen}
      contentInsetAdjustmentBehavior="automatic"
      contentContainerStyle={[styles.content, gutter]}
      sections={sections}
      keyExtractor={(n) => n.id}
      stickySectionHeadersEnabled={false}
      ListHeaderComponent={
        <View style={styles.tabs} accessibilityRole="tablist">
          {[
            ['new', newCount ? `New ${newCount}` : 'New'],
            ['read', 'Earlier']
          ].map(([key, label]) => (
            <Pressable
              key={key}
              onPress={() => setTab(key)}
              style={[styles.tab, tab === key && styles.tabActive]}
              accessibilityRole="tab"
              accessibilityState={{ selected: tab === key }}
            >
              <Text style={[styles.tabText, tab === key && styles.tabTextActive]}>{label}</Text>
            </Pressable>
          ))}
        </View>
      }
      renderSectionHeader={({ section }) => <Text style={styles.sectionTitle}>{section.title}</Text>}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={async () => {
            setRefreshing(true);
            await load();
            setRefreshing(false);
          }}
          tintColor={colors.gold}
        />
      }
      renderItem={({ item }) => (
        <Pressable
          onPress={() => item.path && router.push(href(item.path), { withAnchor: true })}
          style={({ pressed }) => [styles.row, pressed && item.path && styles.pressed]}
          accessibilityRole={item.path ? 'button' : 'text'}
        >
          {fresh.current.has(item.id) ? <View style={styles.dot} accessibilityLabel="New" /> : <View style={styles.dotSpace} />}
          <View style={styles.text}>
            <View style={styles.topLine}>
              <Text style={[styles.title, fresh.current.has(item.id) && styles.unread]} numberOfLines={2}>
                {notificationTitle(item.title)}
              </Text>
              <Text style={styles.time}>{inboxTime(item.createdAt)}</Text>
            </View>
            <Text style={styles.body}>{item.body}</Text>
          </View>
        </Pressable>
      )}
      ItemSeparatorComponent={() => <View style={styles.separator} />}
      ListEmptyComponent={
        items ? (
          // Only point at Earlier when there's something there (L12).
          tab === 'new' && items.length ? (
            <EmptyState symbol="checkmark.circle" title="You’re all caught up" message="Notifications you’ve already seen are under Earlier." />
          ) : tab === 'read' && newCount ? (
            <EmptyState symbol="bell" title="Nothing earlier" message="Everything so far is under New. Once you’ve seen them, they move here." />
          ) : (
            <EmptyState symbol="bell" title="Nothing yet" message="Announcements, reminders and new nights will appear here." />
          )
        ) : null
      }
    />
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.navy },
  content: { paddingVertical: space.md, width: '100%', maxWidth: MAX_CONTENT_WIDTH, alignSelf: 'center' },
  row: { flexDirection: 'row', gap: space.md, paddingVertical: space.md, paddingHorizontal: space.sm, borderRadius: radius.md, borderCurve: 'continuous' },
  pressed: { backgroundColor: colors.cardPressed },
  dot: { width: 9, height: 9, borderRadius: radius.pill, backgroundColor: colors.gold, marginTop: 7 },
  dotSpace: { width: 9 },
  text: { flex: 1, gap: 3 },
  topLine: { flexDirection: 'row', justifyContent: 'space-between', gap: space.sm },
  title: { ...type.callout, color: colors.text, flexShrink: 1 },
  unread: { fontWeight: '700' },
  time: { ...type.footnote, color: colors.textFaint },
  body: { ...type.subhead, color: colors.textMuted, lineHeight: 21 },
  tabs: { flexDirection: 'row', gap: space.sm, marginBottom: space.sm },
  tab: { paddingHorizontal: space.md, paddingVertical: space.sm, borderRadius: radius.pill, backgroundColor: colors.card },
  tabActive: { backgroundColor: colors.gold },
  tabText: { ...type.subhead, color: colors.textMuted, fontWeight: '600' },
  tabTextActive: { color: colors.navy },
  sectionTitle: { ...type.headline, color: colors.text, marginTop: space.lg, marginBottom: space.xs, paddingHorizontal: space.sm },
  separator: { height: StyleSheet.hairlineWidth, backgroundColor: colors.border, marginLeft: space.xl }
});
