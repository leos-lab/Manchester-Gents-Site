import { useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import { Stack } from 'expo-router';
import { useLargeTitle } from '../../../src/components/LargeTitle';
import { EmptyState } from '../../../src/components/EmptyState';
import { Button } from '../../../src/components/Button';
import { colors, space, MAX_CONTENT_WIDTH } from '../../../src/theme';
import { Gutter } from '../../../src/lib/layout';
import { NotificationToolbar } from '../../../src/components/NotificationBell';
import { PreviewLink } from '../../../src/components/PreviewLink';
import { SplitView } from '../../../src/components/SplitView';
import { EventDetail } from '../../../src/screens/EventDetail';
import { useDefaultSelection, useFoldToStack, useKeptScroll, useSelection, useSplit } from '../../../src/lib/duo';
import { CoverShelf, NightBand, NightStrip } from '../../../src/components/night';
import { nightWhen, nightWhere, shelfDate, shelfDetail, stripStatus } from '../../../src/lib/nights';
import { useNights } from '../../../src/lib/useNights';
import { addNightToCalendar, galleryHref } from '../../../src/lib/useNightActions';

const TAB = 'events';

// What's on: the nights to come as strips, each with its own cover (the next
// one larger), then past nights as a shelf of covers that open their photos.
// Nights and photos open inside this tab, so its bar stays (the side rail
// on a folded iPhone Duo).
export default function Events() {
  // iPhone Duo unfolded (or any window with room): list | selected night.
  // Folding pushes the open night, unfolding brings it back (src/lib/duo.js).
  const split = useSplit();
  const [selected, select] = useSelection('events');
  const eventHref = (s) => ({ pathname: '/events/event/[id]', params: { id: s.id, pane: 'events' } });
  useFoldToStack({ split, selected, href: eventHref });
  const kept = useKeptScroll('events', split);
  const large = useLargeTitle('What’s on', !split);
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
  // Two panes: open the next night beside the list rather than an empty pane.
  useDefaultSelection({ key: 'events', split, selected, select, candidate: (coming[0] || past[0]) && { id: (coming[0] || past[0]).id } });
  // Covers per row: four in a wide list, then three, then two; never one.
  // Larger text needs wider covers for the date and photo count (F9, L16).
  const { fontScale } = useWindowDimensions();
  const minCover = 100 * Math.min(Math.max(fontScale, 1), 1.6);
  const columns = Math.max(2, Math.min(4, Math.floor((width + space.md) / (minCover + space.md))));

  const list = (
    <Gutter base={space.lg}>
      {(gutter) => (
        <ScrollView
          key={kept.listKey}
          ref={kept.ref}
          {...kept.scrollProps}
          onScroll={(e) => {
            kept.scrollProps.onScroll?.(e);
            large.onScroll?.(e);
          }}
          scrollEventThrottle={large.onScroll ? 16 : 32}
          style={styles.list}
          contentInsetAdjustmentBehavior="automatic"
          contentContainerStyle={[styles.container, gutter]}
          // With a chat's keyboard up in the pane beside it, a tap here acts
          // straight away instead of only closing the keyboard (L21).
          keyboardShouldPersistTaps="handled"
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={colors.gold} />}
        >
          {large.header}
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
                      // One pane: a link (press and hold for a preview and
                      // "Add to calendar"). Two panes: it opens beside the list.
                      <PreviewLink
                        key={e.id}
                        href={split ? null : eventHref({ id: e.id })}
                        menu={[{ title: 'Add to calendar', icon: 'calendar.badge.plus', onPress: () => addNightToCalendar(e) }]}
                      >
                        <NightStrip
                          event={e}
                          big={i === 0}
                          when={i === 0 ? nightWhen(e, now) : nightWhere(e, now)}
                          status={stripStatus(e)}
                          selected={split && selected?.id === e.id}
                          {...(split ? { onPress: () => select({ id: e.id }) } : null)}
                        />
                      </PreviewLink>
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
                  items={past.map((e) => ({ event: e, date: shelfDate(e, now), detail: shelfDetail(e) }))}
                  // One pane: a cover opens the night's photos. Two panes:
                  // the night's page opens beside the list (with "See all"
                  // for its photos), so the list stays in view (D10).
                  {...(split
                    ? { onOpen: (e) => select({ id: e.id }), openLabel: 'Open the night beside the list', selectedId: selected?.id }
                    : { hrefFor: (e) => galleryHref(e.id, TAB) })}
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
      <Stack.Screen options={{ headerLargeTitle: !split, ...large.options }} />
      <NotificationToolbar />
      <SplitView
        split={split}
        list={list}
        detail={
          selected ? (
            <EventDetail key={selected.id} id={selected.id} embedded tab={TAB} />
          ) : (
            <View style={styles.noEvent}>
              <EmptyState symbol="calendar" title="Nothing on yet" message="When a night is announced, it opens here." />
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
  container: { paddingTop: space.md, paddingBottom: space.tabBarClearance, width: '100%', maxWidth: MAX_CONTENT_WIDTH, alignSelf: 'center' },
  inner: { gap: space.xxxl },
  strips: { gap: space.md }
});
