import { useEffect, useRef, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { Alert } from '../lib/alert';
import { Stack, useRouter } from 'expo-router';
import { useHeaderHeight } from 'expo-router/react-navigation';
import { Image } from 'expo-image';
import { api, privateImage } from '../lib/api';
import { useLoader } from '../lib/useLoader';
import { useSelection } from '../lib/duo';
import { firstName } from '../lib/format';
import { clockTime } from '../lib/tonight';
import { doorCount, doorCountLabel, doorGuests, isDoorOpen, isDoorTime } from '../lib/door';
import { Avatar } from '../components/Avatar';
import { Button } from '../components/Button';
import { Content } from '../components/Content';
import { EmptyState } from '../components/EmptyState';
import { ListGroup, ListRow } from '../components/ListGroup';
import { CoverImage } from '../components/night/CoverImage';
import { useCoverResolver } from '../lib/useCovers';
import { NightSentence } from '../components/night/NightCover';
import { coverNote, lines, nightHeaderLine, placeWords } from '../components/admin/overview';
import { adminColors } from '../components/admin/tokens';
import { colors, radius, space, type } from '../theme';

// One night's admin page, as the website's (components/admin/NightAdminPage.js):
// the cover with the night's name and where it stands, one gold action (Add
// a gent, or the door list on the night), then everything else in one list
// (Details, The cover, Sharing, Photos, and On the door in the weeks around it), the guest list with
// private reference photos, and Unpublish beside Delete this night at the foot.
// Pushed as app/(tabs)/admin/event/[id].js, or `embedded` beside the Nights
// list when there's room (iPhone Duo unfolded). `focus="guests"` opens it
// scrolled to the guest list ("Open the guest list" on the overview).
// `onChanged` tells the Nights list beside it that something it shows
// changed (published, unpublished, the guest list).
export function AdminNight({ id, embedded = false, focus = null, onRemoved, onChanged }) {
  const router = useRouter();
  const { width } = useWindowDimensions();
  const headerHeight = useHeaderHeight();
  const [gone, setGone] = useState(false); // deleted (here or by another admin)
  const { data, error, refreshing, refresh, reload } = useLoader(() =>
    api.admin.event(id).catch((e) => {
      if (e.status === 404) setGone(true);
      throw e;
    })
  );
  // The night open beside the Nights list (iPhone Duo): once it's deleted
  // from a pushed page, unfolding mustn't open it there again.
  const [selectedNight, selectNight] = useSelection('nights');
  const leave = () => {
    if (selectedNight?.id === id) selectNight(null);
    if (embedded) onRemoved?.();
    else if (router.canGoBack()) router.back();
    else router.replace('/home/admin/events');
  };
  useEffect(() => {
    if (gone) leave();
    // leave() reads the latest props; run it once, when the night has gone.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gone]);
  const coverOf = useCoverResolver();
  const [busy, setBusy] = useState(false);
  const [titleBottom, setTitleBottom] = useState(null);
  const [scrolled, setScrolled] = useState(false);
  const scroller = useRef(null);
  const [guestsY, setGuestsY] = useState(null);
  const focused = useRef(false);
  useEffect(() => {
    if (focus !== 'guests' || focused.current || guestsY == null || !data) return;
    focused.current = true;
    // Below the header: the guest list's heading just under the bar.
    const top = process.env.EXPO_OS === 'ios' && !embedded ? headerHeight : 0;
    setTimeout(() => scroller.current?.scrollTo({ y: Math.max(0, guestsY - top - space.md), animated: true }), 250);
  }, [focus, guestsY, data, embedded, headerHeight]);

  const run = async (fn, failure) => {
    setBusy(true);
    try {
      await fn();
      await reload();
      onChanged?.();
    } catch (e) {
      Alert.alert(failure, e.message);
    } finally {
      setBusy(false);
    }
  };

  if (!data) {
    return (
      <View style={[styles.screen, styles.center]}>
        {error ? (
          gone ? (
            <EmptyState symbol="calendar" title="This night has been deleted" />
          ) : (
            <EmptyState symbol="exclamationmark.triangle" title="Can’t load this night" message={error}>
              <Button title="Try again" variant="secondary" onPress={refresh} loading={refreshing} />
            </EmptyState>
          )
        ) : null}
      </View>
    );
  }
  const { event, attendees } = data;
  const going = attendees.filter((a) => a.status === 'CONFIRMED');
  // Places held while we check someone's age: still taken, but not on the door.
  const held = attendees.filter((a) => a.status === 'HELD');
  const waitlist = attendees.filter((a) => a.status === 'WAITLISTED');
  const door = doorCount(doorGuests(attendees));
  const counts = { going: going.length + held.length, waiting: waitlist.length, arrived: going.filter((a) => a.checkedInAt).length };
  const onTheNight = isDoorTime(event.startTime);
  const past = !onTheNight && new Date(event.startTime) < new Date();
  const openDoor = () => router.push(`/home/admin/door?eventId=${event.id}`);
  const addGent = () => router.push(`/home/admin/add-guests?eventId=${event.id}`);
  const openPhotos = () => router.push(`/home/admin/photos?eventId=${event.id}`);

  const publish = () =>
    Alert.alert(`Publish ${event.title}?`, 'Members will see it on the site and in the app, and can sign up straight away.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Publish', onPress: () => run(() => api.admin.updateEvent(event.id, { published: true }), 'Couldn’t publish the night') }
    ]);

  const unpublish = () =>
    Alert.alert(`Unpublish ${event.title}?`, 'It goes back to being a draft: members can’t see it or sign up until you publish it again.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Unpublish',
        style: 'destructive',
        onPress: () => run(() => api.admin.updateEvent(event.id, { published: false }), 'Couldn’t unpublish the night')
      }
    ]);

  const removeGuest = (a) =>
    Alert.alert(`Take ${firstName(a.member.name)} off the guest list?`, 'He’ll also leave the night’s chat.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Take off the list',
        style: 'destructive',
        onPress: () => run(() => api.admin.removeGuest(event.id, a.member.id), 'Couldn’t take him off the list')
      }
    ]);

  // Off the waiting list: he's told straight away and the night's chat opens to him.
  const moveToGoing = (a) =>
    Alert.alert(`Move ${firstName(a.member.name)} to going?`, 'He gets a notification and joins the night’s chat.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Move to going',
        onPress: () => run(() => api.admin.setGuestStatus(event.id, a.member.id, 'CONFIRMED'), `Couldn’t move ${firstName(a.member.name)}`)
      }
    ]);

  const deleteNight = () =>
    Alert.alert(`Delete ${event.title}?`, 'Removes the night, its guest list and its chat for everyone. This can’t be undone.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete this night',
        style: 'destructive',
        onPress: async () => {
          try {
            await api.admin.deleteEvent(event.id);
            leave();
          } catch (e) {
            Alert.alert('Couldn’t delete the night', e.message);
          }
        }
      }
    ]);

  const guest = (a) => (
    <ListRow
      key={a.member.id}
      left={
        a.member.referencePhotoUrl ? (
          <Image
            source={privateImage(a.member.referencePhotoUrl)}
            style={styles.reference}
            contentFit="cover"
            accessibilityLabel={`${a.member.name}'s reference photo`}
          />
        ) : (
          <Avatar name={a.member.name} uri={a.member.avatarUrl} size={48} />
        )
      }
      title={a.member.name}
      subtitle={lines(
        a.member.instagramHandle ? `@${a.member.instagramHandle}` : null,
        a.member.isPlaceholder ? 'Not signed up yet' : a.member.eventsAttended <= 1 ? 'First night' : `${a.member.eventsAttended} nights with us`,
        a.specialRequests ? `Note: ${a.specialRequests}` : null,
        a.checkedInAt ? `Here since ${clockTime(a.checkedInAt)}` : null
      )}
      right={
        a.status === 'WAITLISTED' ? (
          <Pressable
            onPress={() => moveToGoing(a)}
            hitSlop={8}
            style={({ pressed }) => [styles.move, pressed && styles.movePressed]}
            accessibilityRole="button"
            accessibilityLabel={`Move ${a.member.name} to going`}
          >
            <Text style={styles.moveText}>Move to going</Text>
          </Pressable>
        ) : undefined
      }
      onPress={() =>
        Alert.alert(a.member.name, placeWords(a), [
          { text: 'See his details', onPress: () => router.push(`/home/admin/member/${a.member.id}`) },
          { text: 'Take off the guest list', style: 'destructive', onPress: () => removeGuest(a) },
          { text: 'Close', style: 'cancel' }
        ])
      }
    />
  );

  // The navigation bar shows the night's name only once the big one has scrolled away.
  const restingOffset = process.env.EXPO_OS === 'ios' ? -headerHeight : 0;
  const onScroll = (e) => {
    if (titleBottom == null) return;
    const past = e.nativeEvent.contentOffset.y - restingOffset > titleBottom;
    if (past !== scrolled) setScrolled(past);
  };

  return (
    <>
      {embedded ? null : <Stack.Screen options={{ title: scrolled ? event.title : '' }} />}
      <ScrollView
        ref={scroller}
        style={styles.screen}
        contentInsetAdjustmentBehavior="automatic"
        onScroll={embedded ? undefined : onScroll}
        scrollEventThrottle={32}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={colors.gold} />}
      >
        <Content style={styles.content}>
          <View style={styles.card} onLayout={(e) => setTitleBottom(e.nativeEvent.layout.y + e.nativeEvent.layout.height - 40)}>
            <CoverImage cover={coverOf(event)} seed={event.id} tone="cover" />
            <View style={styles.cardBody}>
              <NightSentence size={width >= 600 ? 44 : 36} maxFontSizeMultiplier={1.4}>
                {event.title}
              </NightSentence>
              <Text style={styles.sub}>{nightHeaderLine(event, counts)}</Text>
            </View>
          </View>

          {/* One gold action: the door list on the night, the photos once
              it's over, otherwise adding gents. */}
          {onTheNight ? (
            <Button title={door.total ? `Open the door list: ${doorCountLabel(door)}` : 'Open the door list'} onPress={openDoor} />
          ) : past ? (
            <Button title="Choose the photos" onPress={openPhotos} />
          ) : (
            <Button title="Add a gent" onPress={addGent} />
          )}

          <ListGroup>
            {onTheNight || past ? (
              <ListRow
                symbol="person.badge.plus"
                title="Add a gent"
                subtitle={past ? 'Someone who came but wasn’t on the list.' : undefined}
                onPress={addGent}
              />
            ) : null}
            <ListRow
              symbol="person.2"
              title="Add several from a list"
              subtitle="Paste names and Instagram handles."
              onPress={() => router.push(`/home/admin/add-guests?eventId=${event.id}&several=1`)}
            />
            <ListRow
              symbol="pencil"
              title="Details"
              subtitle="Name, date, venue, places and who can see it."
              onPress={() => router.push(`/home/admin/event-form?id=${event.id}`)}
            />
            <ListRow
              symbol="photo.on.rectangle"
              title="The cover"
              subtitle={event.coverImageUrl ? 'Chosen. Change the photo or where it’s cropped.' : coverNote(event, coverOf(event))}
              onPress={() => router.push({ pathname: '/home/admin/cover', params: { eventId: event.id } })}
            />
            <ListRow
              symbol="square.and.arrow.up"
              title="Sharing"
              subtitle="The link preview and promo photos."
              onPress={() => router.push(`/home/admin/share-card?eventId=${event.id}`)}
            />
            {past ? null : (
              <ListRow symbol="photo.on.rectangle.angled" title="Photos" subtitle="Feature photos, choose the cover, hide photos." onPress={openPhotos} />
            )}
            {onTheNight || !isDoorOpen(event) ? null : <ListRow symbol="checkmark.circle" title="On the door" subtitle={doorCountLabel(door)} onPress={openDoor} />}
            {/* Inside the Admin tab, so its bar (the Duo's side rail) stays (M13). */}
            <ListRow symbol="info.circle" title="Open the night’s page" subtitle="As members see it." onPress={() => router.push(`/home/event/${event.id}`)} />
            {event.published ? null : <ListRow symbol="megaphone" title="Publish" subtitle="Members can then see it and sign up." onPress={publish} />}
          </ListGroup>

          <View onLayout={(e) => setGuestsY(e.nativeEvent.layout.y)}>
            <ListGroup
              title={
                going.length
                  ? past
                    ? `${going.length} ${going.length === 1 ? 'was' : 'were'} going`
                    : `${going.length} going`
                  : past
                    ? 'No one was on the list'
                    : 'No one’s going yet'
              }
              footer={going.length ? 'Tap a gent to see his details or take him off the list.' : undefined}
            >
              {going.length ? going.map(guest) : <ListRow symbol="person.badge.plus" title="Add a gent to start the guest list" onPress={addGent} />}
            </ListGroup>
          </View>
          {held.length ? <ListGroup title={placeWords(held[0])}>{held.map(guest)}</ListGroup> : null}
          {waitlist.length ? <ListGroup title={`${waitlist.length} waiting`}>{waitlist.map(guest)}</ListGroup> : null}

          <ListGroup
            footer={
              event.published
                ? 'Unpublishing hides the night from members again. Deleting removes it, its guest list and its chat for everyone.'
                : 'Deleting removes the night, its guest list and its chat for everyone.'
            }
          >
            {event.published ? <ListRow title="Unpublish" destructive chevron={false} onPress={busy ? undefined : unpublish} /> : null}
            <ListRow title="Delete this night" destructive chevron={false} onPress={deleteNight} />
          </ListGroup>
        </Content>
      </ScrollView>
    </>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.navy },
  center: { justifyContent: 'center' },
  content: { padding: space.lg, gap: space.xl, paddingBottom: space.tabBarClearance },
  card: {
    minHeight: 240,
    borderRadius: radius.lg,
    borderCurve: 'continuous',
    overflow: 'hidden',
    backgroundColor: colors.navyDeep,
    justifyContent: 'flex-end'
  },
  cardBody: { padding: space.xl, paddingTop: 96, gap: space.sm },
  sub: { ...type.subhead, color: colors.textMuted },
  reference: { width: 48, height: 48, borderRadius: radius.sm, borderCurve: 'continuous' },
  move: { backgroundColor: adminColors.goldWash, borderRadius: radius.pill, paddingHorizontal: space.md, paddingVertical: 6 },
  movePressed: { opacity: 0.7 },
  moveText: { ...type.footnote, color: colors.gold, fontWeight: '600' }
});
