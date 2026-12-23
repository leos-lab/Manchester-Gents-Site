import { useCallback, useEffect, useRef, useState } from 'react';
import { FlatList, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Alert } from '../../../../src/lib/alert';
import { Stack, useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { Image } from 'expo-image';
import * as Haptics from 'expo-haptics';
import { api, privateImage } from '../../../../src/lib/api';
import { useLoader } from '../../../../src/lib/useLoader';
import { Gutter } from '../../../../src/lib/layout';
import { firstName } from '../../../../src/lib/format';
import { clockTime, dayLabel } from '../../../../src/lib/tonight';
import { lines } from '../../../../src/components/admin/overview';
import {
  applyArrival,
  doorCount,
  doorCountLabel,
  doorGuests,
  doorWindow,
  filterDoor,
  isDoorOpen,
  keepNewerTicks,
  markPending,
  settlePending,
  withPending
} from '../../../../src/lib/door';
import { Avatar } from '../../../../src/components/Avatar';
import { Button } from '../../../../src/components/Button';
import { Chip } from '../../../../src/components/Chip';
import { EmptyState } from '../../../../src/components/EmptyState';
import { Icon } from '../../../../src/components/Icon';
import { useKeyboardDone } from '../../../../src/components/KeyboardDone';
import { TextInput } from '../../../../src/components/TextInput';
import { colors, radius, space, type } from '../../../../src/theme';

// Other admins may be on the door too.
const REFRESH_MS = 20000;

// The door list for one night: everyone going, in name order, with their
// reference photo. Tap someone as they arrive; tap again to undo. Ticks show
// at once and go back if the server says no.
export default function DoorList() {
  const { eventId } = useLocalSearchParams();
  const router = useRouter();
  const keyboard = useKeyboardDone();
  // One counter for loads and ticks: a load remembers the step it started
  // at, a tick the step it finished at, so a reload that set off before a
  // tick landed (the 20 s refresh) can't put the old time back.
  const step = useRef(0);
  const touched = useRef({});
  const { data, error, refreshing, refresh, reload } = useLoader(async () => {
    const startedAt = ++step.current;
    return { ...(await api.admin.event(eventId)), startedAt };
  });
  const [guests, setGuests] = useState(null);
  const [pending, setPending] = useState({});
  const seq = useRef(0);
  const [q, setQ] = useState('');
  const [show, setShow] = useState('all');

  useEffect(() => {
    if (data) setGuests((current) => keepNewerTicks(doorGuests(data.attendees), current, touched.current, data.startedAt));
  }, [data]);

  useFocusEffect(
    useCallback(() => {
      const timer = setInterval(reload, REFRESH_MS);
      return () => clearInterval(timer);
    }, [reload])
  );

  const toggle = async (g) => {
    if (pending[g.id]) return; // one call per member at a time
    const arrived = !g.checkedInAt;
    const n = ++seq.current;
    Haptics.selectionAsync().catch(() => {});
    setPending((p) => markPending(p, g.id, arrived ? new Date().toISOString() : null, n));
    try {
      const result = await api.admin.door(eventId, g.id, arrived);
      touched.current[g.id] = ++step.current;
      setGuests((list) => applyArrival(list, g.id, result.checkedInAt));
    } catch (e) {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
      Alert.alert(arrived ? `Couldn’t mark ${firstName(g.name)} as here` : `Couldn’t undo ${firstName(g.name)}`, e.message);
    } finally {
      setPending((p) => settlePending(p, g.id, n));
    }
  };

  const shown = guests ? withPending(guests, pending) : [];
  const count = doorCount(shown);
  const list = filterDoor(shown, q, show);
  const event = data?.event;

  if (!guests) {
    return (
      <ScrollView style={styles.screen} contentInsetAdjustmentBehavior="automatic">
        <Stack.Screen options={{ title: 'On the door' }} />
        {error ? (
          <EmptyState symbol="exclamationmark.triangle" title="Can’t load the door list" message={error}>
            <Button title="Try again" variant="secondary" onPress={refresh} />
          </EmptyState>
        ) : null}
      </ScrollView>
    );
  }

  // An old link, or the page left open: the way in is hidden outside this.
  if (event && !isDoorOpen(event)) {
    const { opens, closes } = doorWindow(event);
    const early = Date.now() < opens;
    return (
      <ScrollView style={styles.screen} contentInsetAdjustmentBehavior="automatic">
        <Stack.Screen options={{ title: 'On the door' }} />
        <EmptyState
          symbol="checkmark.circle"
          title={early ? 'Not open yet' : 'Closed'}
          message={
            early
              ? `The door list for ${event.title} opens on ${dayLabel(opens)}, a week before.`
              : `The door list for ${event.title} closed on ${dayLabel(closes)}, a week after.`
          }
        >
          <Button title="Open the guest list" variant="secondary" onPress={() => router.replace(`/home/admin/event/${eventId}?focus=guests`)} />
        </EmptyState>
      </ScrollView>
    );
  }

  return (
    <>
      <Stack.Screen options={{ title: 'On the door' }} />
      <Gutter base={space.lg}>
        {(gutter) => (
          <FlatList
            style={styles.screen}
            contentInsetAdjustmentBehavior="automatic"
            contentContainerStyle={[styles.content, gutter]}
            data={list}
            keyExtractor={(g) => g.id}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="on-drag"
            extraData={pending}
            refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={colors.gold} />}
            ListHeaderComponent={
              <View style={styles.header}>
                {event ? <Text style={styles.event}>{event.title}</Text> : null}
                <Text style={styles.count} accessibilityRole="header">
                  {doorCountLabel(count)}
                </Text>
                <TextInput
                  {...keyboard.inputProps}
                  style={styles.search}
                  placeholder="Search name or @handle"
                  placeholderTextColor={colors.textFaint}
                  value={q}
                  onChangeText={setQ}
                  autoCapitalize="none"
                  autoCorrect={false}
                  clearButtonMode="while-editing"
                  returnKeyType="search"
                />
                {keyboard.bar}
                <View style={styles.chips}>
                  <Chip label={`Everyone ${count.total}`} tone={show === 'all' ? 'gold' : 'default'} onPress={() => setShow('all')} />
                  <Chip label={`To come ${count.total - count.here}`} tone={show === 'waiting' ? 'gold' : 'default'} onPress={() => setShow('waiting')} />
                  <Chip label={`Here ${count.here}`} tone={show === 'here' ? 'gold' : 'default'} onPress={() => setShow('here')} />
                </View>
                <Button title="Add a gent at the door" variant="secondary" onPress={() => router.push(`/home/admin/add-guests?eventId=${eventId}&door=1`)} />
              </View>
            }
            ListEmptyComponent={
              <Text style={styles.empty}>
                {q.trim()
                  ? `No one going matches “${q.trim()}”.`
                  : show === 'here'
                    ? 'No one’s arrived yet.'
                    : show === 'waiting'
                      ? 'Everyone’s here.'
                      : 'No one’s going yet.'}
              </Text>
            }
            renderItem={({ item: g, index }) => {
              const here = Boolean(g.checkedInAt);
              return (
                <Pressable
                  onPress={() => toggle(g)}
                  onLongPress={() => router.push(`/home/admin/member/${g.id}`)}
                  style={({ pressed }) => [styles.row, index === 0 && styles.first, index === list.length - 1 && styles.last, pressed && styles.pressed]}
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: here, busy: Boolean(pending[g.id]) }}
                  accessibilityLabel={`${g.name}${here ? `, here since ${clockTime(g.checkedInAt)}` : ''}`}
                  accessibilityHint={here ? 'Double-tap to undo. Hold to view the member.' : 'Double-tap to mark as here. Hold to view the member.'}
                >
                  {g.referencePhotoUrl ? (
                    <Image source={privateImage(g.referencePhotoUrl)} style={styles.reference} contentFit="cover" recyclingKey={g.id} />
                  ) : (
                    <Avatar name={g.name} uri={g.avatarUrl} size={52} />
                  )}
                  <View style={styles.text}>
                    <Text style={[styles.name, here && styles.nameHere]} numberOfLines={1}>
                      {g.name}
                    </Text>
                    <Text style={styles.subtitle} numberOfLines={3}>
                      {lines(
                        g.instagramHandle ? `@${g.instagramHandle}` : null,
                        g.isPlaceholder ? 'Not signed up yet' : g.eventsAttended <= 1 ? 'First night' : null,
                        g.specialRequests ? `Note: ${g.specialRequests}` : null
                      ) || ' '}
                    </Text>
                  </View>
                  {here ? (
                    <View style={styles.status}>
                      <Icon name="checkmark.circle.fill" size={28} color={colors.success} />
                      <Text style={styles.time}>{clockTime(g.checkedInAt)}</Text>
                    </View>
                  ) : (
                    <View style={styles.status}>
                      <View style={styles.circle} />
                    </View>
                  )}
                </Pressable>
              );
            }}
            ListFooterComponent={
              list.length ? <Text style={styles.footer}>Tap someone as they arrive; tap again to undo. Hold to see their details.</Text> : null
            }
          />
        )}
      </Gutter>
    </>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.navy },
  content: { paddingBottom: space.tabBarClearance },
  header: { gap: space.md, paddingVertical: space.lg },
  event: { ...type.subhead, color: colors.textMuted },
  count: { ...type.title1, color: colors.text, fontWeight: '700', fontVariant: ['tabular-nums'] },
  search: {
    backgroundColor: colors.card,
    borderRadius: radius.pill,
    color: colors.text,
    fontSize: type.callout.fontSize,
    paddingHorizontal: space.lg,
    paddingVertical: space.md
  },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  empty: { ...type.subhead, color: colors.textMuted, textAlign: 'center', paddingVertical: space.xl },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    backgroundColor: colors.card,
    paddingHorizontal: space.lg,
    paddingVertical: space.md,
    minHeight: 72,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border
  },
  first: { borderTopLeftRadius: radius.lg, borderTopRightRadius: radius.lg },
  last: { borderBottomLeftRadius: radius.lg, borderBottomRightRadius: radius.lg, borderBottomWidth: 0 },
  pressed: { backgroundColor: colors.cardPressed },
  reference: { width: 52, height: 52, borderRadius: radius.sm },
  text: { flex: 1, gap: space.xxs },
  name: { ...type.headline, color: colors.text },
  nameHere: { color: colors.textMuted },
  subtitle: { ...type.footnote, color: colors.textMuted },
  status: { width: 52, alignItems: 'center', gap: space.xxs },
  circle: { width: 28, height: 28, borderRadius: radius.pill, borderWidth: 2, borderColor: colors.textFaint },
  time: { ...type.caption, color: colors.success, fontWeight: '600' },
  footer: { ...type.footnote, color: colors.textFaint, marginTop: space.sm, marginHorizontal: space.xs }
});
