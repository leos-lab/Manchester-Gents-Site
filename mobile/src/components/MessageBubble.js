import { memo } from 'react';
import { Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';
import { privateImage } from '../lib/api';
import { colors, radius, space, type } from '../theme';
import { clockTime } from '../lib/format';
import { Avatar } from './Avatar';
import { Icon } from './Icon';
import { MessageMenu, NATIVE_MESSAGE_MENU } from './MessageMenu';

// One message. Inside a chat the day dividers say the day, so a message
// shows its time ("8.52pm"), and only once under the last of a run from one
// member (`showTime`). The text isn't selectable: a long press opens the
// message's actions (Copy among them), which selection would swallow.
//   actions     [{ key, label, icon, destructive, onPress }]: on iOS a native
//               context menu on the bubble (MessageMenu.ios.js); elsewhere
//               `onLongPress` shows them
//   bubbleMax   the bubble's widest, in points (the menu sizes to it)
//   showName    the sender's name and face beside a run (not in a
//               one-to-one chat, where it's always the same person)
function MessageBubbleBase({ message, mine, showSender, showName = true, showTime = true, actions, bubbleMax, onLongPress, onPressSender, onRetry }) {
  // Group events: "Leo created the group", "Leo added Sam", "Sam left".
  if (message.kind === 'SYSTEM') {
    return (
      <Text style={styles.system} accessibilityRole="text">
        {message.body}
      </Text>
    );
  }

  if (message.kind === 'ANNOUNCEMENT') {
    return (
      <Pressable onLongPress={onLongPress} style={styles.announcement} accessibilityRole="text">
        <View style={styles.announcementHeader}>
          <Icon name="megaphone.fill" size={14} color={colors.navy} />
          <Text style={styles.announcementLabel}>Announcement from {message.sender?.name || 'Manchester Gents'}</Text>
        </View>
        <Text style={styles.announcementBody}>{message.body}</Text>
        <Text style={styles.announcementTime}>{clockTime(message.createdAt)}</Text>
      </Pressable>
    );
  }

  const failed = message.status === 'failed';
  const pending = message.status === 'pending';
  const nativeMenu = NATIVE_MESSAGE_MENU && Boolean(actions?.length) && !failed && !pending;
  const bubble = (
    <Pressable
      onLongPress={nativeMenu ? undefined : onLongPress}
      onPress={failed ? onRetry : undefined}
      delayLongPress={300}
      style={[styles.bubble, mine ? styles.bubbleMine : styles.bubbleTheirs, pending && styles.pending, nativeMenu && bubbleMax ? { maxWidth: bubbleMax } : null]}
      accessibilityHint={failed ? 'Not sent. Tap to retry.' : 'Long press for options'}
    >
      {!message.deleted && message.kind === 'LOCATION' && message.location ? <LocationBody location={message.location} mine={mine} /> : null}
      {!message.deleted && (message.imageUrl || message.localUri) ? <ChatImage message={message} /> : null}
      {message.deleted || message.body ? (
        <Text style={[styles.body, mine && styles.bodyMine, message.deleted && styles.deleted]}>{message.deleted ? 'Message deleted' : message.body}</Text>
      ) : null}
    </Pressable>
  );
  return (
    <View style={[styles.row, mine ? styles.rowMine : styles.rowTheirs]}>
      {!mine && showName ? (
        <Pressable onPress={onPressSender} style={[styles.avatarSlot, !showTime && styles.avatarSlotTight]} accessibilityLabel={`View ${message.sender?.name || 'member'}'s profile`}>
          {showSender ? <Avatar name={message.sender?.name} uri={message.sender?.photoUrl} size={30} /> : null}
        </Pressable>
      ) : null}
      <View style={[styles.column, mine && styles.columnMine]}>
        {showSender && showName && !mine ? (
          <Text style={styles.sender}>
            {message.sender?.name || 'Former member'}
            {message.sender?.isAdmin ? <Text style={styles.adminTag}>  Organiser</Text> : null}
          </Text>
        ) : null}
        {nativeMenu ? (
          <MessageMenu items={actions} preview={{ text: previewText(message), mine }} align={mine ? 'flex-end' : 'flex-start'}>
            {bubble}
          </MessageMenu>
        ) : (
          bubble
        )}
        {failed || pending || showTime ? (
          <Text style={[styles.time, mine && styles.timeMine, failed && styles.failed]}>
            {failed ? 'Not sent. Tap to try again' : pending ? 'Sending…' : clockTime(message.createdAt)}
          </Text>
        ) : (
          <View style={styles.tight} />
        )}
      </View>
    </View>
  );
}

// What the lifted bubble says in the context menu.
function previewText(message) {
  if (message.kind === 'LOCATION' && message.location) return message.location.name || 'Shared location';
  if (message.imageUrl || message.localUri) return message.body ? `Photo: ${message.body}` : 'Photo';
  return message.body || '';
}

// Chat photos are private: loaded through the website, which checks the viewer
// is in the chat. While sending, the local copy is shown.
function ChatImage({ message }) {
  const source = message.localUri
    ? { uri: message.localUri }
    : message.imageUrl?.startsWith('pinstripe:')
      ? privateImage(`/api/v1/chat/messages/${encodeURIComponent(message.id)}/image?v=medium`)
      : { uri: message.imageUrl };
  return <Image source={source} style={styles.image} contentFit="cover" transition={150} accessibilityLabel="Photo" />;
}

function openInMaps({ latitude, longitude, name }) {
  const label = encodeURIComponent(name || 'Shared location');
  const url =
    process.env.EXPO_OS === 'ios'
      ? `https://maps.apple.com/?ll=${latitude},${longitude}&q=${label}`
      : `geo:${latitude},${longitude}?q=${latitude},${longitude}(${label})`;
  Linking.openURL(url).catch(() => {});
}

function LocationBody({ location, mine }) {
  return (
    <Pressable onPress={() => openInMaps(location)} style={styles.location} accessibilityRole="link" accessibilityLabel={`Location: ${location.name || 'shared location'}. Open in Maps`}>
      <Icon name="mappin.circle.fill" size={28} color={mine ? colors.navy : colors.gold} />
      <View style={styles.locationText}>
        <Text style={[styles.body, mine && styles.bodyMine]} numberOfLines={2}>{location.name || 'Shared location'}</Text>
        <Text style={[styles.locationHint, mine && styles.bodyMine]}>Open in Maps</Text>
      </View>
    </Pressable>
  );
}

export const MessageBubble = memo(MessageBubbleBase);

const styles = StyleSheet.create({
  system: { ...type.caption, color: colors.textFaint, alignSelf: 'center', marginVertical: space.sm, paddingHorizontal: space.lg, textAlign: 'center' },
  image: { width: 220, height: 220, borderRadius: radius.md, borderCurve: 'continuous', marginBottom: space.xs },
  location: { flexDirection: 'row', alignItems: 'center', gap: space.sm, minWidth: 180, paddingVertical: space.xxs },
  locationText: { flexShrink: 1 },
  locationHint: { ...type.footnote, opacity: 0.75 },
  row: { flexDirection: 'row', paddingHorizontal: space.md, marginVertical: space.xxs, alignItems: 'flex-end' },
  rowMine: { justifyContent: 'flex-end' },
  rowTheirs: { justifyContent: 'flex-start' },
  avatarSlot: { width: 30, marginRight: space.sm, marginBottom: 18 },
  avatarSlotTight: { marginBottom: space.xxs },
  column: { maxWidth: '78%' },
  columnMine: { alignItems: 'flex-end' },
  sender: { ...type.footnote, color: colors.gold, fontWeight: '600', marginBottom: 3, marginLeft: space.xs },
  adminTag: { ...type.caption, color: colors.textFaint, fontWeight: '400' },
  bubble: { paddingHorizontal: 14, paddingVertical: 9, borderRadius: radius.bubble, borderCurve: 'continuous' },
  bubbleMine: { backgroundColor: colors.bubbleMine, borderBottomRightRadius: radius.xs + 2 },
  bubbleTheirs: { backgroundColor: colors.bubbleTheirs, borderBottomLeftRadius: radius.xs + 2 },
  pending: { opacity: 0.6 },
  body: { ...type.callout, lineHeight: 21, color: colors.text },
  bodyMine: { color: colors.bubbleMineText },
  deleted: { fontStyle: 'italic', opacity: 0.6 },
  time: { ...type.caption, color: colors.textFaint, marginTop: 3, marginHorizontal: space.xs, fontVariant: ['tabular-nums'] },
  timeMine: { textAlign: 'right' },
  tight: { height: space.xxs },
  failed: { color: colors.danger },
  announcement: {
    marginHorizontal: space.lg,
    marginVertical: space.sm,
    padding: space.lg,
    borderRadius: radius.md,
    borderCurve: 'continuous',
    backgroundColor: colors.gold
  },
  announcementHeader: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 6 },
  announcementLabel: { ...type.footnote, color: colors.navy, fontWeight: '700' },
  announcementBody: { ...type.callout, lineHeight: 22, color: colors.navy, fontWeight: '500' },
  announcementTime: { ...type.caption, color: colors.bubbleMineMeta, marginTop: 6 }
});
