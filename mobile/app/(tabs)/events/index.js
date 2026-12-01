import { useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { Stack, useRouter } from 'expo-router';
import { EmptyState } from '../../../src/components/EmptyState';
import { Button } from '../../../src/components/Button';
import { colors, space, MAX_CONTENT_WIDTH } from '../../../src/theme';
import { Gutter } from '../../../src/lib/layout';
import { NotificationToolbar } from '../../../src/components/NotificationBell';
import { SplitView } from '../../../src/components/SplitView';
import { EventDetail } from '../../../src/screens/EventDetail';
import { useFoldToStack, useSelection, useSplit } from '../../../src/lib/duo';
import { CoverShelf, NightBand, NightStrip } from '../../../src/components/night';
import { nightWhen, nightWhere, rsvpStatus, shelfDate, stripStatus } from '../../../src/lib/nights';
import { useNights } from '../../../src/lib/useNights';

// What's on: the nights to come as strips, each with its own cover (the next
// one larger), then past nights as a shelf of covers that open their photos.
export default function Events() {
  const router = useRouter();
  // iPhone Duo unfolded (or any window with room): list | selected night.
  // Folding pushes the open night, unfolding brings it back (src/lib/duo.js).
  const split = useSplit();
  const [selected, select] = useSelection('events');
  const eventHref = (s) => ({ pathname: '/event/[id]', params: { id: s.id, pane: 'events' } });
  useFoldToStack({ split, selected, href: eventHref });
  const openEvent = (id) => {
    select({ id });
    if (!split) router.push(eventHref({ id }));
  };
  const { overview, error, reload } = useNights();
  const [refreshing, setRefreshing] = useState(false);
  const [width, setWidth] = useState(0);

  const refresh = async () => {
    setRefreshing(true);
    await reload();
    setRefreshing(false);
  };

  const now = new Date();
  const lead = overview?.lead;
  // The night on now counts as coming up until the morning after.
  const coming = overview ? [...(lead && lead.phase !== 'after' ? [lead.event] : []), ...overview.later] : [];
  const past = overview ? [...(lead?.phase === 'after' ? [lead.event] : []), ...overview.past] : [];
  const columns = width >= 560 ? 4 : width >= 330 ? 3 : 2;

  const list = (
    <Gutter base={space.lg}>
      {(gutter) => (
        <ScrollView
          style={styles.list}
          contentInsetAdjustmentBehavior="automatic"
          contentContainerStyle={[styles.container, gutter]}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={colors.gold} />}
        >
          <View onLayout={(e) => setWidth(Math.floor(e.nativeEvent.layout.width))} style={styles.inner}>
            {error && !overview ? (
              <EmptyState symbol="wifi.exclamationmark" title="Can’t load the nights" message={error}>
                <Button title="Try again" variant="secondary" onPress={refresh} />
              </EmptyState>
            ) : null}

            {overview ? (
              coming.length ? (
                <NightBand title="Coming up" sub={coming.length > 1 ? 'Each night gets its cover once it’s announced.' : null}>
                  <View style={styles.strips}>
                    {coming.map((e, i) => (
                      <NightStrip
                        key={e.id}
                        event={e}
                        big={i === 0}
                        when={i === 0 ? nightWhen(e, now) : nightWhere(e, now)}
                        status={stripStatus(e)}
                        selected={split && selected?.id === e.id}
                        onPress={() => openEvent(e.id)}
                      />
                    ))}
                  </View>
                </NightBand>
              ) : (
                <NightBand title="Coming up" sub="The next night is on its way. We’ll send you a notification as soon as it’s announced." />
              )
            ) : null}

            {past.length && width ? (
              <NightBand title="Past nights" sub="Every night by its cover. Open one for its photos.">
                <CoverShelf
                  layout="grid"
                  width={width}
                  columns={columns}
                  items={past.map((e) => ({ event: e, date: shelfDate(e, now), detail: rsvpStatus(e) === 'CONFIRMED' ? 'You were there' : null }))}
                  onOpen={(e) => router.push(`/gallery/${e.id}`)}
                />
              </NightBand>
            ) : null}
          </View>
        </ScrollView>
      )}
    </Gutter>
  );

  return (
    <>
      {/* A large title would change the header's height as the list scrolls,
          moving the pane beside it. */}
      <Stack.Screen options={{ headerLargeTitle: !split }} />
      <NotificationToolbar />
      <SplitView
        split={split}
        list={list}
        detail={
          selected ? (
            <EventDetail key={selected.id} id={selected.id} embedded />
          ) : (
            <View style={styles.noEvent}>
              <EmptyState symbol="calendar" title="No night open" message="Choose a night from the list." />
            </View>
          )
        }
      />
    </>
  );
}

const styles = StyleSheet.create({
  list: { flex: 1, backgroundColor: colors.navy },
  noEvent: { flex: 1, justifyContent: 'center', backgroundColor: colors.navy },
  container: { paddingTop: space.md, paddingBottom: 140, width: '100%', maxWidth: MAX_CONTENT_WIDTH, alignSelf: 'center' },
  inner: { gap: 40 },
  strips: { gap: space.md }
});
