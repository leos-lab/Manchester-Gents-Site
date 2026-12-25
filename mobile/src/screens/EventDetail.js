import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import { RefreshControl, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { Stack, useFocusEffect, useRouter } from 'expo-router';
import { useHeaderHeight } from 'expo-router/react-navigation';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { api } from '../lib/api';
import { loadContent } from '../lib/content';
import { clubCoverFromHero, coverFor } from '../lib/cover';
import { Button } from '../components/Button';
import { Content } from '../components/Content';
import { EmptyState } from '../components/EmptyState';
import { GalleryStrip } from '../components/GalleryStrip';
import { firstPhotoCover } from '../lib/gallery';
import Animated from 'react-native-reanimated';
import { ScreenInsets, ScrollEdgeFade, useScrollEdge } from '../components/ScreenInsets';
import { usePane } from '../components/SplitView';
import { CoverAside, Faces, NightActions, NightBand, NightCover, NightPanel, NightSentence, NightSub, NightTagline, Timeline } from '../components/night';
import { clockTime, nightDateLabel, nightPhase, londonParts } from '../lib/tonight';
import { coverHeaderOptions } from '../navigation';
import { coverActions, coverAside, lastTimeHere, nightWhen, rsvpStatus } from '../lib/nights';
import { coverHeight } from '../lib/useNights';
import { confirmGiveBack, galleryHref, openDirections, useNightActions, useTab } from '../lib/useNightActions';
import { tabHref } from '../lib/tabRoutes';
import { hiddenPhotos, onHiddenPhotos } from '../lib/hiddenPhotos';
import { useNightsChanged } from '../lib/nightEvents';
import { DISPLAY_MAX_SCALE, colors, radius, shadows, space, type } from '../theme';

// The main column and the "Getting there" aside sit side by side only when
// the content's own width has room for both: a 360pt column, the 300pt
// aside, the gap and the padding (784pt). The folded iPhone Duo's outer
// display is 678pt wide but loses 84pt to its rail, and the open display in
// portrait is 669pt: both stack. Open in landscape (951pt) has room.
const MAIN_MIN = 360;
const ASIDE = 300;
const SIDE_BY_SIDE = MAIN_MIN + ASIDE + 44 + 2 * space.gutterWide;
const BODY_MAX = 1000;

// One night: app/event/[id].js (or the same inside a tab, e.g.
// app/(tabs)/events/event/[id].js), or `embedded` in the What's on tab's
// detail pane beside the list when the iPhone Duo is unfolded (no header of
// its own there, and sized to the pane rather than the window). Opens with
// its cover and name, then the evening, your place, who's coming and
// getting there.
export function EventDetail(props) {
  // A pushed night runs under its bars: measure them (ScreenInsets). In a
  // pane, SplitView already gives it the pane's insets.
  if (props.embedded) return <EventDetailScreen {...props} />;
  return (
    <ScreenInsets>
      <EventDetailScreen {...props} />
    </ScreenInsets>
  );
}

function EventDetailScreen({ id, embedded = false, tab: tabProp }) {
  const router = useRouter();
  const pane = usePane();
  const win = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const headerHeight = useHeaderHeight();
  // Scrolled, a navy fade behind the status bar and back button, as Home has (M13).
  const edge = useScrollEdge();
  const routeTab = useTab();
  const tab = tabProp || routeTab;
  const width = embedded && pane ? pane.width : win.width;
  const height = embedded && pane ? pane.height : win.height;
  const runAction = useNightActions(tab);
  const [event, setEvent] = useState(null);
  const [previous, setPrevious] = useState(null);
  const [cover, setCover] = useState(null);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  // The body's own width (D1): wide layouts come from the space the content
  // really has, not the window.
  const [bodyWidth, setBodyWidth] = useState(null);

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
  // From an email, `id` is the night's name in its web address.
  useNightsChanged((eventId) => (!eventId || eventId === id || eventId === event?.id ? load() : null));

  // "Last time here" (the last earlier night at the same venue) and the
  // night's cover, chosen as the website chooses it (src/lib/cover.js), and
  // again if its own changes or a photo is hidden.
  const loaded = Boolean(event);
  const gone = useSyncExternalStore(onHiddenPhotos, hiddenPhotos);
  useEffect(() => {
    if (!loaded) return undefined;
    let cancelled = false;
    Promise.all([api.events('past').catch(() => ({ events: [] })), api.events('upcoming').catch(() => ({ events: [] })), loadContent().catch(() => null)])
      .then(([past, upcoming, content]) => {
        if (cancelled) return;
        const candidates = [...(past.events || []), ...(upcoming.events || [])];
        if (event.location) setPrevious(lastTimeHere({ id: event.id, location: event.location, startTime: event.startTime }, past.events));
        const own = coverFor(event, { candidates, club: clubCoverFromHero(content?.hero) });
        setCover(own);
        // A past night with photos but no cover or featured photo: its first
        // photo, as on the shelf and the gallery (L17).
        if (!own && event.hasGallery && new Date(event.startTime) <= new Date()) {
          firstPhotoCover(event.id, api.gallery).then((first) => !cancelled && first && setCover(first));
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, loaded, event?.coverImageUrl, gone]);

  const status = rsvpStatus(event);
  const going = status === 'CONFIRMED';

  // Gives a place back, or leaves the waiting list (the same request).
  const giveBack = () => confirmGiveBack(event, { going, onBusy: setBusy, onDone: load });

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
  // Going to a night still to come: the panel below is the one "You're
  // going" block, with the one "Open the event chat" (finding 15), so the
  // cover doesn't say either again.
  const placeBelow = going && !started;
  const aside = placeBelow
    ? event.attendeeCount
      ? { title: `${event.attendeeCount} going` }
      : null
    : coverAside(event, { now, status, photos: event.photoCount ?? null });
  const actions = coverActions(event, { now, status, canChat: event.canChat }).filter((a) => !(placeBelow && a.key === 'chat'));
  const guests = event.attendees || [];
  const count = event.attendeeCount || 0;
  // Before the body has been measured, the width between the side insets.
  const usable = bodyWidth ?? width - insets.left - insets.right;
  const wide = usable >= SIDE_BY_SIDE;
  const titleSize = height < 560 ? 44 : usable >= 600 ? 64 : 48;
  const thisYear = londonParts(now)?.year;
  const timeline = event.endTime
    ? [
        { time: clockTime(event.startTime), text: 'Doors open' },
        { time: clockTime(event.endTime), text: 'The night wraps up' }
      ]
    : [];

  return (
    <>
      {embedded ? null : (
        <Stack.Screen
          options={{ title: '', ...coverHeaderOptions, scrollEdgeEffects: { top: 'hidden', bottom: 'automatic', left: 'automatic', right: 'automatic' } }}
        />
      )}
      <Animated.ScrollView
        onScroll={edge.onScroll}
        scrollEventThrottle={16}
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
          cover={cover}
          width={width}
          height={Math.round(coverHeight({ width, height }) * (embedded ? 0.8 : 0.88))}
          topInset={embedded ? 0 : headerHeight}
          // "Who's coming" below shows the faces, so the cover doesn't repeat them.
          aside={aside ? <CoverAside {...aside} align={wide ? 'right' : 'left'} /> : null}
        >
          <NightSentence gold={phase === 'tonight'} size={titleSize}>
            {event.title}
          </NightSentence>
          <NightTagline>{event.subtitle}</NightTagline>
          <NightSub>{`${nightWhen(event, now)}.`}</NightSub>
          <NightActions actions={actions} onAction={(action) => runAction(action, event)} />
        </NightCover>

        <Content style={[styles.body, wide && styles.bodyWide]} onWidth={setBodyWidth}>
          <View style={[styles.main, wide && styles.mainWide]}>
            {event.description ? (
              <Text style={styles.lede} selectable>
                {event.description}
              </Text>
            ) : null}

            {timeline.length ? (
              <NightBand title="The evening">
                <Timeline items={timeline} />
              </NightBand>
            ) : null}

            {/* Not coming yet: the cover's "Count me in" is the way in. */}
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

            {started && event.hasGallery ? <GalleryStrip eventId={event.id} onOpen={() => router.push(galleryHref(event.id, tab))} /> : null}

            <NightBand
              title={started ? 'Who came' : 'Who’s coming'}
              sub={
                guests.length
                  ? null
                  : count === 0
                    ? started
                      ? 'No one was on the guest list.'
                      : 'No one has said they’re coming yet.'
                    : `${count === 1 ? 'One gent' : `${count} gents`} ${started ? (count === 1 ? 'was' : 'were') : count === 1 ? 'is' : 'are'} on the guest list.${started || going ? '' : ' You’ll see who once you’re on it too.'}`
              }
            >
              {guests.length ? (
                <Faces
                  people={guests}
                  max={wide ? 12 : 8}
                  total={Math.max(count, guests.length)}
                  onPress={(p) => router.push(tabHref(`/member/${p.id}`, tab))}
                />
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
                      title: 'Saying you’re coming',
                      text: `Places close ${nightDateLabel({ startTime: event.signupDeadline }, { time: false })} at ${clockTime(event.signupDeadline)}.`
                    }
                  : null,
                previous
                  ? {
                      key: 'last',
                      title: 'Last time here',
                      text: `${previous.title}, ${nightDateLabel(previous, { time: false, year: londonParts(previous.startTime)?.year !== thisYear })}.`,
                      link: { label: 'See the photos', onPress: () => router.push(galleryHref(previous.id, tab)) }
                    }
                  : null
              ]}
            />
          </View>
        </Content>
      </Animated.ScrollView>
      {embedded ? null : <ScrollEdgeFade edge={edge} height={headerHeight + space.xl} />}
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
    title = 'You’re going';
    text = event.canChat ? 'You’re in the night’s chat with everyone else who’s going.' : 'We’ll see you there.';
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
    title = 'Places have closed';
    text = 'It’s too late to say you’re coming to this one. See you at the next.';
  } else if (full) {
    title = 'This night is full';
    text = 'Every place is taken. Places sometimes come back when someone can’t make it, so check again nearer the night.';
  } else {
    return null;
  }
  return (
    <View style={styles.panel}>
      <Text style={styles.panelTitle} accessibilityRole="header" maxFontSizeMultiplier={DISPLAY_MAX_SCALE}>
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
  body: { paddingHorizontal: space.gutter, paddingTop: space.xl, paddingBottom: 120, gap: 36, maxWidth: BODY_MAX },
  bodyWide: { flexDirection: 'row', alignItems: 'flex-start', paddingHorizontal: space.gutterWide, gap: 44 },
  main: { gap: 36 },
  mainWide: { flex: 1, minWidth: MAIN_MIN },
  side: { width: ASIDE },
  lede: { ...type.lede, color: colors.text },
  panel: {
    backgroundColor: colors.navyDeep,
    borderRadius: radius.xs,
    borderCurve: 'continuous',
    padding: space.gutter,
    gap: space.sm,
    boxShadow: shadows.goldEdge
  },
  panelTitle: { ...type.displayS, fontSize: 30, lineHeight: 32, color: colors.gold },
  panelText: { ...type.subhead, lineHeight: 23, color: colors.textMuted },
  panelButtons: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, marginTop: space.sm },
  panelButton: { paddingHorizontal: space.gutter }
});
