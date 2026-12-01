import { useCallback, useEffect, useState } from 'react';
import { Alert, RefreshControl, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { Stack, useFocusEffect, useRouter } from 'expo-router';
import { useHeaderHeight } from 'expo-router/react-navigation';
import { api } from '../lib/api';
import { Button } from '../components/Button';
import { Content } from '../components/Content';
import { EmptyState } from '../components/EmptyState';
import { GalleryStrip } from '../components/GalleryStrip';
import { usePane } from '../components/SplitView';
import { CoverAside, Faces, NightActions, NightBand, NightCover, NightPanel, NightSentence, NightSub, Timeline } from '../components/night';
import { clockTime, nightDateLabel, nightPhase, londonParts } from '../lib/tonight';
import { coverActions, coverAside, lastTimeHere, nightWhen, rsvpStatus } from '../lib/nights';
import { coverHeight } from '../lib/useNights';
import { openDirections, useNightActions } from '../lib/useNightActions';
import { colors, fonts, space } from '../theme';

// One night: app/event/[id].js, or `embedded` in the Events tab's detail
// pane beside the list when the iPhone Duo is unfolded (no header of its own
// there, and sized to the pane rather than the window). Opens with its cover
// and name, then the evening, your place, who's coming and getting there.
export function EventDetail({ id, embedded = false }) {
  const router = useRouter();
  const pane = usePane();
  const win = useWindowDimensions();
  const headerHeight = useHeaderHeight();
  const width = embedded && pane ? pane.width : win.width;
  const height = embedded && pane ? pane.height : win.height;
  const runAction = useNightActions();
  const [event, setEvent] = useState(null);
  const [previous, setPrevious] = useState(null);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    try {
      const { event: e } = await api.event(id);
      setEvent(e);
      setError(null);
    } catch (e) {
      setError(e.message);
    }
  }, [id]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  // "Last time here": the last earlier night at the same venue.
  const location = event?.location;
  useEffect(() => {
    if (!location) return undefined;
    let cancelled = false;
    api
      .events('past')
      .then(({ events }) => !cancelled && setPrevious(lastTimeHere({ id, location, startTime: event.startTime }, events)))
      .catch(() => {});
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, location]);

  const status = rsvpStatus(event);
  const going = status === 'CONFIRMED';

  // Gives a place back, or leaves the waiting list (the same request).
  const giveBack = () =>
    Alert.alert(
      going ? 'Give your place back?' : 'Leave the waiting list?',
      going ? 'Someone on the waiting list can have it. You’ll also leave the night’s chat.' : undefined,
      [
        { text: going ? 'Keep my place' : 'Stay on it', style: 'cancel' },
        {
          text: going ? 'Give it back' : 'Leave',
          style: 'destructive',
          onPress: async () => {
            setBusy(true);
            try {
              await api.cancelRsvp(id);
              await load();
            } catch (e) {
              Alert.alert('Couldn’t do that', e.message);
            } finally {
              setBusy(false);
            }
          }
        }
      ]
    );

  if (error && !event) {
    return (
      <View style={styles.screen}>
        <EmptyState symbol="exclamationmark.triangle" title="This night isn’t available" message={error}>
          <Button title="Try again" variant="secondary" onPress={load} />
        </EmptyState>
      </View>
    );
  }
  if (!event) return <View style={styles.screen} />;

  const now = new Date();
  const phase = nightPhase(event, now);
  const started = new Date(event.startTime) <= now;
  const closed = Boolean(event.signupDeadline) && new Date(event.signupDeadline) < now;
  const full = event.spotsLeft === 0 && !going;
  const actions = coverActions(event, { now, status, canChat: event.canChat });
  const aside = coverAside(event, { now, status, photos: event.photoCount ?? null });
  const guests = event.attendees || [];
  const count = event.attendeeCount || 0;
  const wide = width >= 640;
  const titleSize = height < 560 ? 44 : width >= 600 ? 64 : 48;
  const thisYear = londonParts(now)?.year;
  const timeline = event.endTime
    ? [
        { time: clockTime(event.startTime), text: 'Doors open' },
        { time: clockTime(event.endTime), text: 'The night wraps up' }
      ]
    : [];

  return (
    <>
      {embedded ? null : <Stack.Screen options={{ title: '', headerTransparent: true, scrollEdgeEffects: { top: 'hidden', bottom: 'automatic', left: 'automatic', right: 'automatic' } }} />}
      <ScrollView
        style={styles.screen}
        contentInsetAdjustmentBehavior="never"
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={async () => {
              setRefreshing(true);
              await load();
              setRefreshing(false);
            }}
            tintColor={colors.gold}
            progressViewOffset={embedded ? 0 : headerHeight}
          />
        }
      >
        <NightCover
          event={event}
          width={width}
          height={Math.round(coverHeight({ width, height }) * (embedded ? 0.8 : 0.88))}
          topInset={embedded ? 0 : headerHeight}
          aside={aside ? <CoverAside {...aside} people={guests.slice(0, 4)} align={wide ? 'right' : 'left'} /> : null}
        >
          <NightSentence gold={phase === 'tonight'} size={titleSize}>
            {event.title}
          </NightSentence>
          <NightSub>
            {event.subtitle ? `${event.subtitle}\n` : ''}
            {`${nightWhen(event, now)}.`}
          </NightSub>
          <NightActions actions={actions} onAction={(action) => runAction(action, event)} />
        </NightCover>

        <Content style={[styles.body, wide && styles.bodyWide]}>
          <View style={[styles.main, wide && styles.mainWide]}>
            {event.description ? <Text style={styles.lede}>{event.description}</Text> : null}

            {timeline.length ? (
              <NightBand title="The evening">
                <Timeline items={timeline} />
              </NightBand>
            ) : null}

            {/* Not booked yet: the cover's "Count me in" is the way in. */}
            {!started && (status || closed || full) ? (
              <PlacePanel
                event={event}
                status={status}
                closed={closed}
                full={full}
                busy={busy}
                onChat={() => runAction({ key: 'chat' }, event)}
                onGiveBack={giveBack}
              />
            ) : null}

            {started && event.hasGallery ? <GalleryStrip eventId={event.id} onOpen={() => router.push(`/gallery/${event.id}`)} /> : null}

            <NightBand
              title={started ? 'Who came' : 'Who’s coming'}
              sub={
                guests.length
                  ? null
                  : count === 0
                    ? started
                      ? 'No one was on the guest list.'
                      : 'No one has booked yet.'
                    : `${count === 1 ? 'One gent' : `${count} gents`} ${started ? (count === 1 ? 'was' : 'were') : count === 1 ? 'is' : 'are'} on the guest list.${started || going ? '' : ' You’ll see who once you’re on it too.'}`
              }
            >
              {guests.length ? (
                <Faces people={guests} max={wide ? 12 : 8} total={Math.max(count, guests.length)} onPress={(p) => router.push(`/member/${p.id}`)} />
              ) : null}
            </NightBand>
          </View>

          <View style={wide ? styles.side : null}>
            <NightPanel
              sections={[
                event.location
                  ? {
                      key: 'there',
                      title: 'Getting there',
                      text: `${event.location}.`,
                      link: { label: 'Directions', onPress: () => openDirections(event.location) }
                    }
                  : null,
                event.signupDeadline && !closed
                  ? {
                      key: 'booking',
                      title: 'Booking',
                      text: `Booking closes ${nightDateLabel({ startTime: event.signupDeadline }, { time: false })} at ${clockTime(event.signupDeadline)}.`
                    }
                  : null,
                previous
                  ? {
                      key: 'last',
                      title: 'Last time here',
                      text: `${previous.title}, ${nightDateLabel(previous, { time: false, year: londonParts(previous.startTime)?.year !== thisYear })}.`,
                      link: { label: 'See the photos', onPress: () => router.push(`/gallery/${previous.id}`) }
                    }
                  : null
              ]}
            />
          </View>
        </Content>
      </ScrollView>
    </>
  );
}

// Your place on the night, in a panel: on the guest list, on the waiting
// list, booking closed or full.
function PlacePanel({ event, status, closed, full, busy, onChat, onGiveBack }) {
  let title;
  let text;
  let buttons = null;
  if (status === 'CONFIRMED') {
    title = 'You’re on the guest list';
    text = event.canChat ? 'You’re in the event chat with everyone else who’s going.' : 'We’ll see you there.';
    buttons = (
      <>
        {event.canChat ? <Button title="Open the event chat" onPress={onChat} style={styles.panelButton} /> : null}
        <Button title="Give your place back" variant="outline" onPress={onGiveBack} loading={busy} style={styles.panelButton} />
      </>
    );
  } else if (status === 'WAITLISTED') {
    title = 'You’re on the waiting list';
    text = 'If a place comes up, the team will move you onto the guest list and let you know.';
    buttons = <Button title="Leave the waiting list" variant="outline" onPress={onGiveBack} loading={busy} style={styles.panelButton} />;
  } else if (closed) {
    title = 'Booking has closed';
    text = 'Bookings for this night are closed. See you at the next one.';
  } else if (full) {
    title = 'This night is full';
    text = 'Every place is taken. Places sometimes come back when someone can’t make it, so check again nearer the night.';
  } else {
    return null;
  }
  return (
    <View style={styles.panel}>
      <Text style={styles.panelTitle} accessibilityRole="header">
        {title}
      </Text>
      <Text style={styles.panelText}>{text}</Text>
      {event.myRsvp?.specialRequests && status === 'CONFIRMED' ? (
        <Text style={styles.panelText}>Your note for the team: {event.myRsvp.specialRequests}</Text>
      ) : null}
      {buttons ? <View style={styles.panelButtons}>{buttons}</View> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.navy },
  body: { paddingHorizontal: 22, paddingTop: space.xl, paddingBottom: 120, gap: 36 },
  bodyWide: { flexDirection: 'row', alignItems: 'flex-start', paddingHorizontal: 40, gap: 44 },
  main: { gap: 36 },
  mainWide: { flex: 1 },
  side: { width: 300 },
  lede: { color: colors.text, fontSize: 19, lineHeight: 29 },
  panel: {
    backgroundColor: colors.navyDeep,
    borderRadius: 4,
    padding: 22,
    gap: space.sm,
    boxShadow: 'inset 0 0 0 1px rgba(255, 212, 96, 0.35)'
  },
  panelTitle: { fontFamily: fonts.heading, color: colors.gold, fontSize: 30, lineHeight: 32 },
  panelText: { color: colors.textMuted, fontSize: 15, lineHeight: 23 },
  panelButtons: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, marginTop: space.sm },
  panelButton: { paddingHorizontal: 22 }
});
