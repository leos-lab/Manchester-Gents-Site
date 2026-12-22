import { useCallback, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, AppState, FlatList, Keyboard, Linking, Pressable, StyleSheet, Text, TextInput, View, useWindowDimensions } from 'react-native';
import { Alert } from '../lib/alert';
import { KeyboardAvoidingView, useReanimatedKeyboardAnimation } from 'react-native-keyboard-controller';
import Animated, { interpolate, useAnimatedStyle, useReducedMotion, useSharedValue } from 'react-native-reanimated';
import { Stack, useFocusEffect, useNavigation, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Clipboard from 'expo-clipboard';
import * as Haptics from 'expo-haptics';
import { COMPATIBLE_PHOTOS } from '../lib/filePart';
import { launchPicker } from '../lib/pickImage';
import * as Location from 'expo-location';
import { useChat } from '../context/ChatContext';
import { api } from '../lib/api';
import { API_URL } from '../config';
import { findNightId, linkTarget } from '../lib/linkRoutes';
import { Avatar } from '../components/Avatar';
import { useAuth } from '../context/AuthContext';
import { setActiveRoom } from '../lib/push';
import { canMarkRead } from '../lib/chatPresence';
import { clockTime, dayDivider, firstName } from '../lib/format';
import { showActions } from '../lib/actionSheet';
import { roomTitle } from '../lib/chatNames';
import { reportHref } from '../lib/report';
import { chatScreenOptions } from '../navigation';
import { getDraft, setDraft } from '../lib/drafts';
import { MessageBubble } from '../components/MessageBubble';
import { ReactionBar } from '../components/chat/ReactionBar';
import { ComposerStrip } from '../components/chat/ComposerStrip';
import { HIGHLIGHT_MS } from '../components/chat/SwipeReply';
import { ReceiptLine } from '../components/chat/ReceiptLine';
import { noteDue, ReadReceiptsNote } from '../components/chat/ReadReceiptsNote';
import { applyEdit, applyPreview, applyQuotedChange, applyReaction, applyReadState, dropReadState, insertMessage, optimisticReaction } from '../lib/chatMerge';
import { latestOwnMessage, receiptLine, receiptsApply } from '../lib/receipts';
import { nextReaction, reactionError } from '../lib/reactions';
import {
  canEdit,
  canRemovePreview,
  canReplyTo,
  canSaveEdit,
  editError,
  editUnchanged,
  JUMP_PAGES,
  MAX_BODY,
  removePreviewError
} from '../lib/replies';
import { canMention, caretGuesses, changeDraft, draftOf, EMPTY_DRAFT, insertMention, mentionQuery, sameMentions, trimDraft } from '../lib/mentions';
import { useMentionPeople } from '../lib/useMentionPeople';
import { MentionPicker } from '../components/chat/MentionPicker';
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
  const { client, status, refreshRooms, configured, user: chatUser } = useChat();
  const { user } = useAuth();
  const [room, setRoom] = useState(null); // joined reply
  // Where the others have read up to (newest first): the joined reply's,
  // then live `read_state` events. Empty while your receipts are off.
  const [readStates, setReadStates] = useState([]);
  const receiptsOn = chatUser?.readReceipts !== false;
  const roomRef = useRef(room);
  roomRef.current = room;
  const [messages, setMessages] = useState([]); // oldest -> newest
  // The latest list, for handlers that outlive a render (reactions).
  const messagesRef = useRef(messages);
  messagesRef.current = messages;
  const [error, setError] = useState(null);
  // The composer keeps its own text (typing doesn't re-render the messages).
  const composerRef = useRef(null);
  // Replying to or editing a message: { kind: 'reply' | 'edit', message }.
  const [mode, setMode] = useState(null);
  const modeRef = useRef(mode);
  modeRef.current = mode;
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  // A quoted message just jumped to (its row is washed gold for a moment):
  // { id, n }, n counting jumps so the same one twice washes twice.
  const [highlight, setHighlight] = useState(null);
  const [jump, setJump] = useState(null); // { id } to scroll to once it's a row
  const reduceMotion = useReducedMotion();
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
  // Whether this chat is on screen: its screen in front (on the iPhone Duo's
  // split view, the Chats tab with this chat in its pane). Not while chat
  // info, a profile, Message info or another tab is on top. Read receipts
  // count only then (see markRead).
  const focusedRef = useRef(false);
  // Chats this screen has told the client are out of sight (client.hide),
  // so the chat server doesn't count the member as in them and pushes go.
  const hiddenRooms = useRef(new Set());
  useFocusEffect(
    useCallback(() => {
      focusedRef.current = true;
      if (closePending.current) {
        closePending.current = false;
        router.back();
      }
      return () => {
        focusedRef.current = false;
      };
    }, [router])
  );
  const [announce, setAnnounce] = useState(false);
  // The bubbles are memoised: a text-size change re-renders them (M11).
  const { fontScale } = useWindowDimensions();
  const listRef = useRef(null);
  const [typing, setTyping] = useState(null);
  const [loadingOlder, setLoadingOlder] = useState(false);
  // The page of older messages being fetched, if any, and whether there are
  // no more: refs, as the list can ask twice before a render, and a jump to
  // a quote asks for several pages in a row.
  const olderRequest = useRef(null);
  const noMoreHistory = useRef(false);
  const oldestLoaded = useRef(null);
  // Which chat the screen is on: goes up whenever it joins another one (the
  // Duo's pane switches chats in place); `mounted` is false once the screen
  // has gone. Work that outlives an await (history pages, a jump to a
  // quote) checks it is still for the chat on screen.
  const roomEpoch = useRef(0);
  const mounted = useRef(false);
  const onScreen = (epoch) => mounted.current && roomEpoch.current === epoch;
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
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
    // Another chat: earlier pages and searches are for the old one.
    roomEpoch.current += 1;
    olderRequest.current = null;
    // The old chat's page can't clear its own spinner once the chat changes.
    setLoadingOlder(false);
    const target =
      params.roomId && params.roomId !== 'new' ? { roomId: params.roomId } : params.userId ? { userId: params.userId } : { eventId: params.eventId };
    client
      .join(target)
      .then((reply) => {
        // Another chat by now: this one isn't open here after all.
        if (cancelled) return client.leave(reply.roomId);
        // Out of sight before it opened (another screen pushed on top).
        if (!focusedRef.current) {
          hiddenRooms.current.add(reply.roomId);
          client.hide(reply.roomId);
        }
        setRoom(reply);
        setMessages(reply.messages || []);
        setReadStates(reply.readStates || []);
        noMoreHistory.current = (reply.messages || []).length < 50;
        oldestLoaded.current = reply.messages?.[0]?.createdAt || null;
        setMode(null);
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
        markReadRef.current();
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
        // Message info waits on it, then asks the server what's true.
        pick.result = handlers.current.react(message, pick.emoji);
      }),
      // An edit (someone's, or yours from here or another phone); quotes of
      // the message follow it.
      client.on('edited', ({ message }) => {
        if (message?.roomId !== roomId) return;
        setMessages((list) => {
          const next = applyEdit(list, message);
          return applyQuotedChange(next, next.find((m) => m.id === message.id) || message);
        });
      }),
      // A message's link card arrived, changed or was removed.
      client.on('preview', (event) => event.roomId === roomId && setMessages((list) => applyPreview(list, event))),
      client.on('deleted', ({ roomId: r, messageId }) => {
        if (r !== roomId) return;
        setMessages((list) =>
          applyQuotedChange(
            list.map((m) => (m.id === messageId ? { ...m, deleted: true, body: null } : m)),
            { id: messageId, deleted: true }
          )
        );
        // Replying to or editing it: not any more.
        if (modeRef.current?.message.id === messageId) setMode(null);
      }),
      // Muted or unmuted, here, in the Chats list or on another device.
      client.on('muted', ({ roomId: r, muted }) => r === roomId && setRoom((now) => (now ? { ...now, muted } : now))),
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
      // Read receipts: someone's read position moved (or is hidden: null).
      client.on('read_state', (event) => event.roomId === roomId && setReadStates((list) => applyReadState(list, event))),
      // Your receipts switched off (here or on another device): you see no
      // one's reads. Switched on, the client re-joins and `rejoined` has them.
      client.on('me', ({ user: settings }) => settings?.readReceipts === false && setReadStates([])),
      // You blocked or unblocked someone (here, chat info or their profile):
      // their read goes at once, and the server's own count of who could
      // read your message (it leaves out anyone blocked) is fetched again.
      client.on('block_changed', ({ userId, blocked }) => {
        if (blocked) setReadStates((list) => dropReadState(list, userId));
        // A DM with them: no receipts either way now (and the chat closes).
        if (blocked && roomRef.current?.kind === 'DIRECT' && roomRef.current.otherUserId === userId) {
          setRoom((r) => (r ? { ...r, audience: 0 } : r));
          return;
        }
        client
          .request('join', { roomId })
          .then((reply) => {
            if (reply.roomId !== roomId) return;
            setReadStates(reply.readStates || []);
            setRoom((r) => (r && r.roomId === reply.roomId ? { ...r, audience: reply.audience, readReceiptsFrom: reply.readReceiptsFrom } : r));
          })
          .catch(() => {});
      }),
      client.on('rejoined', (reply) => {
        if (reply.roomId !== roomId) return;
        // Back in sight or back online: anything missed is read now.
        markReadRef.current();
        setReadStates(reply.readStates || []);
        setRoom((r) => (r ? { ...r, audience: reply.audience, readReceiptsFrom: reply.readReceiptsFrom, muted: reply.muted ?? r.muted } : r));
        // Merge anything missed while offline, keep unsent messages.
        setMessages((list) => {
          const unsent = list.filter((m) => m.status === 'pending' || m.status === 'failed');
          const seen = new Set(reply.messages.map((m) => m.clientId).filter(Boolean));
          const older = list.filter((m) => !m.status && m.createdAt < (reply.messages[0]?.createdAt || ''));
          return [...older, ...reply.messages, ...unsent.filter((m) => !seen.has(m.clientId))];
        });
      })
    ];
    // The app comes back to the front with this chat on screen.
    const appState = AppState.addEventListener('change', (next) => next === 'active' && markReadRef.current());
    // Out of sight (chat info, a profile, Message info or another tab on
    // top): out of the room on the server, so the member gets pushes. Back
    // in sight: the client re-joins, and `rejoined` merges what was missed.
    const offBlur = navigation.addListener('blur', () => {
      if (hiddenRooms.current.has(roomId)) return;
      hiddenRooms.current.add(roomId);
      client.hide(roomId);
    });
    const offFocus = navigation.addListener('focus', () => {
      if (hiddenRooms.current.delete(roomId)) client.show(roomId);
    });
    return () => {
      offs.forEach((off) => off());
      appState.remove();
      offBlur();
      offFocus();
      clearTimeout(typingTimer.current);
      // Screen closed (or on another chat): stop live updates for this room.
      client.leave(roomId, { hidden: hiddenRooms.current.delete(roomId) });
    };
  }, [client, roomId, router, refreshRooms, navigation]);

  // Marks the chat read, only while it's on screen (src/lib/chatPresence.js).
  const markRead = () => {
    const allowed = canMarkRead({ focused: focusedRef.current, appState: AppState.currentState, status: client?.status, noteDue: noteDue(chatUser) });
    if (!client || !roomId || !allowed) return;
    client
      .request('read', { roomId })
      .then(refreshRooms)
      .catch(() => {});
  };
  const markReadRef = useRef(markRead);
  markReadRef.current = markRead;

  // While this screen is visible: mark read and hide pushes for this room.
  useFocusEffect(
    useCallback(() => {
      if (!client || !roomId) return undefined;
      setActiveRoom(roomId);
      markReadRef.current();
      return () => {
        setActiveRoom(null);
        refreshRooms();
      };
    }, [client, roomId, refreshRooms])
  );

  // The page before the oldest loaded; resolves with its messages, or null
  // when there are no more or it failed (the next scroll tries again). One at
  // a time: asking again while one is on its way gets the same answer (the
  // list can ask twice before a render, which fetched the same page twice).
  const fetchOlder = () => {
    if (olderRequest.current) return olderRequest.current;
    const first = messagesRef.current[0]?.createdAt;
    const before = first && oldestLoaded.current ? (first < oldestLoaded.current ? first : oldestLoaded.current) : first || oldestLoaded.current;
    if (!client || !roomId || noMoreHistory.current || !before) return Promise.resolve(null);
    const epoch = roomEpoch.current;
    setLoadingOlder(true);
    const request = (async () => {
      try {
        const reply = await client.request('history', { roomId, before });
        // The screen has gone, or shows another chat: not for this list.
        if (!onScreen(epoch)) return null;
        if (reply.messages.length < 50) noMoreHistory.current = true;
        if (reply.messages[0]?.createdAt) oldestLoaded.current = reply.messages[0].createdAt;
        setMessages((list) => {
          const seen = new Set(list.map((m) => m.id));
          return [...reply.messages.filter((m) => !seen.has(m.id)), ...list];
        });
        return reply.messages;
      } catch {
        return null;
      } finally {
        if (olderRequest.current === request) olderRequest.current = null;
        if (onScreen(epoch)) setLoadingOlder(false);
      }
    })();
    olderRequest.current = request;
    return request;
  };
  const loadOlder = () => {
    fetchOlder();
  };

  // The message being replied to, if any (taken when it's sent).
  const replyingTo = () => (modeRef.current?.kind === 'reply' ? modeRef.current.message : undefined);
  const endReply = (message) => {
    if (message && modeRef.current?.kind === 'reply' && modeRef.current.message.id === message.id) setMode(null);
  };

  // body and mentions: the draft as trimDraft gives it.
  const post = ({ body, mentions }, kind) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    const replyToMessage = replyingTo();
    const optimistic = client.send(roomId, { body, mentions, kind, replyToMessage });
    setMessages((list) => [...list, optimistic]);
    composerRef.current?.clear();
    endReply(replyToMessage);
    setAnnounce(false);
    // Your own message is always shown, even if you'd scrolled up (M6).
    listRef.current?.scrollToOffset({ offset: 0, animated: true });
  };

  // An announcement goes to phones, so it asks first, saying to whom and
  // how many (as Messages does).
  const [checking, setChecking] = useState(false);
  const confirmAnnouncement = async (message) => {
    const { body } = message;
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
      { text: 'Send announcement', onPress: () => post(message, 'announce') }
    ]);
  };

  // Saves an edit: the same words again just leave edit mode. Refused, it
  // stays in edit mode with what was typed, and says why.
  const saveEdit = async (message, { body, mentions }) => {
    const latest = messagesRef.current.find((m) => m.id === message.id) || message;
    if (editUnchanged(latest, body) && sameMentions(latest.mentions, mentions)) {
      setMode(null);
      return;
    }
    if (!canSaveEdit(latest, body) || savingRef.current) return;
    // A ref too: a quick second tap comes before the render that disables Save.
    savingRef.current = true;
    setSaving(true);
    try {
      await client.edit(message.id, body, mentions);
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
      if (modeRef.current?.kind === 'edit' && modeRef.current.message.id === message.id) setMode(null);
    } catch (e) {
      Alert.alert('Couldn’t save your edit', editError(e));
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  const send = (message) => {
    if (!client || !roomId) return;
    if (modeRef.current?.kind === 'edit') {
      saveEdit(modeRef.current.message, message);
      return;
    }
    if (!message.body) return;
    if (announce) {
      confirmAnnouncement(message);
      return;
    }
    post(message, 'send');
  };

  // Photos go up through the website first (stored privately), then send.
  const sendPhoto = async (source) => {
    const options = { mediaTypes: ['images'], quality: 0.8, ...COMPATIBLE_PHOTOS };
    // A refused camera explains how to turn it back on (src/lib/pickImage.js).
    const asset = await launchPicker(source, options);
    if (!asset) return;
    // Who it replies to is settled now; an edit started during the upload
    // doesn't change it.
    const replyToMessage = replyingTo();
    setAttaching(true);
    try {
      const { imageUrl } = await api.uploadChatImage({
        uri: asset.uri,
        mimeType: asset.mimeType || 'image/jpeg',
        fileName: asset.fileName || 'photo.jpg'
      });
      // Whatever's been typed goes with the photo, as its caption: the draft,
      // never an edit that's open in the field (its words belong to another
      // message).
      const { body, mentions } = trimDraft(composerRef.current?.draft() || EMPTY_DRAFT);
      const optimistic = client.send(roomId, { body: body || undefined, mentions, imageUrl, replyToMessage });
      setMessages((list) => [...list, { ...optimistic, localUri: asset.uri }]);
      composerRef.current?.clear();
      endReply(replyToMessage);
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
      const replyToMessage = replyingTo();
      const optimistic = client.send(roomId, { location: { latitude, longitude, name }, replyToMessage });
      setMessages((list) => [...list, optimistic]);
      endReply(replyToMessage);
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
      // The `muted` event that follows changes the chat and the Chats list.
      await client.mute(roomId, !room.muted);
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
  // Resolves true once the server has it, false if nothing changed or it
  // was refused.
  const react = (message, picked) => {
    if (!client || !message?.id) return Promise.resolve(false);
    const latest = messagesRef.current.find((m) => m.id === message.id) || message;
    const previous = latest.reactions?.mine ?? null;
    const next = nextReaction(previous, picked);
    if (next === previous) return Promise.resolve(false);
    Haptics.selectionAsync().catch(() => {});
    changeReactions(message.id, (summary) => optimisticReaction(summary, next, summary?.mine ?? null));
    return client
      .react(message.id, next)
      .then(() => true)
      .catch((error) => {
        // Only if nothing newer has replaced the guess.
        changeReactions(message.id, (summary) => ((summary?.mine ?? null) === next ? optimisticReaction(summary, previous, next) : summary));
        Alert.alert(next === null ? 'Couldn’t remove reaction' : 'Couldn’t react', reactionError(error));
        return false;
      });
  };
  // The full picker (app/emoji-picker.js), and who reacted (app/message-info.js).
  const openEmojiPicker = (message) => {
    const latest = messagesRef.current.find((m) => m.id === message.id) || message;
    router.push({ pathname: '/emoji-picker', params: { messageId: message.id, mine: latest.reactions?.mine ?? '' } });
  };
  // Message info: for your own messages who has read it (when receipts
  // apply to it) and the reactions; for others', the reactions only.
  const openMessageInfo = (message, section) => {
    const mine = message.sender?.id === myId;
    const receipts =
      mine &&
      receiptsApply({ message, myId, readReceiptsFrom: room?.readReceiptsFrom, audience: room?.audience, receiptsOn: chatUser?.readReceipts !== false });
    router.push({
      pathname: '/message-info',
      params: {
        messageId: message.id,
        roomId: roomId || '',
        kind: room?.kind || '',
        mine: mine ? '1' : '',
        receipts: receipts ? '1' : '',
        ...(section ? { section } : null)
      }
    });
  };
  const openReactions = (message) => openMessageInfo(message, 'reactions');

  // Reply (a swipe, or the menu): the strip above the message box says to
  // whom, and the next message sent quotes it.
  const startReply = (message) => {
    if (!canReplyTo(message, room)) return;
    setMode({ kind: 'reply', message });
  };
  // Edit: the message box fills with its words (a photo's caption) until it's
  // saved or cancelled, then the draft comes back.
  const startEdit = (message) => {
    if (!canEdit(message, myId, room)) return;
    setAnnounce(false);
    setMode({ kind: 'edit', message });
  };
  // Takes the link card off your own message at once; it comes back if the
  // server says no.
  const removePreview = (message) => {
    const card = message.preview;
    setMessages((list) => applyPreview(list, { messageId: message.id, preview: null }));
    client.removePreview(message.id).catch((e) => {
      setMessages((list) => {
        const now = list.find((m) => m.id === message.id);
        return now && !now.preview ? applyPreview(list, { messageId: message.id, preview: card }) : list;
      });
      Alert.alert('Couldn’t remove the preview', removePreviewError(e));
    });
  };

  // Tapping a link card: our own nights, photos and members open in the app
  // (a night by slug is looked up to its id); everything else, and anything
  // that can't be found, opens in the browser.
  const openLink = async (message) => {
    const preview = message.preview;
    const target = linkTarget(preview, { apiUrl: API_URL });
    if (!target) return;
    // The link as parsed (linkTarget), never the preview's own string.
    const browser = () => Linking.openURL(target.url).catch(() => Alert.alert('Couldn’t open that link'));
    try {
      if (target.type === 'member') return router.push(href(`/member/${encodeURIComponent(target.id)}`));
      if (target.type === 'screen') return router.push(target.path);
      if (target.type === 'night' || target.type === 'gallery') {
        const id = await findNightId(target.slug, api);
        if (!id) return browser();
        return router.push(href(`/${target.type === 'night' ? 'event' : 'gallery'}/${encodeURIComponent(id)}`));
      }
      return browser();
    } catch {
      return browser();
    }
  };

  // Tapping a quote: the original, scrolled to and washed gold for a moment.
  // Not loaded yet, earlier messages load (up to JUMP_PAGES pages) until it
  // is. One you've blocked can't be opened.
  // It stops if the screen goes or moves to another chat while searching.
  const searching = useRef(null); // the chat (roomEpoch) being searched
  const openQuote = async (message) => {
    const quote = message.replyTo;
    const epoch = roomEpoch.current;
    if (!quote?.id || quote.blocked || !mounted.current || searching.current === epoch) return;
    if (messagesRef.current.some((m) => m.id === quote.id)) {
      setJump({ id: quote.id });
      return;
    }
    searching.current = epoch;
    try {
      for (let page = 0; page < JUMP_PAGES; page += 1) {
        const older = await fetchOlder();
        if (!onScreen(epoch)) return;
        if (!older) break;
        if (older.some((m) => m.id === quote.id)) {
          setJump({ id: quote.id });
          return;
        }
      }
      if (onScreen(epoch)) Alert.alert('Couldn’t find that message');
    } finally {
      if (searching.current === epoch) searching.current = null;
    }
  };

  // A message's actions: a native context menu on the bubble on iOS
  // (src/components/MessageMenu.ios.js), the list of choices elsewhere.
  const messageActions = (message) => {
    if (message.deleted || message.status) return [];
    const mine = message.sender?.id === myId;
    const isAdmin = Boolean(client?.user?.isAdmin);
    const options = [];
    if (canReplyTo(message, room)) options.push({ key: 'reply', label: 'Reply', icon: 'arrowshape.turn.up.left', onPress: () => startReply(message) });
    if (message.body) options.push({ key: 'copy', label: 'Copy', icon: 'doc.on.doc', onPress: () => Clipboard.setStringAsync(message.body || '') });
    if (canEdit(message, myId, room)) options.push({ key: 'edit', label: 'Edit', icon: 'pencil', onPress: () => startEdit(message) });
    if (canRemovePreview(message, myId)) {
      options.push({ key: 'remove-preview', label: 'Remove preview', icon: 'eye.slash', onPress: () => removePreview(message) });
    }
    if (mine && message.kind !== 'SYSTEM') options.push({ key: 'info', label: 'Info', icon: 'info.circle', onPress: () => openMessageInfo(message) });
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
              client.emit('block_changed', { userId: sender.id, blocked: true });
              if (isDm) close();
              else setMessages((list) => list.filter((m) => m.sender?.id !== sender.id));
              if (modeRef.current?.message.sender?.id === sender.id) setMode(null);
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
      mentions: message.mentions?.length ? message.mentions : undefined,
      imageUrl: message.imageUrl || undefined,
      location: message.location || undefined,
      replyToId: message.replyToId || undefined,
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
    openMessageInfo,
    startReply,
    openQuote,
    openLink,
    openSender: (m) => m.sender && router.push(href(`/member/${m.sender.id}`)),
    openMention: (userId) => router.push(href(`/member/${encodeURIComponent(userId)}`))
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
      onPressReactions: (m) => handlers.current.openReactions(m),
      onReply: (m) => handlers.current.startReply(m),
      onPressQuote: (m) => handlers.current.openQuote(m),
      onPressLink: (m) => handlers.current.openLink(m),
      onPressMention: (userId) => handlers.current.openMention(userId)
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

  // A jump to a quoted message, once it's among the rows: scrolled to the
  // middle and washed gold. A deleted original has no row (deleted messages
  // aren't shown), so the list goes to where it was, with no wash.
  const scrollRetries = useRef(0);
  const highlightTimer = useRef(null);
  const scrollRetryTimer = useRef(null);
  useEffect(
    () => () => {
      clearTimeout(highlightTimer.current);
      clearTimeout(scrollRetryTimer.current);
    },
    []
  );
  useEffect(() => {
    if (!jump) return;
    const target = messages.find((m) => m.id === jump.id);
    if (!target) return;
    let index = rows.findIndex((r) => r.type === 'message' && r.message.id === jump.id);
    if (index === -1) {
      // Newest first: the oldest row after it, else the newest before it.
      rows.forEach((r, i) => {
        if (r.type === 'message' && r.message.createdAt >= target.createdAt) index = i;
      });
      if (index === -1) index = rows.findIndex((r) => r.type === 'message' && r.message.createdAt < target.createdAt);
    }
    setJump(null);
    if (index === -1) return;
    scrollRetries.current = 0;
    listRef.current?.scrollToIndex({ index, viewPosition: 0.5, animated: !reduceMotion });
    if (target.deleted) return;
    clearTimeout(highlightTimer.current);
    setHighlight((h) => ({ id: target.id, n: (h?.n || 0) + 1 }));
    highlightTimer.current = setTimeout(() => setHighlight(null), HIGHLIGHT_MS + 100);
  }, [jump, rows, messages, reduceMotion]);
  // A row that hasn't been measured yet: go near it, then try again.
  const onScrollToIndexFailed = ({ index, averageItemLength }) => {
    if (scrollRetries.current >= 3) return;
    scrollRetries.current += 1;
    listRef.current?.scrollToOffset({ offset: averageItemLength * index, animated: false });
    clearTimeout(scrollRetryTimer.current);
    scrollRetryTimer.current = setTimeout(() => listRef.current?.scrollToIndex({ index, viewPosition: 0.5, animated: !reduceMotion }), 120);
  };
  // Read receipts: the line under your latest sent message, if any.
  const receipt = useMemo(() => {
    const target = room ? latestOwnMessage(messages, myId) : null;
    const result =
      target &&
      receiptLine({
        message: target,
        roomKind: room.kind,
        readStates,
        audience: room.audience,
        myId,
        readReceiptsFrom: room.readReceiptsFrom,
        receiptsOn
      });
    return result ? { messageId: target.id, text: result.text } : null;
  }, [room, messages, myId, readStates, receiptsOn]);
  const receiptKey = receipt ? `${receipt.messageId} ${receipt.text}` : '';
  const listExtra = useMemo(() => ({ fontScale, highlight, canPost: room?.canPost, receiptKey }), [fontScale, highlight, room?.canPost, receiptKey]);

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
      {/* The read receipts note, for a chat opened straight from a
          notification (in the Duo's pane, the Chats tab's own shows it). */}
      {embedded ? null : <ReadReceiptsNote />}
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
              extraData={listExtra}
              onScrollToIndexFailed={onScrollToIndexFailed}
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
                    myId={myId}
                    mine={item.message.sender?.id === myId}
                    showSender={item.showSender}
                    showName={!isDm}
                    showTime={item.showTime}
                    bubbleMax={bubbleMax}
                    canReact={Boolean(room.canPost)}
                    canReply={Boolean(room.canPost)}
                    highlighted={highlight?.id === item.message.id ? highlight.n : 0}
                    {...bubbleHandlers}
                    footer={
                      receipt?.messageId === item.message.id ? (
                        <ReceiptLine
                          text={receipt.text}
                          announcement={item.message.kind === 'ANNOUNCEMENT'}
                          onPress={() => handlers.current.openMessageInfo(item.message)}
                        />
                      ) : null
                    }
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
                client={client}
                mentionsIn={canMention(room.kind) ? roomId : null}
                draftKeys={[roomId, draftKey(params)]}
                mode={mode}
                myId={myId}
                onCancelMode={() => setMode(null)}
                saving={saving}
                announce={announce}
                canAnnounce={Boolean(client?.user?.isAdmin && room.kind !== 'DIRECT')}
                onToggleAnnounce={() => setAnnounce((a) => !a)}
                placeholder={
                  mode?.kind === 'edit'
                    ? mode.message.kind === 'IMAGE'
                      ? 'Add a caption'
                      : 'Message'
                    : announce
                      ? room.kind === 'COMMUNITY'
                        ? 'Announcement to every member…'
                        : 'Announcement to everyone going…'
                      : 'Message'
                }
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
// re-renders this, not the conversation. What's typed is a draft, { text,
// mentions } (src/lib/mentions.js). `ref` gives the chat draft(), clear() and
// blur(). The draft is kept per chat (src/lib/drafts.js); a DM started from
// New message moves its draft to the chat once it exists.
//   mentionsIn    the chat to offer people from while "@…" is typed
//                 (MentionPicker), or null where there are no mentions (DMs)
//   onSend        (the draft as trimDraft gives it) => void
//   mode          { kind: 'reply' | 'edit', message } or null. Either shows
//                 the strip above the field (ComposerStrip) and puts the
//                 cursor in the field. Editing fills the field with the
//                 message's words (a photo's caption), and Send saves the
//                 edit; the draft isn't touched, and comes back afterwards.
//                 No attachments or announcements while editing.
//   onCancelMode  the strip's cancel button
//   saving        an edit is being saved (Send waits)
function Composer({
  ref,
  client,
  mentionsIn,
  draftKeys,
  mode,
  myId,
  onCancelMode,
  saving,
  announce,
  canAnnounce,
  onToggleAnnounce,
  placeholder,
  attaching,
  onAttach,
  attachLabel,
  onSend,
  checking,
  onTyping
}) {
  const [key, fallbackKey] = draftKeys;
  const [draft, setDraftState] = useState(() => (getDraft(key).text ? getDraft(key) : getDraft(fallbackKey)));
  const draftRef = useRef(draft);
  const inputRef = useRef(null);
  // Where the cursor is, as last heard from the field, and the "@…" being
  // typed at it ({ start, query } or null).
  const selection = useRef({ start: draft.text.length, end: draft.text.length });
  const [asking, setAsking] = useState(null);
  const [focused, setFocused] = useState(false);
  // Where the cursor goes once the field shows a draft changed here.
  const [moveCaret, setMoveCaret] = useState(null);
  // The draft while an edit is in the field (null when not editing).
  const draftBeforeEdit = useRef(null);
  const editing = mode?.kind === 'edit' ? mode.message : null;
  const { text } = draft;
  // caret: null when it isn't known (then nothing is offered until it moves).
  const lookForMention = (caret) => {
    const next = mentionsIn && caret !== null ? mentionQuery(draftRef.current, caret) : null;
    setAsking((now) => (now?.start === next?.start && now?.query === next?.query ? now : next));
  };
  const show = (value, caret = null) => {
    draftRef.current = value;
    setDraftState(value);
    lookForMention(caret);
  };
  const keep = (value, caret = null) => {
    show(value, caret);
    if (draftBeforeEdit.current !== null) return; // an edit isn't a draft
    setDraft(key, value);
    if (fallbackKey && fallbackKey !== key) setDraft(fallbackKey, EMPTY_DRAFT);
  };
  // A draft changed here (a mention put in, or taken out whole) rather than
  // by the keyboard: the cursor is put where it belongs.
  const place = ({ text: words, mentions, caret }) => {
    keep({ text: words, mentions }, caret);
    selection.current = { start: caret, end: caret };
    setMoveCaret({ caret });
  };
  useLayoutEffect(() => {
    if (moveCaret) inputRef.current?.setSelection(moveCaret.caret, moveCaret.caret);
  }, [moveCaret]);
  const people = useMentionPeople({ client, roomId: mentionsIn, query: focused && asking ? asking.query : null });
  const mention = (person) => {
    const caret = asking ? asking.start + 1 + asking.query.length : null;
    const query = mentionQuery(draftRef.current, caret);
    const next = query && insertMention(draftRef.current, { start: query.start, caret }, person, MAX_BODY);
    if (next) place(next);
  };
  useEffect(() => {
    if (draftRef.current.text && !getDraft(key).text) keep(draftRef.current);
    // once, when the chat opens
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // Into edit mode: the message's words in the field, the draft put aside.
  // Out of it: the draft back.
  const editingId = editing?.id ?? null;
  useEffect(() => {
    if (editingId) {
      if (draftBeforeEdit.current === null) draftBeforeEdit.current = draftRef.current;
      show(draftOf(editing));
    } else if (draftBeforeEdit.current !== null) {
      const before = draftBeforeEdit.current;
      draftBeforeEdit.current = null;
      inputRef.current?.clear();
      show(before);
    }
    // only when the message being edited changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editingId]);
  // Replying or editing puts the cursor in the field (after the menu that
  // started it has gone).
  const modeKey = mode ? `${mode.kind}:${mode.message.id}` : null;
  useEffect(() => {
    if (!modeKey) return undefined;
    const timer = setTimeout(() => inputRef.current?.focus(), 50);
    return () => clearTimeout(timer);
  }, [modeKey]);
  useImperativeHandle(ref, () => ({
    // The draft: what's in the field, or while editing, the draft put aside
    // (never the edit's words).
    draft: () => draftBeforeEdit.current ?? draftRef.current,
    // Empties the draft. While editing, that's the draft put aside: the
    // edit stays in the field. clear() on the field as well: a multiline
    // field emptied only through `value` kept its two-line height until the
    // keyboard went away.
    clear: () => {
      if (draftBeforeEdit.current !== null) {
        draftBeforeEdit.current = EMPTY_DRAFT;
        setDraft(key, EMPTY_DRAFT);
        if (fallbackKey && fallbackKey !== key) setDraft(fallbackKey, EMPTY_DRAFT);
        return;
      }
      keep(EMPTY_DRAFT);
      inputRef.current?.clear();
    },
    blur: () => inputRef.current?.blur()
  }));
  const onChangeText = (value) => {
    const before = draftRef.current;
    const next = changeDraft(before, value, caretGuesses(selection.current, before.text, value));
    if (next.adjusted) place(next);
    else keep({ text: next.text, mentions: next.mentions }, next.caret);
    if (value && !editing) onTyping?.();
  };
  const ready = editing ? canSaveEdit(editing, text) : Boolean(text.trim());
  const onSelectionChange = (event) => {
    const { start, end } = event.nativeEvent.selection;
    selection.current = { start, end };
    // Android can say where the cursor went before it says what was typed.
    if (end > draftRef.current.text.length) return;
    lookForMention(start === end ? start : null);
  };
  return (
    <>
      <MentionPicker people={people} onPick={mention} />
      <Glass style={styles.composer} interactive>
        {mode ? <ComposerStrip mode={mode} myId={myId} onCancel={onCancelMode} /> : null}
        <View style={styles.composerRow}>
          {editing ? null : (
            <Pressable
              onPress={onAttach}
              disabled={attaching || announce}
              style={styles.attachButton}
              accessibilityRole="button"
              accessibilityLabel={attachLabel}
            >
              {attaching ? <ActivityIndicator color={colors.gold} /> : <Icon name="plus.circle.fill" size={24} color={colors.gold} />}
            </Pressable>
          )}
          {canAnnounce && !editing ? (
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
            onSelectionChange={onSelectionChange}
            onFocus={() => setFocused(true)}
            onBlur={() => setFocused(false)}
            multiline
            maxLength={MAX_BODY}
            accessibilityLabel={editing ? 'Edit message' : 'Message'}
          />
          <Pressable
            onPress={() => onSend(trimDraft(draftRef.current))}
            disabled={!ready || checking || saving}
            style={[styles.sendButton, !ready && styles.sendDisabled]}
            accessibilityRole="button"
            accessibilityLabel={editing ? 'Save edit' : announce ? 'Send announcement' : 'Send message'}
            accessibilityState={{ busy: Boolean(saving), disabled: !ready || checking || saving }}
          >
            {saving ? <ActivityIndicator color={colors.navy} /> : <Icon name={editing ? 'checkmark' : 'arrow.up'} size={18} color={colors.navy} />}
          </Pressable>
        </View>
      </Glass>
    </>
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
  composer: { borderRadius: radius.lg, borderCurve: 'continuous', overflow: 'hidden' },
  composerRow: { flexDirection: 'row', alignItems: 'flex-end', paddingLeft: space.md, paddingRight: 6, paddingVertical: 6, gap: space.sm },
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
