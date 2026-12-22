import { memo } from 'react';
import { Keyboard, Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';
import { privateImage } from '../lib/api';
import { colors, radius, space, type } from '../theme';
import { BIG_EMOJI_SIZE, bigEmojiIn } from '../lib/bigEmoji';
import { clockTime } from '../lib/format';
import { Avatar } from './Avatar';
import { Icon } from './Icon';
import { MessageMenu, NATIVE_MESSAGE_MENU } from './MessageMenu';
import { LinkPreviewCard } from './chat/LinkPreviewCard';
import { ReactionPill } from './chat/ReactionPill';
import { ReplyQuote } from './chat/ReplyQuote';
import { SwipeReply } from './chat/SwipeReply';
import { UploadProgress } from './chat/UploadProgress';
import { photoSends } from '../lib/photoSends';
import { canReplyTo, quoteLabel } from '../lib/replies';
import { cardLabel } from '../lib/linkRoutes';
import { mentionParts, mentionsMember } from '../lib/mentions';

const DELETED = 'This message was deleted';

// Nothing to open there: a tap puts the keyboard away, as one beside it does.
const closeKeyboard = () => Keyboard.dismiss();

// One message. Inside a chat the day dividers say the day, so a message
// shows its time ("8.52pm"), and only once under the last of a run from one
// member (`showTime`); that last bubble also gets the tail, as in Messages.
// The text isn't selectable: a long press opens the message's actions (Copy
// among them), which selection would swallow. Links in it open on a tap.
//   getActions  (message) => [{ key, label, icon, destructive, onPress }]: on
//               iOS a native context menu on the bubble (MessageMenu.ios.js);
//               elsewhere `onLongPress` shows them
//   bubbleMax   the bubble's widest, in points (the menu sizes to it)
//   showName    the sender's name and face beside a run (not in a
//               one-to-one chat, where it's always the same person)
//   canReact    the member can react in this chat (it's open to them);
//               even then, never on group events, deleted or unsent messages
//   onReact(message, emoji), onMoreReactions(message): the quick reactions
//               in the iOS menu and the full picker; onPressReactions(message)
//               opens who reacted (the pill under the bubble)
//   canReply    the member can post here, so replies are offered (a swipe
//               right, and a "Reply" accessibility action); never on group
//               events, deleted or unsent messages
//   onReply(message), onPressQuote(message): start a reply; open the
//               message a reply quotes
//   highlighted just jumped to from a quote (a gold wash that fades): a
//               number that goes up with each jump, 0 for none
//   footer      shown under the time (your latest message's read receipt)
//   onPressLink(message) opens the link a preview card shows (the card sits
//               under the text; never on deleted messages)
//   myId        the member's id: a mention of them is underlined too
//   onPressMention(userId) opens the profile of someone the message mentions
// A reply shows its quote at the top of the bubble; an edited message says
// "Edited" before its time.
// The handlers take the message back, so one set serves the whole list and
// the memoised bubbles don't re-render when the chat screen does.
function MessageBubbleBase({
  message,
  myId,
  mine,
  showSender,
  showName = true,
  showTime = true,
  getActions,
  bubbleMax,
  canReact = false,
  canReply = false,
  highlighted = 0,
  footer = null,
  onReply: replyTo,
  onPressQuote: pressQuote,
  onPressLink: pressLink,
  onPressMention: pressMention,
  onReact: react,
  onMoreReactions: moreReactions,
  onPressReactions: pressReactions,
  onLongPress: longPress,
  onPressSender: pressSender,
  onPressFailed: pressFailed,
  onPressImage: pressImage
}) {
  const actions = getActions?.(message);
  const onLongPress = longPress ? () => longPress(message) : undefined;
  const onPressSender = pressSender ? () => pressSender(message) : undefined;
  const onPressReactions = pressReactions ? () => pressReactions(message) : undefined;
  const onPressFailed = pressFailed ? () => pressFailed(message) : undefined;
  const replyable = canReplyTo(message, { canPost: canReply }) && Boolean(replyTo);
  const onReply = replyable ? () => replyTo(message) : undefined;
  const onPressQuote = pressQuote && message.replyTo ? () => pressQuote(message) : undefined;
  // VoiceOver and TalkBack users reply without swiping, and open a quote
  // (the bubble is one element to them, so the quote can't be tapped alone).
  const card = !message.deleted && message.preview?.title ? message.preview : null;
  const onPressLink = card && pressLink ? () => pressLink(message) : undefined;
  const quoteOpens = Boolean(onPressQuote) && !message.deleted && !message.replyTo?.blocked;
  const parts = message.deleted ? [] : mentionParts(message.body, message.mentions);
  // Not sent yet: a tap anywhere in it is for that (onPressFailed), or does nothing.
  const openMention = message.status ? undefined : pressMention;
  const others = openMention ? parts.filter((p, i) => p.userId && p.userId !== myId && parts.findIndex((q) => q.userId === p.userId) === i) : [];
  const forMe = mentionsMember(message, myId);
  const a11yActions = [
    replyable && { name: 'reply', label: 'Reply' },
    quoteOpens && { name: 'quote', label: 'Show the original message' },
    onPressLink && { name: 'link', label: cardLabel(card) },
    ...others.map((p) => ({ name: `mention:${p.userId}`, label: `View ${p.text.slice(1)}` }))
  ].filter(Boolean);
  const replyAction = a11yActions.length
    ? {
        accessibilityActions: a11yActions,
        onAccessibilityAction: (event) => {
          if (event.nativeEvent.actionName === 'reply') onReply?.();
          if (event.nativeEvent.actionName === 'quote') onPressQuote?.();
          if (event.nativeEvent.actionName === 'link') onPressLink?.();
          if (event.nativeEvent.actionName.startsWith('mention:')) openMention?.(event.nativeEvent.actionName.slice('mention:'.length));
        }
      }
    : null;
  const edited = Boolean(message.editedAt) && !message.deleted;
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
      <SwipeReply enabled={replyable} onReply={onReply} highlighted={highlighted}>
        <Pressable
          onPress={closeKeyboard}
          onLongPress={onLongPress}
          style={styles.announcement}
          accessibilityRole="text"
          accessibilityLabel={forMe ? `Announcement from ${accessibleText(message, false, true)}` : undefined}
          {...replyAction}
        >
          <View style={styles.announcementHeader}>
            <Icon name="megaphone.fill" size={14} color={colors.navy} />
            <Text style={styles.announcementLabel}>Announcement from {message.sender?.name || 'Manchester Gents'}</Text>
          </View>
          {message.replyTo && !message.deleted ? <ReplyQuote replyTo={message.replyTo} mine onPress={onPressQuote} onLongPress={onLongPress} /> : null}
          <Text style={styles.announcementBody}>
            <Words parts={parts} myId={myId} onGold onPressMention={openMention} links={false} />
          </Text>
          <Text style={styles.announcementTime}>{edited ? `Edited · ${clockTime(message.createdAt)}` : clockTime(message.createdAt)}</Text>
        </Pressable>
        {!message.deleted && !message.status ? (
          <View style={styles.announcementPill}>
            <ReactionPill reactions={message.reactions} onPress={onPressReactions} />
          </View>
        ) : null}
        {footer}
      </SwipeReply>
    );
  }

  const failed = message.status === 'failed';
  const pending = message.status === 'pending';
  const notSent = message.localUri ? 'Not sent. Tap to try again or delete' : 'Not sent. Tap to try again';
  const reactable = canReact && !message.deleted && !failed && !pending && Boolean(react);
  const reactions = reactable
    ? { mine: message.reactions?.mine ?? null, onPick: (emoji) => react(message, emoji), onMore: () => moreReactions?.(message) }
    : undefined;
  const big = BIG_EMOJI_SIZE[bigEmojiIn(message)];
  const nativeMenu = NATIVE_MESSAGE_MENU && (Boolean(actions?.length) || reactable) && !failed && !pending;
  const bubble = (
    <Pressable
      onLongPress={nativeMenu ? undefined : onLongPress}
      onPress={failed ? onPressFailed : closeKeyboard}
      delayLongPress={300}
      style={({ pressed }) => [
        styles.bubble,
        mine ? styles.bubbleMine : styles.bubbleTheirs,
        big ? styles.bubbleBig : null,
        // Holding for the menu shows at once (iOS lifts the bubble itself).
        pressed && !nativeMenu && styles.held,
        showTime && (mine ? styles.tailMine : styles.tailTheirs),
        pending && !message.localUri && styles.pending, // a photo shows its progress
        nativeMenu && bubbleMax ? { maxWidth: bubbleMax } : null
      ]}
      accessibilityLabel={accessibleText(message, mine, forMe)}
      accessibilityHint={failed ? `${notSent}.` : 'Long press for options'}
      {...replyAction}
    >
      {message.replyTo && !message.deleted ? (
        <ReplyQuote replyTo={message.replyTo} mine={mine} onPress={onPressQuote} onLongPress={nativeMenu ? undefined : onLongPress} />
      ) : null}
      {!message.deleted && message.kind === 'LOCATION' && message.location ? <LocationBody location={message.location} mine={mine} /> : null}
      {!message.deleted && (message.imageUrl || message.localUri) ? (
        <Pressable
          onPress={failed ? onPressFailed : pressImage && !pending ? () => pressImage(message) : closeKeyboard}
          // The picture has its own press, so the bubble's never hears one held here.
          onLongPress={nativeMenu ? undefined : onLongPress}
          delayLongPress={300}
          accessibilityRole="imagebutton"
          accessibilityLabel={failed ? 'Photo. Not sent' : pending ? 'Photo. Sending' : 'Photo. Opens full screen'}
        >
          <ChatImage message={message} />
          {message.localUri ? <UploadProgress clientId={message.clientId} /> : null}
        </Pressable>
      ) : null}
      {message.deleted || message.body ? (
        <Text style={[styles.body, mine && styles.bodyMine, message.deleted && styles.deleted, big ? { fontSize: big, lineHeight: Math.round(big * 1.2) } : null]}>
          {message.deleted ? DELETED : <Words parts={parts} myId={myId} onGold={mine} onPressMention={openMention} />}
        </Text>
      ) : null}
      {card ? <LinkPreviewCard preview={card} mine={mine} onPress={onPressLink} onLongPress={nativeMenu ? undefined : onLongPress} /> : null}
    </Pressable>
  );
  return (
    <SwipeReply enabled={replyable} onReply={onReply} highlighted={highlighted}>
      <View style={[styles.row, mine ? styles.rowMine : styles.rowTheirs]}>
        {!mine && showName ? (
          <Pressable
            onPress={onPressSender}
            style={[styles.avatarSlot, !showTime && styles.avatarSlotTight]}
            accessibilityLabel={`View ${message.sender?.name || 'member'}'s profile`}
          >
            {showSender ? <Avatar name={message.sender?.name} uri={message.sender?.photoUrl} size={30} /> : null}
          </Pressable>
        ) : null}
        <View style={[styles.column, mine && styles.columnMine]}>
          {showSender && showName && !mine ? (
            <Text style={styles.sender}>
              {message.sender?.name || 'Former member'}
              {message.sender?.isAdmin ? <Text style={styles.adminTag}> Organiser</Text> : null}
            </Text>
          ) : null}
          {nativeMenu ? (
            <MessageMenu items={actions} reactions={reactions} preview={{ text: previewText(message), mine, size: big }} align={mine ? 'flex-end' : 'flex-start'}>
              {bubble}
            </MessageMenu>
          ) : (
            bubble
          )}
          {!message.deleted && !failed && !pending ? (
            <ReactionPill reactions={message.reactions} onPress={onPressReactions} align={mine ? 'flex-end' : 'flex-start'} />
          ) : null}
          {failed ? (
            <Pressable onPress={onPressFailed} onLongPress={onLongPress} hitSlop={space.sm} accessibilityRole="button">
              <Text style={[styles.time, mine && styles.timeMine, styles.failed]}>{notSent}</Text>
            </Pressable>
          ) : pending || showTime || edited ? (
            <Text style={[styles.time, mine && styles.timeMine]}>
              {pending
                ? 'Sending…'
                : edited
                  ? showTime
                    ? `Edited · ${clockTime(message.createdAt)}`
                    : 'Edited'
                  : clockTime(message.createdAt)}
            </Text>
          ) : (
            <View style={styles.tight} />
          )}
          {footer}
        </View>
      </View>
    </SwipeReply>
  );
}

// Web addresses in a message ("manchestergents.com", "https://…", "www.…")
// as links: underlined, opened in the browser on a tap.
const LINK = /\b((?:https?:\/\/|www\.)[^\s<>]+|[a-z0-9][a-z0-9-]*(?:\.[a-z0-9-]+)*\.(?:com|co\.uk|uk|org|net|io|app|me|info|london)(?:\/[^\s<>]*)?)/gi;
const TRAILING = /[.,!?;:)\]'"’”]+$/;

export function splitLinks(text = '') {
  const parts = [];
  let last = 0;
  for (const match of text.matchAll(LINK)) {
    let link = match[0];
    const trailing = link.match(TRAILING)?.[0] || '';
    if (trailing) link = link.slice(0, -trailing.length);
    // An email address isn't a web link: leave it as text.
    if (text[match.index - 1] === '@') continue;
    if (match.index > last) parts.push({ text: text.slice(last, match.index) });
    parts.push({ text: link, url: /^https?:\/\//i.test(link) ? link : `https://${link}` });
    last = match.index + link.length;
  }
  if (last < text.length) parts.push({ text: text.slice(last) });
  return parts;
}

function Linked({ text, mine }) {
  const parts = splitLinks(text);
  if (parts.length === 1 && !parts[0].url) return text;
  return parts.map((part, i) =>
    part.url ? (
      <Text key={i} style={[styles.link, mine && styles.linkMine]} onPress={() => Linking.openURL(part.url).catch(() => {})} accessibilityRole="link">
        {part.text}
      </Text>
    ) : (
      part.text
    )
  );
}

// A message's words (mentionParts): a mention is bold gold (bold navy on a
// gold bubble), underlined too when it's of you, and opens their profile.
function Words({ parts, myId, onGold, onPressMention, links = true }) {
  return parts.map((part, i) =>
    part.userId ? (
      <Text
        key={i}
        style={[styles.mention, onGold && styles.mentionOnGold, part.userId === myId && (onGold ? styles.mentionMeOnGold : styles.mentionMe)]}
        onPress={onPressMention ? () => onPressMention(part.userId) : undefined}
        accessibilityRole={onPressMention ? 'link' : undefined}
      >
        {part.text}
      </Text>
    ) : links ? (
      <Linked key={i} text={part.text} mine={onGold} />
    ) : (
      part.text
    )
  );
}

// What VoiceOver reads for a bubble: who, what, when (and what it replies
// to, whether it mentions you, and whether it was edited).
function accessibleText(message, mine, forMe) {
  const who = mine ? 'You' : message.sender?.name || 'Former member';
  const what = message.deleted ? DELETED : previewText(message);
  const extra = [
    message.replyTo && !message.deleted ? quoteLabel(message.replyTo) : null,
    forMe ? 'Mentions you' : null,
    message.editedAt && !message.deleted ? 'Edited' : null
  ].filter(Boolean);
  return `${who}, ${clockTime(message.createdAt)}: ${what}${extra.length ? `. ${extra.join('. ')}` : ''}`;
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
  // One sent from here keeps the copy on this phone, so it doesn't blink.
  const local = message.localUri || photoSends.picture(message.clientId);
  const source = local
    ? { uri: local }
    : message.imageUrl?.startsWith('pinstripe:')
      ? privateImage(`/api/v1/chat/messages/${encodeURIComponent(message.id)}/image?v=medium`)
      : { uri: message.imageUrl };
  return <Image source={source} style={styles.image} contentFit="cover" transition={local ? 0 : 150} accessibilityLabel="Photo" />;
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
    <Pressable
      onPress={() => openInMaps(location)}
      style={styles.location}
      accessibilityRole="link"
      accessibilityLabel={`Location: ${location.name || 'shared location'}. Open in Maps`}
    >
      <Icon name="mappin.circle.fill" size={28} color={mine ? colors.navy : colors.gold} />
      <View style={styles.locationText}>
        <Text style={[styles.body, mine && styles.bodyMine]} numberOfLines={2}>
          {location.name || 'Shared location'}
        </Text>
        <Text style={[styles.locationHint, mine && styles.bodyMine]}>Open in Maps</Text>
      </View>
    </Pressable>
  );
}

export const MessageBubble = memo(MessageBubbleBase);

const styles = StyleSheet.create({
  system: { ...type.caption, color: colors.textFaint, alignSelf: 'center', marginVertical: space.sm, paddingHorizontal: space.lg, textAlign: 'center' },
  // Navy until it's drawn, not the bubble's gold.
  image: { width: 220, height: 220, backgroundColor: colors.steel, borderRadius: radius.md, borderCurve: 'continuous', marginBottom: space.xs },
  location: { flexDirection: 'row', alignItems: 'center', gap: space.sm, minWidth: 180, paddingVertical: space.xxs },
  locationText: { flexShrink: 1 },
  locationHint: { ...type.footnote, color: colors.text, opacity: 0.75 },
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
  bubbleMine: { backgroundColor: colors.bubbleMine },
  bubbleTheirs: { backgroundColor: colors.bubbleTheirs },
  // Emojis alone stand without a bubble.
  bubbleBig: { backgroundColor: 'transparent', paddingHorizontal: space.xs, paddingVertical: space.xxs },
  held: { opacity: 0.7 },
  // The last bubble of a run: its corner by the sender squared off a little.
  tailMine: { borderBottomRightRadius: radius.xs + 2 },
  tailTheirs: { borderBottomLeftRadius: radius.xs + 2 },
  link: { textDecorationLine: 'underline', color: colors.gold },
  linkMine: { color: colors.bubbleMineText },
  mention: { color: colors.gold, fontWeight: '700' },
  mentionOnGold: { color: colors.bubbleMineText },
  mentionMe: { textDecorationLine: 'underline', textDecorationColor: colors.goldFaint },
  mentionMeOnGold: { textDecorationLine: 'underline', textDecorationColor: colors.bubbleMineMeta },
  pending: { opacity: 0.6 },
  body: { ...type.callout, lineHeight: 21, color: colors.text },
  bodyMine: { color: colors.bubbleMineText },
  deleted: { fontStyle: 'italic', opacity: 0.7 }, // 4.8:1 on your own gold bubble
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
  announcementTime: { ...type.caption, color: colors.bubbleMineMeta, marginTop: 6 },
  announcementPill: { marginHorizontal: space.lg, marginTop: -space.sm, marginBottom: space.sm }
});
