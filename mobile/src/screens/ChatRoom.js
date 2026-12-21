import { useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, Keyboard, Pressable, StyleSheet, Text, TextInput, View, useWindowDimensions } from 'react-native';
import { Alert } from '../lib/alert';
import { KeyboardAvoidingView, useReanimatedKeyboardAnimation } from 'react-native-keyboard-controller';
import Animated, { interpolate, useAnimatedStyle, useSharedValue } from 'react-native-reanimated';
import { Stack, useFocusEffect, useNavigation, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Clipboard from 'expo-clipboard';
import * as Haptics from 'expo-haptics';
import { COMPATIBLE_PHOTOS } from '../lib/filePart';
import { launchPicker } from '../lib/pickImage';
import * as Location from 'expo-location';
import { useChat } from '../context/ChatContext';
import { api } from '../lib/api';
import { Avatar } from '../components/Avatar';
import { useAuth } from '../context/AuthContext';
import { setActiveRoom } from '../lib/push';
import { clockTime, dayDivider, firstName } from '../lib/format';
import { showActions } from '../lib/actionSheet';
import { roomTitle } from '../lib/chatNames';
import { reportHref } from '../lib/report';
import { chatScreenOptions } from '../navigation';
import { getDraft, setDraft } from '../lib/drafts';
import { MessageBubble } from '../components/MessageBubble';
import { ReactionBar } from '../components/chat/ReactionBar';
import { applyReaction, insertMessage, optimisticReaction } from '../lib/chatMerge';
import { nextReaction, reactionError } from '../lib/reactions';
import { NATIVE_MESSAGE_MENU } from '../components/MessageMenu';
import { EmptyState } from '../components/EmptyState';
import { Glass } from '../components/Glass';
import { Icon } from '../components/Icon';
import { HEADER_MAX_SCALE, PaneHeader } from '../components/PaneHeader';
import { PaneMenu } from '../components/PaneMenu';
import { colors, DISPLAY_MAX_SCALE, radius, shadows, space, type, MAX_CONTENT_WIDTH } from '../theme';
import { CoverImage, coverOf } from '../components/night';
import { nightForRoom } from '../lib/chatNights';
import { isTonight } from '../lib/nights';
import { nightSentence } from '../lib/tonight';
import { openDirections, useTabHref } from '../lib/useNightActions';

const GROUP_GAP_MS = 5 * 60 * 1000;

// A message's first words, for picking it from a menu.
const snippet = (m) => {
  const text = (m.body || (m.imageUrl ? 'Photo' : m.location ? 'Location' : '')).replace(/\s+/g, ' ').trim();
  return text.length > 40 ? `${text.slice(0, 39)}…` : text;
};

// "Bertie at 2.53am: “See you there”" (a day before the time when it isn't today).
const reportLabel = (m) => {
  const day = dayDivider(m.createdAt);
  const when = day === 'Today' ? '' : day === 'Yesterday' ? 'yesterday ' : `on ${day} `;
  return `${firstName(m.sender?.name) || 'A member'} ${when}at ${clockTime(m.createdAt)}: “${snippet(m)}”`;
};

// Drafts are kept per chat (src/lib/drafts.js).
const draftKey = (params) => (params.roomId && params.roomId !== 'new' ? params.roomId : `${params.userId || ''}:${params.eventId || ''}`);

// A conversation. Opened as /chat/<roomId>, /chat/new?eventId=<id> for an
// event's chat, or /chat/new?userId=<id> for a DM (app/chat/[roomId].js), or
// `embedded` in the Chats tab's detail pane when the iPhone Duo is unfolded;
// there `onClose` replaces going back and `onOpenRoom(id)` opening another chat.
export function ChatRoom({ params, embedded = false, onClose, onOpenRoom }) {
  const router = useRouter();
  // Profiles and other chats open inside the tab this chat is in (N10).
  const href = useTabHref();
  const insets = useSafeAreaInsets();
  const { client, status, refreshRooms, configured } = useChat();
  const { user } = useAuth();
  const [room, setRoom] = useState(null); // joined reply
  const [messages, setMessages] = useState([]); // oldest -> newest
  // The latest list, for handlers that outlive a render (reactions).
  const messagesRef = useRef(messages);
  messagesRef.current = messages;
  const [error, setError] = useState(null);
  // The composer keeps its own text (typing doesn't re-render the messages).
  const composerRef = useRef(null);
  // Leave this chat: back on the pushed screen, empty the pane when embedded.
  // Through a ref, because the live-update listeners below outlive renders.
  // When another screen is on top (chat info, a profile), going back now
  // would close that one instead, so it waits until this chat is in front.
  const navigation = useNavigation();
  const closePending = useRef(false);
  const closeRef = useRef(null);
  closeRef.current = () => {
    if (embedded) return onClose?.();
    if (navigation.isFocused()) router.back();
    else closePending.current = true;
  };
  const close = () => closeRef.current();
  useFocusEffect(
    useCallback(() => {
      if (!closePending.current) return;
      closePending.current = false;
      router.back();
    }, [router])
  );
  const [announce, setAnnounce] = useState(false);
  // The bubbles are memoised: a text-size change re-renders them (M11).
  const { fontScale } = useWindowDimensions();
  const listRef = useRef(null);
  const [typing, setTyping] = useState(null);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const loadingOlderRef = useRef(false);
  const [noMoreHistory, setNoMoreHistory] = useState(false);
  const [other, setOther] = useState(null); // the other member in a DM
  const [attaching, setAttaching] = useState(false);
  const typingTimer = useRef(null);
  const lastTypingSent = useRef(0);
  const roomId = room?.roomId;
  const myId = client?.user?.id || user?.id;
  // The composer rides the keyboard frame by frame (react-native-keyboard-
  // controller, on the UI thread): the old keyboardWillShow state flipped
  // after the keyboard had started moving, so it was hidden for ~270ms and
  // then jumped (M3). While the keyboard is up the bottom inset (the home
  // indicator, or the tab bar when the chat is inside a tab) is under it, so
  // the composer's bottom padding eases from the inset to a small gap.
  const keyboard = useReanimatedKeyboardAnimation();
  // A shared value, so the style follows the inset when it changes after
  // the first render (a screen's own insets arrive a moment later).
  const restingBottom = useSharedValue(Math.max(insets.bottom, space.sm));
  useEffect(() => {
    restingBottom.set(Math.max(insets.bottom, space.sm));
  }, [insets.bottom, restingBottom]);
  const composerPadding = useAnimatedStyle(() => ({
    paddingBottom: interpolate(keyboard.progress.value, [0, 1], [restingBottom.get(), space.sm])
  }));
  // The list's width, for the widest a bubble gets (a native context menu
  // sizes to its bubble, so the bubble needs a width in points).
  const [listWidth, setListWidth] = useState(null);
  const bubbleMax = listWidth ? Math.round((Math.min(listWidth, MAX_CONTENT_WIDTH) - insets.left - insets.right - 2 * space.md - 38) * 0.78) : 280;

  // A night's chat on the night itself opens with a "Tonight at …" banner.
  const [night, setNight] = useState(null);
  const nightId = room?.kind === 'EVENT' ? room.eventId : null;
  useEffect(() => {
    if (!nightId) return undefined;
    let cancelled = false;
    nightForRoom(nightId)
      .then((n) => !cancelled && setNight(n))
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [nightId]);

  // Join (and re-join after reconnects).
  useEffect(() => {
    if (!client) return undefined;
    let cancelled = false;
    const target =
      params.roomId && params.roomId !== 'new' ? { roomId: params.roomId } : params.userId ? { userId: params.userId } : { eventId: params.eventId };
    client
      .join(target)
      .then((reply) => {
        if (cancelled) return;
        setRoom(reply);
        setMessages(reply.messages || []);
        setNoMoreHistory((reply.messages || []).length < 50);
        setError(null);
      })
      .catch((e) => !cancelled && setError(e.message));
    return () => {
      cancelled = true;
    };
  }, [client, params.roomId, params.eventId, params.userId]);

  // DMs: load the other member for the header.
  useEffect(() => {
    if (room?.kind !== 'DIRECT' || !room.otherUserId) return;
    api
      .member(room.otherUserId)
      .then(({ member }) => setOther(member))
      .catch(() => {});
  }, [room?.kind, room?.otherUserId]);

  useEffect(() => {
    if (!client || !roomId) return undefined;
    // A live message in its place by time, replacing its optimistic copy
    // (by clientId) or an earlier copy (by id), never shown twice.
    const upsert = (incoming) => setMessages((list) => insertMessage(list, incoming.status ? { ...incoming, status: undefined } : incoming));
    const offs = [
      client.on('message', ({ message }) => {
        if (message.roomId !== roomId) return;
        upsert(message);
        setTyping(null);
        client.request('read', { roomId }).catch(() => {});
      }),
      client.on('sent', ({ message }) => message.roomId === roomId && upsert(message)),
      client.on('send_failed', ({ clientId, roomId: r, message }) => {
        if (r !== roomId) return;
        setMessages((list) => list.map((m) => (m.clientId === clientId ? { ...m, status: 'failed' } : m)));
        Alert.alert('Message not sent', message);
      }),
      // Someone's reaction, yours from another phone, or the server's answer
      // to your own: its summary replaces what's shown (optimistic included).
      client.on('reaction', (event) => event.roomId === roomId && setMessages((list) => applyReaction(list, event))),
      // A pick from the full picker or Message info (app/emoji-picker.js,
      // app/message-info.js): reacted here, so it shows at once.
      client.on('react_pick', (pick) => {
        if (pick.handled) return;
        const message = messagesRef.current.find((m) => m.id === pick.messageId);
        if (!message) return;
        pick.handled = true;
        handlers.current.react(message, pick.emoji);
      }),
      client.on('deleted', ({ roomId: r, messageId }) => {
        if (r !== roomId) return;
        setMessages((list) => list.map((m) => (m.id === messageId ? { ...m, deleted: true, body: null } : m)));
      }),
      // Renamed or new picture (groups, community).
      client.on('room_updated', (update) => {
        if (update.roomId !== roomId) return;
        setRoom((r) => ({
          ...r,
          ...(update.title ? { title: update.title } : {}),
          ...('photoUrl' in update ? { photoUrl: update.photoUrl } : {})
        }));
      }),
      // Removed from this chat: an RSVP cancelled (eventId), a group admin
      // removed you, or you left the group yourself (reason 'left', from chat
      // info, which needs no alert).
      client.on('removed', ({ roomId: r, eventId, reason }) => {
        if (r !== roomId) return;
        refreshRooms();
        if (reason !== 'left') {
          Alert.alert(
            eventId ? 'You’ve left this chat' : 'You’re no longer in this group',
            eventId ? 'You’re no longer going to this night, so you’ve left its chat.' : 'Someone who runs the group took you out of it.'
          );
        }
        close();
      }),
      client.on('typing', ({ roomId: r, user: who }) => {
        if (r !== roomId) return;
        setTyping(who.name);
        clearTimeout(typingTimer.current);
        typingTimer.current = setTimeout(() => setTyping(null), 4000);
      }),
      client.on('rejoined', (reply) => {
        if (reply.roomId !== roomId) return;
        // Merge anything missed while offline, keep unsent messages.
        setMessages((list) => {
          const unsent = list.filter((m) => m.status === 'pending' || m.status === 'failed');
          const seen = new Set(reply.messages.map((m) => m.clientId).filter(Boolean));
          const older = list.filter((m) => !m.status && m.createdAt < (reply.messages[0]?.createdAt || ''));
          return [...older, ...reply.messages, ...unsent.filter((m) => !seen.has(m.clientId))];
        });
      })
    ];
    return () => {
      offs.forEach((off) => off());
      clearTimeout(typingTimer.current);
      client.leave(roomId); // screen closed: stop live updates for this room
    };
  }, [client, roomId, router, refreshRooms]);

  // While this screen is visible: mark read and hide pushes for this room.
  useFocusEffect(
    useCallback(() => {
      if (!client || !roomId) return undefined;
      setActiveRoom(roomId);
      client
        .request('read', { roomId })
        .then(refreshRooms)
        .catch(() => {});
      return () => {
        setActiveRoom(null);
        refreshRooms();
      };
    }, [client, roomId, refreshRooms])
  );

  // A ref as well as state: the list can ask twice before a render, which
  // fetched the same page twice (repeated bubbles).
  const loadOlder = async () => {
    if (!client || !roomId || loadingOlderRef.current || noMoreHistory || !messages.length) return;
    loadingOlderRef.current = true;
    setLoadingOlder(true);
    try {
      const reply = await client.request('history', { roomId, before: messages[0].createdAt });
      if (reply.messages.length < 50) setNoMoreHistory(true);
      setMessages((list) => {
        const seen = new Set(list.map((m) => m.id));
        return [...reply.messages.filter((m) => !seen.has(m.id)), ...list];
      });
    } catch {
      // try again on next scroll
    } finally {
      loadingOlderRef.current = false;
      setLoadingOlder(false);
    }
  };

  const post = (body, kind) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    const optimistic = client.send(roomId, { body, kind });
    setMessages((list) => [...list, optimistic]);
    composerRef.current?.clear();
    setAnnounce(false);
    // Your own message is always shown, even if you'd scrolled up (M6).
    listRef.current?.scrollToOffset({ offset: 0, animated: true });
  };

  // An announcement goes to phones, so it asks first, saying to whom and
  // how many (as Messages does).
  const [checking, setChecking] = useState(false);
  const confirmAnnouncement = async (body) => {
    setChecking(true);
    let count = null;
    try {
      if (room.kind === 'COMMUNITY') count = (await api.admin.overview()).memberCount ?? null;
      else if (room.kind === 'EVENT' && room.eventId) {
        const { attendees } = await api.admin.event(room.eventId);
        count = attendees.filter((a) => a.status === 'CONFIRMED').length;
      }
    } catch {
      // ask without the number
    } finally {
      setChecking(false);
    }
    const who =
      room.kind === 'COMMUNITY'
        ? count != null
          ? `all ${count} members`
          : 'every member'
        : room.kind === 'EVENT'
          ? count != null
            ? `the ${count} ${count === 1 ? 'gent' : 'gents'} going`
            : 'everyone going'
          : 'everyone in this chat';
    const preview = body.length > 120 ? `${body.slice(0, 117)}…` : body;
    Alert.alert(`Send an announcement to ${who}?`, `It’s posted here and sent to their phones as a notification:\n\n“${preview}”`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Send announcement', onPress: () => post(body, 'announce') }
    ]);
  };

  const send = (body) => {
    if (!body || !client || !roomId) return;
    if (announce) {
      confirmAnnouncement(body);
      return;
    }
    post(body, 'send');
  };

  // Photos go up through the website first (stored privately), then send.
  const sendPhoto = async (source) => {
    const options = { mediaTypes: ['images'], quality: 0.8, ...COMPATIBLE_PHOTOS };
    // A refused camera explains how to turn it back on (src/lib/pickImage.js).
    const asset = await launchPicker(source, options);
    if (!asset) return;
    setAttaching(true);
    try {
      const { imageUrl } = await api.uploadChatImage({
        uri: asset.uri,
        mimeType: asset.mimeType || 'image/jpeg',
        fileName: asset.fileName || 'photo.jpg'
      });
      // Whatever's in the composer goes with the photo, as its caption.
      const body = composerRef.current?.text().trim() || undefined;
      const optimistic = client.send(roomId, { body, imageUrl });
      setMessages((list) => [...list, { ...optimistic, localUri: asset.uri }]);
      composerRef.current?.clear();
    } catch (e) {
      Alert.alert('Couldn’t send the photo', e.message);
    } finally {
      setAttaching(false);
    }
  };

  const sendLocation = async () => {
    const permission = await Location.requestForegroundPermissionsAsync();
    if (!permission.granted) {
      Alert.alert('Location is off', 'Allow location access for MCR Gents in Settings to share where you are.');
      return;
    }
    setAttaching(true);
    try {
      const position = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
      const { latitude, longitude } = position.coords;
      const place = (await Location.reverseGeocodeAsync({ latitude, longitude }).catch(() => []))[0];
      const name = place
        ? [place.name, place.city]
            .filter(Boolean)
            .filter((v, i, a) => a.indexOf(v) === i)
            .join(', ')
        : null;
      const confirmed = await new Promise((resolve) =>
        Alert.alert('Share your location?', name || 'Your current location', [
          { text: 'Cancel', style: 'cancel', onPress: () => resolve(false) },
          { text: 'Share', onPress: () => resolve(true) }
        ])
      );
      if (!confirmed) return;
      const optimistic = client.send(roomId, { location: { latitude, longitude, name } });
      setMessages((list) => [...list, optimistic]);
    } catch (e) {
      Alert.alert('Couldn’t get your location', e.message);
    } finally {
      setAttaching(false);
    }
  };

  const attach = () => {
    const actions = [
      { label: 'Photo library', icon: 'photo.on.rectangle', run: () => sendPhoto('library') },
      { label: 'Take photo', icon: 'camera', run: () => sendPhoto('camera') },
      ...(room?.kind === 'DIRECT' ? [{ label: 'Share my location', icon: 'mappin.and.ellipse', run: sendLocation }] : [])
    ];
    showActions({ title: 'Send', items: actions.map((a) => ({ label: a.label, icon: a.icon, onPress: a.run })) });
  };

  const sendTyping = useCallback(() => {
    const now = Date.now();
    if (client && roomId && now - lastTypingSent.current > 2500) {
      lastTypingSent.current = now;
      client.raw({ type: 'typing', roomId });
    }
  }, [client, roomId]);

  const toggleMute = async () => {
    try {
      const reply = await client.request('mute', { roomId, muted: !room.muted });
      setRoom((r) => ({ ...r, muted: reply.muted }));
      refreshRooms();
    } catch (e) {
      Alert.alert('Couldn’t change notifications', e.message);
    }
  };

  // Reactions: not on group events, deleted or unsent messages, and only
  // where the member can post (not a closed or read-only chat).
  const canReactTo = (message) => Boolean(room?.canPost) && message.kind !== 'SYSTEM' && !message.deleted && !message.status;
  const changeReactions = (messageId, change) =>
    setMessages((list) => {
      const message = list.find((m) => m.id === messageId);
      return message ? applyReaction(list, { messageId, reactions: change(message.reactions) }) : list;
    });
  // One reaction per member: picking another replaces it, picking yours
  // again takes it off. Shown at once; put back if the server says no.
  const react = (message, picked) => {
    if (!client || !message?.id) return;
    const latest = messagesRef.current.find((m) => m.id === message.id) || message;
    const previous = latest.reactions?.mine ?? null;
    const next = nextReaction(previous, picked);
    if (next === previous) return;
    Haptics.selectionAsync().catch(() => {});
    changeReactions(message.id, (summary) => optimisticReaction(summary, next, summary?.mine ?? null));
    client.react(message.id, next).catch((error) => {
      // Only if nothing newer has replaced the guess.
      changeReactions(message.id, (summary) => ((summary?.mine ?? null) === next ? optimisticReaction(summary, previous, next) : summary));
      Alert.alert('Couldn’t react', reactionError(error));
    });
  };
  // The full picker (app/emoji-picker.js), and who reacted (app/message-info.js).
  const openEmojiPicker = (message) => router.push({ pathname: '/emoji-picker', params: { messageId: message.id } });
  const openReactions = (message) => router.push({ pathname: '/message-info', params: { messageId: message.id, section: 'reactions' } });

  // A message's actions: a native context menu on the bubble on iOS
  // (src/components/MessageMenu.ios.js), the list of choices elsewhere.
  const messageActions = (message) => {
    if (message.deleted || message.status) return [];
    const mine = message.sender?.id === myId;
    const isAdmin = Boolean(client?.user?.isAdmin);
    const options = [];
    if (message.body) options.push({ key: 'copy', label: 'Copy', icon: 'doc.on.doc', onPress: () => Clipboard.setStringAsync(message.body || '') });
    if (message.sender && !mine) {
      options.push({
        key: 'view',
        label: `View ${message.sender.name}`,
        icon: 'person.crop.circle',
        onPress: () => router.push(href(`/member/${message.sender.id}`))
      });
      options.push({ key: 'report', label: 'Report this message', icon: 'flag', onPress: () => report(message) });
      options.push({ key: 'block', label: `Block ${message.sender.name}`, icon: 'nosign', onPress: () => block(message.sender) });
    }
    if (mine || (isAdmin && room?.kind === 'EVENT')) {
      options.push({ key: 'delete', label: 'Delete message', icon: 'trash', destructive: true, onPress: () => remove(message) });
    }
    return options;
  };
  // Android: the quick reactions sit above the choices (the sheet's header).
  // iOS gets here only for announcements (the system sheet has no room for
  // the row), so the full picker is one of the choices.
  const showMessageActions = (message) => {
    const reactable = canReactTo(message);
    const items = messageActions(message);
    if (reactable && process.env.EXPO_OS === 'ios') {
      items.unshift({ key: 'react', label: 'Add a reaction', icon: 'face.smiling', onPress: () => openEmojiPicker(message) });
    }
    const mine = message.sender?.id === myId;
    const header =
      reactable && process.env.EXPO_OS !== 'ios'
        ? (dismiss) => (
            <ReactionBar
              mine={message.reactions?.mine ?? null}
              onPick={(emoji) => dismiss(() => react(message, emoji))}
              onMore={() => dismiss(() => openEmojiPicker(message))}
            />
          )
        : undefined;
    if (items.length || header) {
      showActions({ title: mine ? 'Your message' : message.sender?.name ? `Message from ${message.sender.name}` : 'Message', items, header });
    }
  };

  // Group chats with many members: messages are reported one by one.
  const explainReporting = () =>
    Alert.alert('Report a message', 'Press and hold the message, then choose Report this message. The team reads every report within 24 hours.');

  // A reason first (app/report.js), then the chat server's report request.
  const report = (message) => router.push(reportHref({ kind: 'message', targetId: message.id, name: undefined }));

  const block = (sender) =>
    Alert.alert(`Block ${sender.name}?`, 'You won’t see their messages in group chats. You can unblock them from their profile.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Block',
        style: 'destructive',
        onPress: () =>
          client
            .request('block', { userId: sender.id })
            .then(() => {
              if (isDm) close();
              else setMessages((list) => list.filter((m) => m.sender?.id !== sender.id));
            })
            .catch((e) => Alert.alert('Couldn’t block', e.message))
      }
    ]);

  // The keyboard is put away first: after the menu and the alert closed,
  // iOS gave the message field back its focus and the keyboard came up again.
  const remove = (message) => {
    composerRef.current?.blur();
    Keyboard.dismiss();
    Alert.alert('Delete this message?', undefined, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () =>
          client
            .request('delete', { messageId: message.id })
            .then(() => refreshRooms())
            .catch((e) => Alert.alert('Couldn’t delete', e.message))
      }
    ]);
  };

  // Sends it again as it was: a photo with its photo, an announcement as one.
  const retry = (message) => {
    setMessages((list) => list.map((m) => (m.clientId === message.clientId ? { ...m, status: 'pending' } : m)));
    client.retry(message.clientId, {
      roomId,
      body: message.body || undefined,
      imageUrl: message.imageUrl || undefined,
      location: message.location || undefined,
      kind: message.kind === 'ANNOUNCEMENT' ? 'announce' : 'send'
    });
  };

  // A photo, full screen (app/chat-photo.js): pinch to zoom, save, share.
  const openPhoto = (message) => {
    if (message.status || !message.imageUrl) return;
    const isPrivate = message.imageUrl.startsWith('pinstripe:');
    router.push({
      pathname: '/chat-photo',
      params: {
        path: isPrivate ? `/api/v1/chat/messages/${encodeURIComponent(message.id)}/image?v=display` : '',
        url: isPrivate ? '' : message.imageUrl,
        from: message.sender?.name || '',
        at: message.createdAt || ''
      }
    });
  };

  // One set of bubble handlers for the whole list, so the memoised bubbles
  // don't re-render whenever this screen does (they take the message back).
  const handlers = useRef({});
  handlers.current = {
    messageActions,
    showMessageActions,
    retry,
    openPhoto,
    react,
    openEmojiPicker,
    openReactions,
    openSender: (m) => m.sender && router.push(href(`/member/${m.sender.id}`))
  };
  const bubbleHandlers = useMemo(
    () => ({
      getActions: NATIVE_MESSAGE_MENU ? (m) => handlers.current.messageActions(m) : undefined,
      onLongPress: (m) => handlers.current.showMessageActions(m),
      onPressSender: (m) => handlers.current.openSender(m),
      onRetry: (m) => handlers.current.retry(m),
      onPressImage: (m) => handlers.current.openPhoto(m),
      onReact: (m, emoji) => handlers.current.react(m, emoji),
      onMoreReactions: (m) => handlers.current.openEmojiPicker(m),
      onPressReactions: (m) => handlers.current.openReactions(m)
    }),
    []
  );

  // Newest first for the inverted list, with day dividers and sender grouping:
  // the name above a run of messages from one member, the time once under
  // its last one. Deleted messages just disappear.
  const rows = useMemo(() => {
    const shown = messages.filter((m) => !m.deleted);
    const together = (a, b) =>
      Boolean(a && b) &&
      a.sender?.id === b.sender?.id &&
      a.kind !== 'ANNOUNCEMENT' &&
      b.kind !== 'ANNOUNCEMENT' &&
      dayDivider(a.createdAt) === dayDivider(b.createdAt) &&
      Math.abs(new Date(b.createdAt) - new Date(a.createdAt)) <= GROUP_GAP_MS;
    const out = [];
    for (let i = shown.length - 1; i >= 0; i -= 1) {
      const m = shown[i];
      const prev = shown[i - 1];
      const next = shown[i + 1];
      out.push({ type: 'message', key: m.id, message: m, showSender: !together(prev, m), showTime: !together(m, next) });
      const day = dayDivider(m.createdAt);
      if (!prev || dayDivider(prev.createdAt) !== day) out.push({ type: 'day', key: `day-${m.id}`, label: day });
    }
    return out;
  }, [messages]);

  const isDm = room?.kind === 'DIRECT';
  const isGroup = room?.kind === 'GROUP';

  // Group, community and event chats: who's in it, and (for its admins) settings.
  const openInfo = () => router.push(`/chat-info?roomId=${encodeURIComponent(roomId)}`);
  const title = isDm ? other?.name || 'Message' : room ? roomTitle(room) : 'Chat';

  if (!configured) {
    return (
      <View style={styles.screen}>
        <EmptyState
          symbol="bubble.left.and.exclamationmark.bubble.right"
          title="Chat isn’t set up"
          message="The chat server address is missing from the app’s settings."
        />
      </View>
    );
  }

  const dmTitle =
    isDm && other ? (
      <Pressable
        onPress={() => router.push(href(`/member/${other.id}?fromDm=1`))}
        style={styles.dmHeader}
        accessibilityRole="button"
        accessibilityLabel={`View ${other.name}'s profile`}
      >
        <Avatar name={other.name} uri={other.avatarUrl} size={28} />
        {/* Header titles don't grow past this (as iOS's own), so the name
            isn't cut off top and bottom at the largest text sizes (F9). */}
        <Text style={styles.dmHeaderName} numberOfLines={1} maxFontSizeMultiplier={HEADER_MAX_SCALE}>
          {other.name}
        </Text>
      </Pressable>
    ) : null;
  // Everything about this chat, behind one "More" button in the header (the
  // place stays the same on every chat): info, notifications, and reporting
  // or blocking, which used to need a long press on a message.
  // Recent messages from other members, newest first, for "Report a message".
  const reportable = messages
    .filter((m) => !m.deleted && !m.status && m.sender && m.sender.id !== myId && m.kind !== 'SYSTEM')
    .slice(-8)
    .reverse();
  const menu = room
    ? [
        !isDm ? { key: 'info', label: 'Chat info and members', icon: 'info.circle', onPress: openInfo } : null,
        isDm && other
          ? {
              key: 'profile',
              label: `See ${other.name}’s profile`,
              icon: 'person.crop.circle',
              onPress: () => router.push(href(`/member/${other.id}?fromDm=1`))
            }
          : null,
        {
          key: 'mute',
          label: room.muted ? 'Turn notifications on' : 'Mute notifications',
          icon: room.muted ? 'bell' : 'bell.slash',
          onPress: toggleMute
        },
        isDm && other
          ? {
              key: 'report',
              label: `Report ${other.name}`,
              icon: 'flag',
              onPress: () => router.push(reportHref({ kind: 'member', targetId: other.id, name: other.name }))
            }
          : null,
        isDm && other ? { key: 'block', label: `Block ${other.name}`, icon: 'nosign', onPress: () => block(other) } : null,
        isGroup
          ? {
              key: 'report',
              label: 'Report this group',
              icon: 'flag',
              onPress: () => router.push(reportHref({ kind: 'room', targetId: roomId, name: room.title }))
            }
          : null,
        // A visible way to report a message (not only press and hold): the
        // recent messages from other members, to pick from.
        !isDm
          ? reportable.length
            ? {
                key: 'report-message',
                label: 'Report a message',
                icon: 'flag',
                // With when it was sent, so repeated messages can be told apart (L10).
                items: reportable.map((m) => ({ key: m.id, label: reportLabel(m), onPress: () => report(m) })),
                onPress: () =>
                  showActions({
                    title: 'Which message?',
                    items: reportable.map((m) => ({ label: reportLabel(m), onPress: () => report(m) }))
                  })
              }
            : { key: 'how', label: 'Report a message', icon: 'flag', onPress: explainReporting }
          : null
      ].filter(Boolean)
    : [];
  // In a pane: a real pull-down menu, as the toolbar's is full screen (M9).
  const actions = room ? <PaneMenu items={menu} title={title} /> : null;

  return (
    <View style={styles.screen}>
      {embedded ? (
        <PaneHeader title={dmTitle || title} right={actions} />
      ) : (
        <>
          <Stack.Screen
            options={{
              ...chatScreenOptions,
              title,
              headerTitle: dmTitle ? () => dmTitle : undefined,
              headerRight: process.env.EXPO_OS === 'ios' || !actions ? undefined : () => actions
            }}
          />
          {process.env.EXPO_OS === 'ios' && menu.length ? (
            <Stack.Toolbar placement="right">
              {/* Navy prominent, as every header action (N1). */}
              <Stack.Toolbar.Menu icon="ellipsis" title="More" accessibilityLabel="More" variant="prominent" tintColor={colors.headerTint}>
                {menu.map((item) =>
                  item.items ? (
                    <Stack.Toolbar.Menu key={item.key} icon={item.icon} title={item.label}>
                      {item.items.map((sub) => (
                        <Stack.Toolbar.MenuAction key={sub.key} onPress={sub.onPress}>
                          {sub.label}
                        </Stack.Toolbar.MenuAction>
                      ))}
                    </Stack.Toolbar.Menu>
                  ) : (
                    <Stack.Toolbar.MenuAction key={item.key} icon={item.icon} destructive={item.destructive} onPress={item.onPress}>
                      {item.label}
                    </Stack.Toolbar.MenuAction>
                  )
                )}
              </Stack.Toolbar.Menu>
            </Stack.Toolbar>
          ) : null}
        </>
      )}
      {/* automaticOffset measures where this view sits in the window (under
          the header, or in a Duo pane), so the keyboard overlap comes out right. */}
      <KeyboardAvoidingView style={styles.screen} behavior="padding" automaticOffset>
        {error ? (
          <EmptyState symbol="lock" title="Can’t open this chat" message={error} />
        ) : !room ? (
          <View style={styles.center}>
            <ActivityIndicator color={colors.gold} />
          </View>
        ) : (
          <>
            {room.regarding ? (
              // Groups can be about an event: open it.
              <Pressable
                onPress={() => router.push(href(`/event/${room.regarding.id}`))}
                style={[styles.regarding, { top: space.sm }]}
                accessibilityRole="link"
              >
                <Icon name="calendar" size={14} color={colors.navy} />
                <Text style={styles.regardingText} numberOfLines={1}>
                  About: {room.regarding.title}
                </Text>
              </Pressable>
            ) : null}
            {night && isTonight(night) ? <TonightBanner night={night} seed={nightId} /> : null}
            <FlatList
              ref={listRef}
              inverted
              extraData={fontScale}
              style={styles.list}
              onLayout={(e) => setListWidth(e.nativeEvent.layout.width)}
              contentContainerStyle={[styles.listContent, { paddingLeft: insets.left, paddingRight: insets.right }]}
              data={rows}
              keyExtractor={(r) => r.key}
              keyboardDismissMode="interactive"
              // Reading older messages: new ones arriving don't push what
              // you're reading up the screen; at the newest, they scroll in.
              maintainVisibleContentPosition={{ minIndexForVisible: 0, autoscrollToTopThreshold: 80 }}
              onEndReached={loadOlder}
              onEndReachedThreshold={0.3}
              ListFooterComponent={loadingOlder ? <ActivityIndicator color={colors.gold} style={styles.older} /> : null}
              ListEmptyComponent={
                <View style={styles.flipped}>
                  <EmptyState
                    symbol="hand.wave"
                    title="Say hello"
                    message={
                      isDm
                        ? `Only you and ${other?.name || 'this member'} can see these messages.`
                        : isGroup
                          ? 'Only the people in this group can see these messages.'
                          : room.kind === 'COMMUNITY'
                            ? 'Every member of Manchester Gents can see these messages.'
                            : 'Messages here are seen by everyone going to this night.'
                    }
                  />
                </View>
              }
              renderItem={({ item }) =>
                item.type === 'day' ? (
                  <Text style={styles.day}>{item.label}</Text>
                ) : (
                  <MessageBubble
                    message={item.message}
                    mine={item.message.sender?.id === myId}
                    showSender={item.showSender}
                    showName={!isDm}
                    showTime={item.showTime}
                    bubbleMax={bubbleMax}
                    canReact={Boolean(room.canPost)}
                    {...bubbleHandlers}
                  />
                )
              }
            />
          </>
        )}

        {room ? (
          <Animated.View style={[styles.composerWrap, { paddingLeft: insets.left + space.md, paddingRight: insets.right + space.md }, composerPadding]}>
            {typing ? <Text style={styles.typing}>{typing} is typing…</Text> : null}
            {status !== 'ready' ? <Text style={styles.offline}>Reconnecting… messages will send when you’re back online.</Text> : null}
            {room.canPost ? (
              <Composer
                ref={composerRef}
                draftKeys={[roomId, draftKey(params)]}
                announce={announce}
                canAnnounce={Boolean(client?.user?.isAdmin && room.kind !== 'DIRECT')}
                onToggleAnnounce={() => setAnnounce((a) => !a)}
                placeholder={announce ? (room.kind === 'COMMUNITY' ? 'Announcement to every member…' : 'Announcement to everyone going…') : 'Message'}
                attaching={attaching}
                onAttach={attach}
                attachLabel={isDm ? 'Send a photo or your location' : 'Send a photo'}
                onSend={send}
                checking={checking}
                onTyping={sendTyping}
              />
            ) : room.closed ? (
              // Event chats close 48 hours after the social.
              <View style={styles.closed}>
                <Text style={styles.readOnly}>This chat closed 48 hours after the night. Keep talking in the community chat, or message someone directly.</Text>
                <Pressable
                  onPress={() => (embedded ? onOpenRoom?.('community') : router.replace(href('/chat/community')))}
                  accessibilityRole="button"
                  style={styles.closedButton}
                >
                  <Text style={styles.closedButtonText}>Go to the community chat</Text>
                </Pressable>
              </View>
            ) : (
              <Text style={styles.readOnly}>{isDm ? 'You can’t message this member.' : 'This chat is read-only.'}</Text>
            )}
          </Animated.View>
        ) : null}
      </KeyboardAvoidingView>
    </View>
  );
}

// The message field and its buttons. It keeps its own text, so typing only
// re-renders this, not the conversation. `ref` gives the chat text(),
// clear() and blur(). The draft is kept per chat (src/lib/drafts.js); a DM
// started from New message moves its draft to the chat once it exists.
function Composer({ ref, draftKeys, announce, canAnnounce, onToggleAnnounce, placeholder, attaching, onAttach, attachLabel, onSend, checking, onTyping }) {
  const [key, fallbackKey] = draftKeys;
  const [text, setTextState] = useState(() => getDraft(key) || getDraft(fallbackKey));
  const textRef = useRef(text);
  const inputRef = useRef(null);
  const setText = (value) => {
    textRef.current = value;
    setDraft(key, value);
    if (fallbackKey && fallbackKey !== key) setDraft(fallbackKey, '');
    setTextState(value);
  };
  useEffect(() => {
    if (textRef.current && !getDraft(key)) setText(textRef.current);
    // once, when the chat opens
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useImperativeHandle(ref, () => ({
    text: () => textRef.current,
    // clear() as well: a multiline field emptied only through `value` kept
    // its two-line height until the keyboard went away.
    clear: () => {
      setText('');
      inputRef.current?.clear();
    },
    blur: () => inputRef.current?.blur()
  }));
  const onChangeText = (value) => {
    setText(value);
    if (value) onTyping?.();
  };
  const ready = Boolean(text.trim());
  return (
    <Glass style={styles.composer} interactive>
      <Pressable onPress={onAttach} disabled={attaching || announce} style={styles.attachButton} accessibilityRole="button" accessibilityLabel={attachLabel}>
        {attaching ? <ActivityIndicator color={colors.gold} /> : <Icon name="plus.circle.fill" size={24} color={colors.gold} />}
      </Pressable>
      {canAnnounce ? (
        <Pressable
          onPress={onToggleAnnounce}
          style={[styles.announceToggle, announce && styles.announceOn]}
          hitSlop={6}
          accessibilityRole="switch"
          accessibilityState={{ checked: announce }}
          accessibilityLabel="Announce"
          accessibilityHint="Sends the message to phones as a notification. You'll be asked first."
        >
          <Icon name="megaphone.fill" size={14} color={announce ? colors.navy : colors.gold} />
          <Text style={[styles.announceLabel, announce && styles.announceLabelOn]} maxFontSizeMultiplier={1.3}>
            Announce
          </Text>
        </Pressable>
      ) : null}
      <TextInput
        ref={inputRef}
        style={styles.input}
        placeholder={placeholder}
        placeholderTextColor={colors.textFaint}
        value={text}
        onChangeText={onChangeText}
        multiline
        maxLength={2000}
        accessibilityLabel="Message"
      />
      <Pressable
        onPress={() => onSend(textRef.current.trim())}
        disabled={!ready || checking}
        style={[styles.sendButton, !ready && styles.sendDisabled]}
        accessibilityRole="button"
        accessibilityLabel={announce ? 'Send announcement' : 'Send message'}
      >
        <Icon name="arrow.up" size={18} color={colors.navy} />
      </Pressable>
    </Glass>
  );
}

// On the night: the night's cover behind "Tonight at The Lodge, from seven."
// and a way to get there.
function TonightBanner({ night, seed }) {
  const insets = useSafeAreaInsets();
  const words = nightSentence(night);
  if (!words) return null;
  return (
    <View style={styles.tonight}>
      <CoverImage cover={coverOf(night, night.cover)} seed={seed} tone="banner" scale={0.6} />
      <View style={[styles.tonightRow, { paddingLeft: space.lg + insets.left, paddingRight: space.lg + insets.right }]}>
        <View style={styles.tonightWords}>
          <Text style={styles.tonightSentence} accessibilityRole="header" maxFontSizeMultiplier={DISPLAY_MAX_SCALE}>
            {words.sentence}
          </Text>
          <Text style={styles.tonightSub} numberOfLines={2}>
            {words.sub}
          </Text>
        </View>
        {night.location ? (
          <Pressable
            onPress={() => openDirections(night.location)}
            style={({ pressed }) => [styles.tonightButton, pressed && { opacity: 0.7 }]}
            accessibilityRole="button"
            accessibilityLabel={`Directions to ${night.location}`}
          >
            <Text style={styles.tonightButtonText}>Directions</Text>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.navy },
  tonight: { overflow: 'hidden', backgroundColor: colors.navyDeep },
  tonightRow: { flexDirection: 'row', alignItems: 'flex-end', gap: space.md, paddingVertical: 18 },
  tonightWords: { flex: 1, gap: space.xs },
  tonightSentence: { ...type.displayS, color: colors.gold },
  tonightSub: { ...type.subhead, lineHeight: 20, color: colors.textMuted },
  tonightButton: { minHeight: 36, paddingHorizontal: 14, borderRadius: radius.pill, justifyContent: 'center', boxShadow: shadows.outline },
  tonightButtonText: { ...type.subhead, color: colors.text, fontWeight: '600' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  list: { flex: 1 },
  listContent: { paddingVertical: space.md, width: '100%', maxWidth: MAX_CONTENT_WIDTH, alignSelf: 'center' },
  // Undo the inverted list's flip (Android flips both axes, iOS just vertically).
  flipped: { transform: process.env.EXPO_OS === 'android' ? [{ scale: -1 }] : [{ scaleY: -1 }] },
  older: { marginVertical: space.lg },
  day: { ...type.caption, color: colors.textFaint, fontWeight: '600', textAlign: 'center', marginVertical: space.md },
  composerWrap: { paddingHorizontal: space.md, paddingTop: space.xs, width: '100%', maxWidth: MAX_CONTENT_WIDTH, alignSelf: 'center' },
  composer: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    borderRadius: radius.lg,
    borderCurve: 'continuous',
    paddingLeft: space.md,
    paddingRight: 6,
    paddingVertical: 6,
    gap: space.sm,
    overflow: 'hidden'
  },
  input: { flex: 1, color: colors.text, fontSize: type.callout.fontSize, maxHeight: 140, paddingTop: 9, paddingBottom: 9 },
  sendButton: { width: 36, height: 36, borderRadius: radius.pill, backgroundColor: colors.gold, alignItems: 'center', justifyContent: 'center' },
  sendDisabled: { opacity: 0.4 },
  announceToggle: {
    flexDirection: 'row',
    gap: space.xxs + 1,
    height: 30,
    paddingHorizontal: space.sm,
    borderRadius: radius.pill,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.gold,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 3
  },
  announceOn: { backgroundColor: colors.gold },
  announceLabel: { ...type.caption, color: colors.gold, fontWeight: '600' },
  announceLabelOn: { color: colors.navy },
  typing: { ...type.footnote, color: colors.textMuted, marginLeft: space.md, marginBottom: space.xs },
  offline: { ...type.footnote, color: colors.gold, textAlign: 'center', marginBottom: 6 },
  attachButton: { width: 34, height: 34, alignItems: 'center', justifyContent: 'center', marginBottom: 1 },
  closed: { gap: space.sm, alignItems: 'center', paddingBottom: space.sm },
  closedButton: { paddingHorizontal: space.lg, paddingVertical: space.sm, borderRadius: radius.pill, backgroundColor: colors.gold },
  closedButtonText: { ...type.headline, color: colors.navy },
  more: { padding: space.xs },
  regarding: {
    position: 'absolute',
    alignSelf: 'center',
    zIndex: 5,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    maxWidth: '80%',
    backgroundColor: colors.gold,
    borderRadius: radius.pill,
    paddingHorizontal: space.md,
    paddingVertical: 6
  },
  regardingText: { ...type.footnote, color: colors.navy, fontWeight: '700', flexShrink: 1 },
  readOnly: { ...type.subhead, color: colors.textMuted, textAlign: 'center', paddingVertical: space.md },
  dmHeader: { flexDirection: 'row', alignItems: 'center', gap: space.sm, maxWidth: 240 },
  dmHeaderName: { ...type.headline, color: colors.text }
});
