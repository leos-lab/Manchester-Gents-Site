import { useCallback, useRef, useState } from 'react';
import { FlatList, Pressable, RefreshControl, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { Stack, useFocusEffect, useRouter } from 'expo-router';
import { useLargeTitle } from '../../../src/components/LargeTitle';
import { Image } from 'expo-image';
import { useChat } from '../../../src/context/ChatContext';
import { Avatar } from '../../../src/components/Avatar';
import { EmptyState } from '../../../src/components/EmptyState';
import { ClubMark } from '../../../src/components/ClubMark';
import { Icon } from '../../../src/components/Icon';
import { messageTime } from '../../../src/lib/format';
import { roomTitle } from '../../../src/lib/chatNames';
import { lastSaidBy } from '../../../src/lib/chatList';
import { previewSize } from '../../../src/lib/chatPreview';
import { isWaiting, roomStates } from '../../../src/lib/mentions';
import { listHeaderOptions } from '../../../src/navigation';
import { colors, radius, ripple, space, type, MAX_CONTENT_WIDTH } from '../../../src/theme';
import { Gutter } from '../../../src/lib/layout';
import { NotificationToolbar } from '../../../src/components/NotificationBell';
import { PreviewLink } from '../../../src/components/PreviewLink';
import { SplitView } from '../../../src/components/SplitView';
import { ChatRoom } from '../../../src/screens/ChatRoom';
import { dropPlace } from '../../../src/lib/chatPlace';
import { chatPane } from '../../../src/lib/duoLayout';
import { useFoldToStack, useKeptScroll, useSelection, useSplit } from '../../../src/lib/duo';
import { useChatNights } from '../../../src/lib/chatNights';
import { CoverImage, coverOf } from '../../../src/components/night';
import { ReadReceiptsNote } from '../../../src/components/chat/ReadReceiptsNote';

// Folders: event chats move to Archived 48 hours after the event (they're
// read-only by then); Active is everything else; Unread is anything waiting
// (a muted chat only when someone in it has mentioned you).
const FOLDERS = [
  { key: 'active', label: 'Active', match: (r) => !r.closed },
  { key: 'unread', label: 'Unread', match: isWaiting },
  { key: 'archived', label: 'Archived', match: (r) => r.closed }
];

export default function Chats() {
  const router = useRouter();
  const { rooms, status, refreshRooms, configured, client, user } = useChat();
  const [refreshing, setRefreshing] = useState(false);
  const [folder, setFolder] = useState('active');
  const shown = rooms.filter(FOLDERS.find((f) => f.key === folder).match);
  const counts = Object.fromEntries(FOLDERS.map((f) => [f.key, rooms.filter(f.match).length]));
  const nights = useChatNights(rooms);

  useFocusEffect(
    useCallback(() => {
      refreshRooms();
    }, [refreshRooms])
  );

  // iPhone Duo unfolded (or any window with room): the open chat sits beside
  // the list instead of being pushed. Folding pushes it, unfolding brings it
  // back (src/lib/duo.js).
  const split = useSplit();
  const peek = previewSize(useWindowDimensions());
  const [selected, select] = useSelection('chats');
  // One opened from New message has the member's id instead ({ roomId: 'new', userId }).
  const chatHref = (s) => ({ pathname: '/chats/chat/[roomId]', params: { ...s, pane: 'chats' } });
  const isSelected = (r) => Boolean(selected) && (selected.userId ? r.other?.id === selected.userId : r.id === selected.roomId);
  // `folded`: the chat it pushes takes up the pane's place (chatPlace.js).
  useFoldToStack({ split, selected, href: (s) => chatHref({ ...s, folded: '1' }) });
  // The pane's chat goes because the iPhone was folded: its place goes with it
  // to the pushed one (src/lib/chatPlace.js). Opened from the list, it starts
  // at its newest message.
  const folded = useRef(false);
  folded.current = !split;
  const openRoom = (roomId) => {
    dropPlace(roomId);
    select({ roomId });
    if (!split) router.push(chatHref({ roomId }));
  };
  const kept = useKeptScroll('chats', split, { solid: true });
  const large = useLargeTitle('Chats', !split, LARGE_TITLE_INSET);
  // Two panes: never a chat the member didn't choose, as one that's open
  // counts as read (events, which don't, open the next night).
  const pane = chatPane({ selected, rooms, status, configured });

  const setMuted = (room, muted) => client?.mute(room.id, muted).catch(() => {});

  const list = (
    <Gutter>
      {(gutter) => (
        <FlatList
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
          data={shown}
          keyExtractor={(r) => r.id}
          // With a chat's keyboard up in the pane beside it, a tap here acts
          // straight away instead of only closing the keyboard (L21).
          keyboardShouldPersistTaps="handled"
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={async () => {
                setRefreshing(true);
                await refreshRooms({ now: true });
                setRefreshing(false);
              }}
              tintColor={colors.gold}
            />
          }
          ListHeaderComponent={
            <>
              {large.header}
              {configured && status !== 'ready' && status !== 'idle' ? (
                <Text style={styles.status}>{status === 'connecting' ? 'Connecting…' : 'Offline. Reconnecting…'}</Text>
              ) : null}
              {/* A labelled button rather than a pen in the header: the
                  header's corner keeps the same bell as every other tab. */}
              <Pressable
                onPress={() => router.push('/new-message')}
                style={({ pressed }) => [styles.newMessage, pressed && styles.pressed]}
                accessibilityRole="button"
              >
                <Icon name="square.and.pencil" size={18} color={colors.gold} />
                <Text style={styles.newMessageText}>New message</Text>
              </Pressable>
              <View style={styles.folders} accessibilityRole="tablist">
                {FOLDERS.map((f) => (
                  <Pressable
                    key={f.key}
                    onPress={() => setFolder(f.key)}
                    style={[styles.folder, folder === f.key && styles.folderActive]}
                    accessibilityRole="tab"
                    accessibilityState={{ selected: folder === f.key }}
                  >
                    <Text style={[styles.folderText, folder === f.key && styles.folderTextActive]}>
                      {f.label}
                      {f.key !== 'active' && counts[f.key] ? ` ${counts[f.key]}` : ''}
                    </Text>
                  </Pressable>
                ))}
              </View>
            </>
          }
          ListFooterComponent={
            // Not under Archived itself, and only once there's something there (L20).
            rooms.length && folder !== 'archived' ? (
              <Text style={styles.footer}>
                {counts.archived
                  ? 'Looking for the chat from a past night? A night’s chat is archived 48 hours after the night. You’ll find it under Archived.'
                  : 'A night’s chat is archived 48 hours after the night, and you’ll find it under Archived.'}
              </Text>
            ) : folder === 'archived' && rooms.length ? (
              <Text style={styles.footer}>A night’s chat moves here 48 hours after the night, so you can still read it.</Text>
            ) : null
          }
          ItemSeparatorComponent={() => <View style={styles.separator} />}
          extraData={split && (selected?.userId || selected?.roomId)}
          renderItem={({ item }) =>
            split ? (
              <RoomRow
                room={item}
                myId={user?.id}
                night={item.eventId ? nights[item.eventId] : null}
                selected={isSelected(item)}
                onPress={() => openRoom(item.id)}
              />
            ) : (
              // One pane: a link; press and hold for a preview and Mute.
              <PreviewLink
                href={chatHref({ roomId: item.id })}
                size={peek}
                menu={[
                  item.muted
                    ? { title: 'Turn notifications on', icon: 'bell', onPress: () => setMuted(item, false) }
                    : { title: 'Mute notifications', icon: 'bell.slash', onPress: () => setMuted(item, true) }
                ]}
              >
                <RoomRow room={item} myId={user?.id} night={item.eventId ? nights[item.eventId] : null} />
              </PreviewLink>
            )
          }
          ListEmptyComponent={
            rooms.length ? (
              <Text style={styles.emptyFolder}>
                {folder === 'unread' ? 'You’re all caught up.' : folder === 'archived' ? 'No archived chats yet.' : 'No active chats.'}
              </Text>
            ) : !configured ? (
              <EmptyState
                symbol="bubble.left.and.bubble.right"
                title="Chat isn’t set up"
                message="The chat server address is missing from the app’s settings."
              />
            ) : status === 'ready' ? (
              <EmptyState
                symbol="bubble.left.and.bubble.right"
                title="No chats yet"
                message="Say you’re coming to a night to join its chat, or message any member with New message above."
              />
            ) : null
          }
        />
      )}
    </Gutter>
  );

  return (
    <>
      <Stack.Screen options={{ ...listHeaderOptions(split, kept.largeTitle), ...large.options }} />
      <NotificationToolbar />
      {/* Once per member: the note about read receipts, with the switch. */}
      <ReadReceiptsNote />
      <SplitView
        split={split}
        list={list}
        detail={
          pane === 'chat' ? (
            <ChatRoom key={selected.userId || selected.roomId} params={selected} embedded moving={folded} onClose={() => select(null)} onOpenRoom={openRoom} />
          ) : (
            <View style={styles.noChat}>
              {pane === 'choose' ? (
                <EmptyState symbol="bubble.left.and.bubble.right" title="Choose a chat" message="It opens here, beside your chats." />
              ) : pane === 'none' ? (
                <EmptyState
                  symbol="bubble.left.and.bubble.right"
                  title="No chats yet"
                  message="Say you’re coming to a night to join its chat, or message any member."
                />
              ) : null}
            </View>
          )
        }
      />
    </>
  );
}

function RoomRow({ room, myId, night, selected, ...press }) {
  const unread = isWaiting(room);
  // A line break in it isn't one here.
  const said = room.lastBody?.replace(/\s+/g, ' ').trim();
  const preview =
    room.lastKind === 'ANNOUNCEMENT'
      ? `📣 ${said || ''}`
      : room.lastKind === 'LOCATION'
        ? '📍 Location'
        : room.lastKind === 'IMAGE' && !said
          ? '📷 Photo'
          : said ||
            (room.kind === 'COMMUNITY'
              ? 'Everyone at Manchester Gents'
              : room.kind === 'EVENT'
                ? 'Event chat'
                : room.kind === 'GROUP'
                  ? room.regarding
                    ? `About ${room.regarding.title}`
                    : 'Group chat'
                  : 'Say hello');
  return (
    <Pressable
      {...press}
      android_ripple={ripple}
      // Android shows the ripple instead.
      style={({ pressed }) => [styles.row, selected && styles.selected, pressed && process.env.EXPO_OS !== 'android' && styles.pressed]}
      accessibilityRole="button"
      accessibilityState={{ selected: Boolean(selected) }}
      accessibilityLabel={[roomTitle(room), ...roomStates(room)].join(', ')}
    >
      {(room.kind === 'COMMUNITY' || room.kind === 'GROUP') && room.photoUrl ? (
        <Image source={{ uri: room.photoUrl }} style={[styles.thumb, styles.roundThumb]} contentFit="cover" />
      ) : room.kind === 'COMMUNITY' || room.kind === 'GROUP' ? (
        <View style={[styles.thumb, styles.thumbFallback]}>
          {room.kind === 'GROUP' ? <Icon name="person.2.fill" size={22} color={colors.gold} /> : <ClubMark size={30} />}
        </View>
      ) : room.kind === 'EVENT' ? (
        room.photoUrl ? (
          <Image source={{ uri: room.photoUrl }} style={styles.thumb} contentFit="cover" />
        ) : (
          <View style={[styles.thumb, styles.cover]}>
            <CoverImage cover={coverOf({ coverImageUrl: room.coverImageUrl }, night?.cover)} seed={room.eventId} tone="none" scale={0.2} />
          </View>
        )
      ) : (
        <Avatar name={room.other?.name} uri={room.other?.photoUrl} size={54} />
      )}
      <View style={styles.text}>
        <View style={styles.topLine}>
          <Text style={[styles.title, unread && styles.titleUnread]} numberOfLines={1}>
            {roomTitle(room)}
            {room.closed ? <Text style={styles.closedTag}> Closed</Text> : null}
          </Text>
          <View style={styles.when}>
            {room.muted ? <Icon name="bell.slash.fill" size={12} color={colors.textFaint} /> : null}
            {room.lastMessageAt ? <Text style={styles.time}>{messageTime(room.lastMessageAt)}</Text> : null}
          </View>
        </View>
        <View style={styles.topLine}>
          <Text style={[styles.preview, unread && styles.previewUnread]} numberOfLines={2}>
            {lastSaidBy(room, myId)}
            {preview}
          </Text>
          {/* "@": an unread message mentions you, gold even when muted. */}
          <View style={styles.badges}>
            {room.unreadMentions > 0 ? (
              <View style={styles.badge}>
                <Text style={styles.badgeText}>@</Text>
              </View>
            ) : null}
            {room.unread > 0 ? (
              <View style={[styles.badge, room.muted && styles.badgeMuted]}>
                <Text style={[styles.badgeText, room.muted && styles.badgeTextMuted]}>{room.unread > 99 ? '99+' : room.unread}</Text>
              </View>
            ) : null}
          </View>
        </View>
      </View>
    </Pressable>
  );
}

// Lined up with the folder chips below it.
const LARGE_TITLE_INSET = { marginHorizontal: space.lg, marginBottom: space.sm };

const styles = StyleSheet.create({
  roundThumb: { borderRadius: radius.pill },
  newMessage: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    alignSelf: 'flex-start',
    marginHorizontal: space.lg,
    marginTop: space.xs,
    paddingHorizontal: space.md,
    paddingVertical: space.sm,
    borderRadius: radius.pill
  },
  newMessageText: { ...type.subhead, color: colors.gold, fontWeight: '600' },
  folders: { flexDirection: 'row', gap: space.sm, paddingHorizontal: space.lg, paddingVertical: space.sm },
  folder: { paddingHorizontal: space.lg, paddingVertical: 7, borderRadius: radius.pill, backgroundColor: colors.card },
  folderActive: { backgroundColor: colors.gold },
  folderText: { ...type.subhead, color: colors.textMuted, fontWeight: '600', fontVariant: ['tabular-nums'] },
  folderTextActive: { color: colors.navy },
  footer: { ...type.footnote, color: colors.textFaint, textAlign: 'center', paddingHorizontal: space.xl, paddingVertical: space.xl },
  emptyFolder: { ...type.subhead, color: colors.textMuted, textAlign: 'center', padding: space.xl },
  closedTag: { ...type.footnote, color: colors.textFaint, fontWeight: '400' },
  list: { flex: 1, backgroundColor: colors.navy },
  container: { paddingVertical: space.sm, paddingBottom: 120, width: '100%', maxWidth: MAX_CONTENT_WIDTH, alignSelf: 'center' },
  status: { ...type.footnote, color: colors.gold, textAlign: 'center', paddingVertical: space.sm },
  separator: { height: StyleSheet.hairlineWidth, backgroundColor: colors.border, marginLeft: 86 },
  row: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: space.lg, paddingVertical: space.md, gap: space.lg },
  pressed: { backgroundColor: colors.cardPressed },
  // The chat open beside the list (mock-up: gold edge, tinted row).
  selected: { backgroundColor: colors.goldTint, borderLeftWidth: 3, borderLeftColor: colors.gold, paddingLeft: space.lg - 3 },
  noChat: { flex: 1, justifyContent: 'center', backgroundColor: colors.navy },
  thumb: { width: 54, height: 54, borderRadius: radius.xs, borderCurve: 'continuous' },
  cover: { overflow: 'hidden', backgroundColor: colors.navyDeep },
  thumbFallback: { backgroundColor: colors.steel, alignItems: 'center', justifyContent: 'center' },
  text: { flex: 1, gap: 3 },
  topLine: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.sm },
  title: { ...type.headline, color: colors.text, flexShrink: 1 },
  titleUnread: { color: colors.gold },
  when: { flexDirection: 'row', alignItems: 'center', gap: space.xs },
  time: { ...type.footnote, color: colors.textFaint, fontVariant: ['tabular-nums'] },
  preview: { ...type.subhead, color: colors.textMuted, flexShrink: 1 },
  previewUnread: { color: colors.text },
  badges: { flexDirection: 'row', gap: space.xs },
  badge: {
    minWidth: 22,
    height: 22,
    borderRadius: radius.pill,
    backgroundColor: colors.gold,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 6
  },
  badgeText: { ...type.caption, color: colors.navy, fontWeight: '700', fontVariant: ['tabular-nums'] },
  // A muted chat's count: grey.
  badgeMuted: { backgroundColor: colors.border },
  badgeTextMuted: { color: colors.textMuted }
});
