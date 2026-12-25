import { useCallback, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { AccessibilityInfo, ActivityIndicator, AppState, FlatList, Keyboard, Linking, Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { TextInput } from '../components/TextInput';
import { Alert } from '../lib/alert';
import Animated, { useReducedMotion } from 'react-native-reanimated';
import { Stack, useFocusEffect, useNavigation, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Clipboard from 'expo-clipboard';
import * as WebBrowser from 'expo-web-browser';
import * as Haptics from 'expo-haptics';
import { COMPATIBLE_PHOTOS } from '../lib/filePart';
import { launchPhotos } from '../lib/pickImage';
import { useChat } from '../context/ChatContext';
import { api } from '../lib/api';
import { API_URL } from '../config';
import { findNightId, isOwnLink, linkTarget } from '../lib/linkRoutes';
import { Avatar } from '../components/Avatar';
import { useAuth } from '../context/AuthContext';
import { setActiveRoom } from '../lib/push';
import { canMarkRead } from '../lib/chatPresence';
import { clockTime, dayDivider, firstName } from '../lib/format';
import { showActions } from '../lib/actionSheet';
import { roomTitle } from '../lib/chatNames';
import { reportHref } from '../lib/report';
import { chatScreenOptions } from '../navigation';
import { getDraft, getEdit, restoreMode, setDraft, setEdit, setMode } from '../lib/drafts';
import { MessageBubble } from '../components/MessageBubble';
import { ReactionBar } from '../components/chat/ReactionBar';
import { ComposerStrip } from '../components/chat/ComposerStrip';
import { HIGHLIGHT_MS } from '../components/chat/SwipeReply';
import { ReceiptLine } from '../components/chat/ReceiptLine';
import { noteDue, ReadReceiptsNote } from '../components/chat/ReadReceiptsNote';
import { applyEdit, applyPreview, applyQuotedChange, applyReaction, applyReadState, dropAvatar, dropReadState, optimisticReaction } from '../lib/chatMerge';
import {
  addNewer,
  addOlder,
  changeMessages,
  EMPTY_WINDOW,
  leave as leaveWindow,
  openAround,
  openLatest,
  receive,
  refresh,
  refreshAround,
  rejoin as rejoinWindow
} from '../lib/chatWindow';
import { START, countText, latestLabel, seenNow, unseen } from '../lib/chatBelow';
import { lookBelow } from '../lib/chatLook';
import { findLocation } from '../lib/findLocation';
import { canSendPhotos, PHOTOS_OFF_TEXT, PHOTOS_OFF_TITLE } from '../lib/chatPhotos';
import { plainError } from '../lib/plainError';
import { afterBlocking, isWith, withDetails } from '../lib/chatDetails';
import { dropPlace, gapFor, holdPlace, placeNow, placing as placingStep, takePlace, whereTo, windowAt } from '../lib/chatPlace';
import { createHold, footGap } from '../lib/chatHold';
import { AT_END, createFollow, grewBelow, keepPlace, newestKey } from '../lib/chatFollow';
import { askJump, LANDING_MS, jumpDone, landing, pendingJump } from '../lib/chatJump';
import { chatRows } from '../lib/chatRows';
import { useFootPadding } from '../lib/footPadding';
import { askPhotos } from '../lib/photoPreview';
import { photoSends } from '../lib/photoSends';
import { latestOwnMessage, receiptLine, receiptsApply } from '../lib/receipts';
import { nextReaction, reactionError } from '../lib/reactions';
import {
  canEdit,
  canRemovePreview,
  canReplyTo,
  canSaveEdit,
  editError,
  editUnchanged,
  firstLine,
  JUMP_PAGES,
  MAX_BODY,
  removePreviewError
} from '../lib/replies';
import { canMention, caretGuesses, changeDraft, draftOf, EMPTY_DRAFT, insertMention, mentionQuery, sameMentions, trimDraft } from '../lib/mentions';
import { useMentionPeople } from '../lib/useMentionPeople';
import { hideBlocked } from '../lib/hideBlocked';
import { MentionPicker } from '../components/chat/MentionPicker';
import { NATIVE_MESSAGE_MENU } from '../components/MessageMenu';
import { EmptyState } from '../components/EmptyState';
import { Glass } from '../components/Glass';
import { Icon } from '../components/Icon';
import { KeyboardRoom } from '../components/KeyboardRoom';
import { HEADER_MAX_SCALE, PaneHeader } from '../components/PaneHeader';
import { PaneMenu } from '../components/PaneMenu';
import { colors, DISPLAY_MAX_SCALE, radius, shadows, space, type, MAX_CONTENT_WIDTH } from '../theme';
import { CoverImage, coverOf } from '../components/night';
import { nightForRoom } from '../lib/chatNights';
import { isTonight } from '../lib/nights';
import { nightSentence } from '../lib/tonight';
import { openDirections, useTabHref } from '../lib/useNightActions';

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

const MAX_PHOTOS = 10; // sent at once
const FOLD_MS = 4000; // for how long after a fold the list can still move by itself

// Where a view is in the window, or null if it isn't drawn (or doesn't say).
const placeInWindow = (view) =>
  new Promise((resolve) => {
    if (!view) return resolve(null);
    setTimeout(() => resolve(null), LANDING_MS);
    return view.measureInWindow((x, y, width, height) => resolve({ top: y, height }));
  });
// Keeps a row's view in `views` (a ref holding a Map) while it's drawn.
const rowRef = (views, id) => (view) => {
  views.current.set(id, view);
  return () => {
    if (views.current.get(id) === view) views.current.delete(id);
  };
};
// Drafts are kept per chat (src/lib/drafts.js).
const draftKey = (params) => (params.roomId && params.roomId !== 'new' ? params.roomId : `${params.userId || ''}:${params.eventId || ''}`);

// A conversation. Opened as /chat/<roomId>, /chat/new?eventId=<id> for an
// event's chat, or /chat/new?userId=<id> for a DM (app/chat/[roomId].js), or
// `embedded` in the Chats tab's detail pane when the iPhone Duo is unfolded;
// there `onClose` replaces going back and `onOpenRoom(id)` opening another chat.
// `moving` (a ref) is true when it goes because the iPhone is being folded or
// unfolded: its place is left for the copy on the other side (chatPlace.js).
export function ChatRoom({ params, embedded = false, moving, onClose, onOpenRoom }) {
  const router = useRouter();
  // Profiles and other chats open inside the tab this chat is in (N10).
  const href = useTabHref();
  const insets = useSafeAreaInsets();
  const { client, status, refreshRooms, readRoom, configured, rooms, user: chatUser } = useChat();
  const { user } = useAuth();
  const [room, setRoom] = useState(null); // joined reply
  // Where the others have read up to (newest first): the joined reply's,
  // then live `read_state` events. Empty while your receipts are off.
  const [readStates, setReadStates] = useState([]);
  const receiptsOn = chatUser?.readReceipts !== false;
  const roomRef = useRef(room);
  roomRef.current = room;
  // The part of the chat that's loaded (src/lib/chatWindow.js). The refs are
  // the latest, for handlers that outlive a render and requests in a row.
  const [win, setWin] = useState(EMPTY_WINDOW);
  const winRef = useRef(win);
  const { messages } = win; // oldest -> newest
  const messagesRef = useRef(messages);
  // The pages of older and newer messages being fetched, if any: refs, as
  // the list can ask twice before a render, and a jump to a quote on an
  // older server asks for several pages in a row.
  const olderRequest = useRef(null);
  const newerRequest = useRef(null);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [loadingNewer, setLoadingNewer] = useState(false);
  // Whether the list keeps to its foot (src/lib/chatFollow.js).
  const [sticks, setSticks] = useState(true);
  const [follow] = useState(() =>
    createFollow({
      scrollToFoot: () => scrollToFootRef.current(),
      onSticks: setSticks,
      onSettled: () => lookRef.current()
    })
  );
  // Once a jump has landed, only the member moves the list (src/lib/chatHold.js).
  const [hold] = useState(() =>
    createHold({
      measure: (id) => measureRowRef.current(id),
      scrollTo: (id, gap) => scrollRowToRef.current(id, gap),
      onSettled: () => settledRef.current()
    })
  );
  const updateWindow = useCallback((change) => {
    const before = winRef.current;
    const next = change(before);
    if (next === before) return;
    winRef.current = next;
    messagesRef.current = next.messages;
    if (grewBelow(before, next)) follow.came(newestKey(next));
    setWin(next);
    if (next.opened === before.opened) return;
    // Another part of the chat: pages on their way are for the old one.
    olderRequest.current = null;
    newerRequest.current = null;
    setLoadingOlder(false);
    setLoadingNewer(false);
  }, [follow]);
  const setMessages = useCallback((change) => updateWindow((w) => changeMessages(w, change)), [updateWindow]);
  const [error, setError] = useState(null);
  // The composer keeps its own text (typing doesn't re-render the messages).
  const composerRef = useRef(null);
  // Replying to or editing a message: { kind: 'reply' | 'edit', message }.
  // Kept per chat too (src/lib/drafts.js): folding an iPhone Duo mid-edit
  // carries on where it was.
  const [mode, setModeState] = useState(null);
  const modeRef = useRef(mode);
  modeRef.current = mode;
  const changeMode = useCallback((next) => {
    setMode(roomRef.current?.roomId, next);
    setModeState(next);
  }, []);
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  // A message just jumped to, from a quote or a search (its row is washed
  // gold for a moment): { id, n }, n counting jumps so the same one twice washes twice.
  const [highlight, setHighlight] = useState(null);
  const [jump, setJump] = useState(null); // { id } to scroll to once it's a row
  // Coming to a kept place: how many rows to draw at once, to reach it.
  const [firstRows, setFirstRows] = useState(0);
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
  // Has been in front. Until then nothing's joined: the screen may only be
  // getting ready behind a preview in the list, which might never open it.
  const [shownOnce, setShownOnce] = useState(false);
  // Chats this screen has told the client are out of sight (client.hide),
  // so the chat server doesn't count the member as in them and pushes go.
  const hiddenRooms = useRef(new Set());
  useFocusEffect(
    useCallback(() => {
      focusedRef.current = true;
      setShownOnce(true);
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
  // Finding a message to jump to, then putting the list there: a spinner
  // over the chat meanwhile ('finding', then 'placing' a list opened afresh,
  // hidden until it's there). `finding` also holds off marking it read.
  const finding = useRef(null);
  const [placing, setPlacing] = useState(null);
  // Where the list is: how far from the newest end, and how tall it is.
  const scrolled = useRef({ offset: 0, height: 0 });
  const [scrolledUp, setScrolledUp] = useState(false);
  // New messages below what's on screen, and the newest that has been on it
  // (src/lib/chatBelow.js).
  const [below, setBelow] = useState(0);
  const belowRef = useRef({ below: 0, shown: 0 });
  const seen = useRef(null);
  // The messages on screen, and the one in the middle.
  const viewable = useRef(new Set());
  const inView = useRef(null);
  const [onViewable] = useState(() => ({ viewableItems }) => {
    const shown = viewableItems.filter((v) => v.item.type === 'message');
    viewable.current = new Set(shown.map((v) => v.item.message.id));
    inView.current = shown[Math.floor(shown.length / 2)]?.item.message.id ?? null;
    lookRef.current();
  });
  // On the way back to the newest messages from a jump.
  const toNewest = useRef(false);
  const [goingToNewest, setGoingToNewest] = useState(false);
  // Which chat the screen is on: goes up whenever it joins another one (the
  // Duo's pane switches chats in place); `mounted` is false once the screen
  // has gone. Work that outlives an await (history pages, a jump to a
  // quote) checks it is still for the chat on screen.
  const roomEpoch = useRef(0);
  const mounted = useRef(false);
  const onScreen = (epoch) => mounted.current && roomEpoch.current === epoch;
  // Its place when the iPhone is folded or unfolded; left any other way,
  // there's none to come back to.
  const leavePlace = () => {
    const id = roomRef.current?.roomId;
    if (!moving?.current) return dropPlace(id || params.roomId);
    const place =
      id &&
      placeNow({
        w: winRef.current,
        seen: seen.current,
        myId,
        finding: finding.current,
        toNewest: toNewest.current,
        sticks: follow.sticks,
        offset: scrolled.current.offset,
        viewable: viewable.current,
        noted: noted.current,
        held: hold.steady
      });
    return holdPlace(id || params.roomId, place || null);
  };
  const leavePlaceRef = useRef(null);
  leavePlaceRef.current = leavePlace;
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      // Before the hold lets go: it knows the place best.
      leavePlaceRef.current();
      follow.stop();
      hold.release();
    };
  }, [follow, hold]);
  // Where the newest message on screen is, measured once the list is still:
  // there's no time to as it goes.
  const noted = useRef(null);
  const noteTimer = useRef(null);
  useEffect(() => () => clearTimeout(noteTimer.current), []);
  const notePlace = () => {
    clearTimeout(noteTimer.current);
    noteTimer.current = setTimeout(async () => {
      const id = messagesRef.current.findLast((m) => !m.status && viewable.current.has(m.id))?.id;
      if (!id || finding.current || (hold.steady && hold.settling)) return;
      const [row, list] = await Promise.all([placeInWindow(rowViews.current.get(id)), placeInWindow(listBox.current)]);
      if (mounted.current && row?.height > 0 && list?.height > 0) noted.current = { id, gap: list.top + list.height - row.top - row.height };
    }, 100);
  };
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
  const composerPadding = useFootPadding(insets.bottom);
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
    if (!client || !shownOnce) return undefined;
    let cancelled = false;
    // Another chat: earlier pages and searches are for the old one.
    roomEpoch.current += 1;
    olderRequest.current = null;
    newerRequest.current = null;
    finding.current = null;
    toNewest.current = false;
    // The old chat's requests can't clear their own spinners once it changes.
    setLoadingOlder(false);
    setLoadingNewer(false);
    setGoingToNewest(false);
    setPlacing(null);
    setScrolledUp(false);
    seen.current = null;
    belowRef.current = { below: 0, shown: 0 };
    setBelow(0);
    setJump(null);
    setFirstRows(0);
    clearTimeout(landingTimer.current);
    const target =
      params.roomId && params.roomId !== 'new' ? { roomId: params.roomId } : params.userId ? { userId: params.userId } : { eventId: params.eventId };
    client
      .join(target)
      .then((reply) => {
        // Another chat by now: this one isn't open here after all.
        if (cancelled) return client.leave(reply.roomId);
        // Folded or unfolded: where the other copy was, if not at its foot.
        const place = takePlace(reply.roomId, { byFold: embedded || params.folded === '1' });
        // With its photos that are still on their way (src/lib/photoQueue.js).
        updateWindow(() => photoSends.unsent(reply.roomId).reduce(receive, place ? windowAt(place, reply) : openLatest(EMPTY_WINDOW, reply)));
        // It opens at its newest end. After a fold, only what the other copy
        // had shown has been seen.
        seen.current = place ? place.seen : seenNow(winRef.current, START, () => true);
        if (place) goToPlaceRef.current(place, reply);
        // Out of sight before it opened (another screen pushed on top).
        if (!focusedRef.current) {
          hiddenRooms.current.add(reply.roomId);
          client.hide(reply.roomId);
          if (!client.isLive(reply.roomId)) updateWindow(leaveWindow);
        }
        setRoom(reply);
        setReadStates(reply.readStates || []);
        const allowed = (m) => (m.kind === 'edit' ? canEdit(m.message, client.user?.id, reply) : canReplyTo(m.message, reply));
        setModeState(restoreMode(reply.roomId, reply.messages, allowed));
        setError(null);
      })
      .catch((e) => !cancelled && setError(plainError(e)));
    return () => {
      cancelled = true;
    };
  }, [client, shownOnce, params.roomId, params.eventId, params.userId, params.folded, updateWindow, embedded]);

  // DMs: load the other member for the header, and whether it's you who
  // blocked them (again when that may have changed).
  useEffect(() => {
    if (room?.kind !== 'DIRECT' || !room.otherUserId) return;
    api
      .member(room.otherUserId)
      .then(({ member }) => setOther(member))
      .catch(() => {});
  }, [room?.kind, room?.otherUserId, room?.canPost]);

  useEffect(() => {
    if (!client || !roomId) return undefined;
    // A live message in its place by time, replacing its optimistic copy
    // (by clientId) or an earlier copy (by id), never shown twice. While an
    // older part of the chat is shown it waits (src/lib/chatWindow.js).
    const upsert = (incoming) => updateWindow((w) => receive(w, incoming.status ? { ...incoming, status: undefined } : incoming));
    const offs = [
      // Offline: messages can be missed until it's joined again (`rejoined`).
      client.on('status', (now) => now !== 'ready' && updateWindow(leaveWindow)),
      client.on('message', ({ message }) => {
        if (message.roomId !== roomId) return;
        upsert(message);
        setTyping(null);
      }),
      client.on('sent', ({ message }) => message.roomId === roomId && upsert(message)),
      client.on('send_failed', ({ clientId, roomId: r, message, code }) => {
        if (r !== roomId) return;
        setMessages((list) => list.map((m) => (m.clientId === clientId ? { ...m, status: 'failed' } : m)));
        Alert.alert('Message not sent', plainError({ message, code }));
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
        // Saved by the other copy of this chat as the iPhone was folded.
        if (modeRef.current?.kind === 'edit' && getEdit(roomId, message.id)?.text.trim() === (message.body || '')) changeMode(null);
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
        if (modeRef.current?.message.id === messageId) changeMode(null);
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
      // A member's profile photo was taken down.
      client.on('avatar_gone', ({ userId }) => {
        setMessages((list) => dropAvatar(list, userId));
        setReadStates((list) => dropAvatar(list, userId));
        setOther((o) => (o?.id === userId ? { ...o, avatarUrl: null } : o));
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
      // read your message (it leaves out anyone blocked) is fetched again,
      // with whether you can post.
      client.on('block_changed', ({ userId, blocked }) => {
        if (blocked) {
          setReadStates((list) => dropReadState(list, userId));
          setMessages((list) => hideBlocked(list, userId));
        }
        setOther((o) => (o?.id === userId ? { ...o, blockedByMe: blocked } : o));
        // A DM with them: no message box or receipts now.
        if (blocked && isWith(roomRef.current, userId)) {
          setRoom((r) => afterBlocking(r, userId));
          return;
        }
        // Unblocked: their messages are back too (`rejoined`). Out of sight,
        // it's joined again on coming back.
        if (!blocked && client.isLive(roomId)) {
          client.rejoin(roomId);
          return;
        }
        client
          .peek({ roomId })
          .then((reply) => {
            if (reply.roomId !== roomId) return;
            setReadStates(reply.readStates || []);
            setRoom((r) => withDetails(r, reply));
          })
          .catch(() => {});
      }),
      client.on('rejoined', (reply) => {
        if (reply.roomId !== roomId) return;
        // Merge anything missed while offline, keep unsent messages. Further
        // back in the chat, only if you were on your way to the newest.
        updateWindow((w) => {
          const next = rejoinWindow(w, reply);
          return toNewest.current && next.hasNewer ? openLatest(next, reply) : next;
        });
        refreshLoadedRef.current(reply, inView.current);
        // Back in sight or back online: anything missed is read now.
        markReadRef.current();
        checkNewerRef.current();
        setReadStates(reply.readStates || []);
        // Renamed, blocked or unblocked, closed: missed while out of sight.
        setRoom((r) => withDetails(r, reply));
      })
    ];
    // The app comes back to the front with this chat on screen.
    const appState = AppState.addEventListener('change', (next) => next === 'active' && markReadRef.current());
    // Out of sight (chat info, a profile, Message info or another tab on
    // top): out of the room on the server, so the member gets pushes. Back
    // in sight: the client re-joins, and `rejoined` merges what was missed
    // (`away`: even if another screen has the room open by then).
    const offBlur = navigation.addListener('blur', () => {
      if (hiddenRooms.current.has(roomId)) return;
      hiddenRooms.current.add(roomId);
      client.hide(roomId);
      if (!client.isLive(roomId)) updateWindow(leaveWindow);
    });
    const offFocus = navigation.addListener('focus', () => {
      if (hiddenRooms.current.delete(roomId)) client.show(roomId, { missed: winRef.current.away });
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
  }, [client, roomId, router, refreshRooms, navigation, setMessages, updateWindow, changeMode]);

  // Marks the chat read, only while it's on screen (src/lib/chatPresence.js)
  // with its newest messages: not further back after a jump, or on the way
  // there, or with new ones still below, as those haven't been shown.
  const markRead = () => {
    if (winRef.current.hasNewer || finding.current || pendingJump(roomId)) return;
    if (unseen(winRef.current, seen.current, myId)) return;
    const allowed = canMarkRead({ focused: focusedRef.current, appState: AppState.currentState, status: client?.status, noteDue: noteDue(chatUser) });
    if (!client || !roomId || !allowed) return;
    readRoom(roomId).catch(() => {});
  };
  const markReadRef = useRef(markRead);
  markReadRef.current = markRead;

  // While this screen is visible: mark read and hide pushes for this room.
  useFocusEffect(
    useCallback(() => {
      if (!client || !roomId) return undefined;
      setActiveRoom(roomId);
      markReadRef.current();
      // Back from the search with a message to go to.
      const wanted = pendingJump(roomId);
      if (wanted) openMessageRef.current(wanted);
      return () => {
        setActiveRoom(null);
        refreshRooms();
      };
    }, [client, roomId, refreshRooms])
  );

  // Once the newest messages are reached (again), they're read. On the way
  // there, a page already being fetched may have got to them first.
  useEffect(() => {
    if (win.hasNewer) return;
    markReadRef.current();
    if (!toNewest.current) return;
    endToNewest();
    listRef.current?.scrollToOffset({ offset: 0, animated: false });
  }, [win.hasNewer]);

  // One page before or after what's loaded; resolves with its messages, or
  // null when there are no more or it failed (the next scroll tries again).
  // One at a time: asking again while one is on its way gets the same answer
  // (the list can ask twice before a render, which fetched a page twice).
  const fetchPage = (request, setLoading, ask, add) => {
    if (request.current) return request.current;
    if (!client || !roomId || !ask) return Promise.resolve(null);
    const epoch = roomEpoch.current;
    const { breaks } = winRef.current;
    setLoading(true);
    const page = (async () => {
      try {
        const reply = await client.request('history', { roomId, ...ask });
        // The screen has gone, or shows another chat: not for this list.
        if (!onScreen(epoch) || request.current !== page) return null;
        updateWindow((w) => add(w, reply, breaks));
        return reply.messages;
      } catch {
        return null;
      } finally {
        if (request.current === page) {
          request.current = null;
          if (onScreen(epoch)) setLoading(false);
        }
      }
    })();
    request.current = page;
    return page;
  };
  const fetchOlder = () => {
    const { oldest, hasOlder } = winRef.current;
    const ask = hasOlder && oldest ? { before: oldest.createdAt, beforeId: oldest.id } : null;
    return fetchPage(olderRequest, setLoadingOlder, ask, (w, reply) => addOlder(w, reply, oldest));
  };
  const fetchNewer = () => {
    const { newest, hasNewer } = winRef.current;
    const ask = hasNewer && newest ? { after: newest.createdAt, afterId: newest.id } : null;
    return fetchPage(newerRequest, setLoadingNewer, ask, (w, reply, breaks) => addNewer(w, reply, newest, breaks));
  };
  const loadOlder = () => {
    if (!finding.current) fetchOlder();
  };
  // Near the newest end of an older part of the chat: more. Not while out of
  // the room (it's joined again first), and again a moment after each page,
  // once the list has settled with it.
  const newerTimer = useRef(null);
  useEffect(() => () => clearTimeout(newerTimer.current), []);
  const checkNewer = async () => {
    const { hasNewer, away } = winRef.current;
    const { offset, height } = scrolled.current;
    if (!hasNewer || away || finding.current || toNewest.current || offset > Math.max(height, 400)) return;
    const page = await fetchNewer();
    if (!page || !mounted.current) return;
    clearTimeout(newerTimer.current);
    newerTimer.current = setTimeout(() => checkNewerRef.current(), 150);
  };
  const checkNewerRef = useRef(checkNewer);
  checkNewerRef.current = checkNewer;
  const onScroll = ({ nativeEvent: { contentOffset, layoutMeasurement } }) => {
    scrolled.current = { offset: contentOffset.y, height: layoutMeasurement.height };
    follow.scrolled(contentOffset.y, { live: isLive() });
    hold.scrolled();
    setScrolledUp(contentOffset.y > layoutMeasurement.height * 1.5);
    look();
    notePlace();
    checkNewer();
  };
  // At the newest end, a new message scrolls in when you're there. Further
  // back that would carry you along with each page that loads, so it's off,
  // until the list has settled at the newest (at once in a new list, below).
  const [following, setFollowing] = useState(true);
  useEffect(() => {
    if (win.hasNewer) {
      setFollowing(false);
      return undefined;
    }
    const timer = setTimeout(() => setFollowing(true), 400);
    return () => clearTimeout(timer);
  }, [win.hasNewer]);
  // How many new messages are below the part on screen. Once they've all been
  // on it, the chat's read (src/lib/chatLook.js). Looked at as it's scrolled,
  // as messages come, and once the list has settled.
  const look = () => {
    if (!seen.current || finding.current || pendingJump(roomRef.current?.roomId)) return;
    const { offset } = scrolled.current;
    const { coming, sticks: keeps } = follow;
    // Just put back after a fold: what the list says may be from before that.
    const unsure = coming || Boolean(hold.steady);
    const now = lookBelow({ ...belowRef.current, w: winRef.current, seen: seen.current, myId, following, coming: unsure, sticks: keeps, offset, viewable: viewable.current });
    seen.current = now.seen;
    belowRef.current = now;
    setBelow(now.shown);
    if (now.read) markReadRef.current();
  };
  const lookRef = useRef(look);
  lookRef.current = look;

  // The list shows the newest messages, and isn't on its way to another.
  const isLive = () => following && !winRef.current.hasNewer && !finding.current && !(hold.steady && hold.settling);
  const scrollToFootRef = useRef(null);
  scrollToFootRef.current = () => listRef.current?.scrollToOffset({ offset: 0, animated: !reduceMotion });

  // To the newest messages: by scrolling, or from an older part of the chat,
  // where they're loaded first. Offline, it happens on reconnecting
  // (`rejoined`), with whatever's been sent meanwhile.
  const goToNewest = async () => {
    // A jump still on its way isn't wanted any more.
    hold.release();
    clearTimeout(landingTimer.current);
    if (finding.current) jumpDone(finding.current.id);
    finding.current = null;
    setPlacing(null);
    if (!winRef.current.hasNewer) {
      follow.toFoot();
      return;
    }
    if (toNewest.current || !client || !roomId) return;
    const epoch = roomEpoch.current;
    const { breaks } = winRef.current;
    toNewest.current = true;
    setGoingToNewest(true);
    if (client.status !== 'ready') return;
    try {
      const reply = await client.request('history', { roomId });
      if (!onScreen(epoch) || !toNewest.current) return;
      updateWindow((w) => (w.hasNewer ? openLatest(w, reply, breaks) : w));
    } catch (e) {
      // Offline: `rejoined` does it. Otherwise the button's there to try again.
      if (e.code !== 'disconnected' && onScreen(epoch)) endToNewest();
    }
  };
  // What you've just sent is always shown, even if you'd scrolled up (M6).
  const showSent = () => goToNewest();
  const endToNewest = () => {
    toNewest.current = false;
    setGoingToNewest(false);
  };
  // There (the list was opened afresh, at its newest end).
  useEffect(() => {
    scrolled.current = { ...scrolled.current, offset: 0 };
    viewable.current = new Set();
    follow.opened({ leaving: Boolean(finding.current) });
    // Nothing to settle among: it's as it should be from the start.
    if (!winRef.current.hasNewer) setFollowing(true);
    setScrolledUp(false);
    if (toNewest.current) {
      endToNewest();
      checkNewerRef.current();
    }
    // endToNewest only sets state
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [win.opened]);
  useEffect(() => lookRef.current(), [win]);
  useEffect(() => {
    follow.scrolled(scrolled.current.offset, { live: following && !winRef.current.hasNewer && !finding.current });
    lookRef.current();
  }, [follow, following]);

  // The message being replied to, if any (taken when it's sent).
  const replyingTo = () => (modeRef.current?.kind === 'reply' ? modeRef.current.message : undefined);
  const endReply = (message) => {
    if (message && modeRef.current?.kind === 'reply' && modeRef.current.message.id === message.id) changeMode(null);
  };

  // body and mentions: the draft as trimDraft gives it.
  const post = ({ body, mentions }, kind) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    const replyToMessage = replyingTo();
    const optimistic = client.send(roomId, { body, mentions, kind, replyToMessage });
    updateWindow((w) => receive(w, optimistic));
    composerRef.current?.clear();
    endReply(replyToMessage);
    setAnnounce(false);
    showSent();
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
      changeMode(null);
      return;
    }
    if (!canSaveEdit(latest, body) || savingRef.current) return;
    // A ref too: a quick second tap comes before the render that disables Save.
    savingRef.current = true;
    setSaving(true);
    try {
      await client.edit(message.id, body, mentions);
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
      if (modeRef.current?.kind === 'edit' && modeRef.current.message.id === message.id) changeMode(null);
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

  // Photos, up to ten at once, are looked over with one caption
  // (app/send-photos.js), then shown here while they upload
  // (src/lib/photoQueue.js; the `listen` effect below).
  const sendPhoto = async (source) => {
    const options = {
      mediaTypes: ['images'],
      quality: 0.8,
      exif: false,
      ...(source === 'library' ? { allowsMultipleSelection: true, orderedSelection: true, selectionLimit: MAX_PHOTOS } : {}),
      ...COMPATIBLE_PHOTOS
    };
    // A refused camera explains how to turn it back on (src/lib/pickImage.js).
    const picked = await launchPhotos(source, options);
    if (!picked) return;
    // Whatever's been typed starts as the caption: the draft, never an edit
    // that's open in the field (its words belong to another message).
    const draft = composerRef.current?.draft() || EMPTY_DRAFT;
    const answer = await askPhotos(router, { assets: picked.slice(0, MAX_PHOTOS), draft, to: isDm ? other?.name || title : title });
    if (!answer) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    photoSends.add(roomId, answer.assets, { body: answer.body, mentions: answer.mentions, replyToMessage: replyingTo() });
  };

  // This chat's photos on their way, whichever copy of it (an iPhone Duo's
  // pane, or the pushed screen) they were picked in.
  const onPhotos = ({ type: what, roomId: r, clientId, message, last, error: problem }) => {
    if (r !== roomId) return;
    if (what === 'added') {
      updateWindow((w) => receive(w, message));
      if (!last) return;
      // The words went with them, and the reply.
      setDraft(roomId, EMPTY_DRAFT);
      composerRef.current?.clear();
      if (modeRef.current?.kind === 'reply') changeMode(null);
      showSent();
    } else if (what === 'changed') updateWindow((w) => receive(w, message));
    else if (what === 'removed') setMessages((list) => list.filter((m) => m.clientId !== clientId));
    else if (what === 'problem') Alert.alert('Couldn’t send the photo', plainError(problem));
  };
  const onPhotosRef = useRef(onPhotos);
  onPhotosRef.current = onPhotos;
  useEffect(() => photoSends.listen((event) => onPhotosRef.current(event)), []);

  const sendLocation = async () => {
    setAttaching(true);
    try {
      const location = await findLocation();
      if (!location) return;
      const confirmed = await new Promise((resolve) =>
        Alert.alert('Share your location?', location.name || 'Your current location', [
          { text: 'Cancel', style: 'cancel', onPress: () => resolve(false) },
          { text: 'Share', onPress: () => resolve(true) }
        ])
      );
      if (!confirmed) return;
      const replyToMessage = replyingTo();
      const optimistic = client.send(roomId, { location, replyToMessage });
      updateWindow((w) => receive(w, optimistic));
      showSent();
      endReply(replyToMessage);
    } finally {
      setAttaching(false);
    }
  };

  const attach = () => {
    const photos = canSendPhotos(room?.kind);
    const aboutPhotos = () => Alert.alert(PHOTOS_OFF_TITLE, PHOTOS_OFF_TEXT, [{ text: 'Got it' }]);
    // A private group has nothing else to pick from.
    if (room?.kind === 'GROUP') return aboutPhotos();
    const actions = [
      ...(photos
        ? [
            { label: 'Photo library', icon: 'photo.on.rectangle', run: () => sendPhoto('library') },
            { label: 'Take photo', icon: 'camera', run: () => sendPhoto('camera') }
          ]
        : [{ label: 'Photos', icon: 'photo.on.rectangle', run: aboutPhotos }]),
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
      Alert.alert('Couldn’t change notifications', plainError(e));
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
    changeMode({ kind: 'reply', message });
  };
  // Edit: the message box fills with its words (a photo's caption) until it's
  // saved or cancelled, then the draft comes back.
  const startEdit = (message) => {
    if (!canEdit(message, myId, room)) return;
    setAnnounce(false);
    changeMode({ kind: 'edit', message });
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
    const outside = () => Linking.openURL(target.url).catch(() => Alert.alert('Couldn’t open that link'));
    // A page of ours that the app has no screen for opens over the chat, so a
    // link to the club never throws you out of its app.
    const browser = () =>
      isOwnLink(target.url, API_URL)
        ? WebBrowser.openBrowserAsync(target.url, { toolbarColor: colors.navy, controlsColor: colors.gold }).catch(outside)
        : outside();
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

  // Opens the chat at a message (a quote's original, or a search result):
  // scrolled to and washed gold for a moment. Not loaded, the messages around
  // it are; a server too old for that gets earlier pages until it's there (up
  // to JUMP_PAGES). It stops if the screen goes, moves to another chat, or
  // another message is asked for meanwhile.
  const openMessage = async (id) => {
    const epoch = roomEpoch.current;
    if (!mounted.current || !client || !roomId || finding.current?.id === id) return;
    endToNewest();
    clearTimeout(landingTimer.current);
    // The list isn't wanted at its foot either, or where it last landed.
    follow.leave();
    hold.release();
    if (finding.current) jumpDone(finding.current.id);
    const mine = { id };
    finding.current = mine;
    noted.current = null; // where it was: no place to be held to after this
    const current = () => onScreen(epoch) && finding.current === mine;
    if (messagesRef.current.some((m) => m.id === id)) {
      setJump({ id });
      return;
    }
    const { breaks, opened } = winRef.current;
    setPlacing('finding');
    let failure = null;
    try {
      if (client.canSearch) {
        const reply = await client.request('history', { roomId, around: id });
        if (!current()) return;
        updateWindow((w) => openAround(w, reply, breaks));
      } else {
        for (let page = 0; page < JUMP_PAGES && !messagesRef.current.some((m) => m.id === id); page += 1) {
          if (!(await fetchOlder())) break;
          if (!current()) return;
        }
      }
    } catch (e) {
      failure = e;
    }
    if (!current()) return;
    if (messagesRef.current.some((m) => m.id === id)) {
      // A list opened afresh goes straight there, out of sight until it has.
      const straight = winRef.current.opened !== opened;
      setPlacing(straight ? 'placing' : null);
      setJump({ id, straight });
      return;
    }
    endJump(id);
    if (!focusedRef.current) return;
    if (failure && failure.code !== 'not_found') Alert.alert('Couldn’t open that message', failure.code === 'rate_limited' ? 'Try again in a moment.' : 'Check your connection, then try again.');
    else Alert.alert('Couldn’t find that message');
  };
  const openMessageRef = useRef(openMessage);
  openMessageRef.current = openMessage;
  // Joined again: what's loaded further back may have been edited or deleted
  // meanwhile. `near` is the message to look around.
  const refreshLoaded = (reply, near) => {
    const around = client.canSearch ? refreshAround(winRef.current, reply, near) : null;
    if (!around) return;
    const epoch = roomEpoch.current;
    const asked = winRef.current.messages;
    client
      .request('history', { roomId: reply.roomId, around })
      .then((page) => onScreen(epoch) && updateWindow((w) => refresh(w, page, asked)))
      .catch(() => {});
  };
  const refreshLoadedRef = useRef(refreshLoaded);
  refreshLoadedRef.current = refreshLoaded;
  // Just opened by a fold: back to where the other copy was, out of sight
  // until it's there. As on the way to any message, nothing's read meanwhile.
  const goToPlace = (place, reply) => {
    foldedAt.current = Date.now();
    refreshLoaded(reply, place.id);
    const to = whereTo(place, pendingJump(reply.roomId));
    // To a message: that jump starts by itself once the chat's in front (the
    // focus effect above). Nothing's hidden or `finding` until it does, and a
    // second jump here would undo it.
    if (to?.jump) {
      askJump({ roomId: reply.roomId, messageId: to.jump });
      return;
    }
    const index = to ? winRef.current.messages.findIndex((m) => m.id === place.id) : -1;
    if (index === -1) return;
    finding.current = { id: place.id, place };
    setFirstRows(Math.min(winRef.current.messages.length - index + 10, 60));
    setPlacing('placing');
    setJump({ id: place.id, straight: true, place });
  };
  const goToPlaceRef = useRef(goToPlace);
  goToPlaceRef.current = goToPlace;
  // Got there, or can't.
  const endJump = (id) => {
    finding.current = null;
    setPlacing(null);
    jumpDone(id);
    follow.scrolled(scrolled.current.offset, { live: isLive() });
    lookRef.current();
    markReadRef.current();
    // However it ended, where it is now: none was noted on the way.
    notePlace();
  };
  // One you've blocked can't be opened.
  const openQuote = (message) => {
    const quote = message.replyTo;
    if (quote?.id && !quote.blocked) openMessage(quote.id);
  };

  // A message's actions: a native context menu on the bubble on iOS
  // (src/components/MessageMenu.ios.js), the list of choices elsewhere.
  const messageActions = (message) => {
    if (message.deleted) return [];
    // Not sent yet: only a photo that failed has any (src/lib/photoQueue.js).
    if (message.status) {
      if (!photoSends.failed(message.clientId)) return [];
      return [
        { key: 'retry', label: 'Try again', icon: 'arrow.clockwise', onPress: () => retry(message) },
        { key: 'delete', label: 'Delete', icon: 'trash', destructive: true, onPress: () => photoSends.cancel(message.clientId) }
      ];
    }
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
      // Android gives a field that still has the cursor its keyboard back
      // when the sheet closes, over whatever was picked (F10). Reply and Edit
      // put the cursor back themselves.
      if (process.env.EXPO_OS === 'android') composerRef.current?.blur();
      showActions({
        title: message.status ? 'Photo not sent' : mine ? 'Your message' : message.sender?.name ? `Message from ${message.sender.name}` : 'Message',
        // Android's sheet can cover the message it's about, so it says which.
        message: process.env.EXPO_OS === 'android' ? firstLine(message).slice(0, 120) || undefined : undefined,
        items,
        header
      });
    }
  };

  // Group chats with many members: messages are reported one by one.
  const explainReporting = () =>
    Alert.alert('Report a message', 'Press and hold the message, then choose Report this message. We aim to look at every report within 24 hours, and always within 48.');

  // A reason first (app/report.js), then the chat server's report request.
  const report = (message) => router.push(reportHref({ kind: 'message', targetId: message.id, ...(message.imageUrl && { what: 'this photo', hides: true }) }));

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
              if (modeRef.current?.message.sender?.id === sender.id) changeMode(null);
            })
            .catch((e) => Alert.alert('Couldn’t block', plainError(e)))
      }
    ]);

  const unblock = (member) =>
    client
      .request('unblock', { userId: member.id })
      .then(() => client.emit('block_changed', { userId: member.id, blocked: false }))
      .catch((e) => Alert.alert('Couldn’t unblock', plainError(e)));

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
            .catch((e) => Alert.alert('Couldn’t delete', plainError(e)))
      }
    ]);
  };

  // Sends it again as it was: a photo with its photo, an announcement as one.
  const retry = (message) => {
    if (photoSends.retry(message.clientId)) return;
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

  // A tap on one that wasn't sent: a photo can be deleted instead.
  const pressFailed = (message) => (photoSends.failed(message.clientId) ? showMessageActions(message) : retry(message));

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

  // To another screen, from a tap in the list: the keyboard goes first, as
  // Android would leave it up over that screen.
  const leaving =
    (open) =>
    (...args) => {
      Keyboard.dismiss();
      return open(...args);
    };
  // One set of bubble handlers for the whole list, so the memoised bubbles
  // don't re-render whenever this screen does (they take the message back).
  const handlers = useRef({});
  handlers.current = {
    messageActions,
    showMessageActions,
    pressFailed,
    openPhoto: leaving(openPhoto),
    react,
    openEmojiPicker: leaving(openEmojiPicker),
    openReactions: leaving(openReactions),
    openMessageInfo: leaving(openMessageInfo),
    startReply,
    openQuote,
    openLink: leaving(openLink),
    openSender: leaving((m) => m.sender && router.push(href(`/member/${m.sender.id}`))),
    openMention: leaving((userId) => router.push(href(`/member/${encodeURIComponent(userId)}`)))
  };
  const bubbleHandlers = useMemo(
    () => ({
      getActions: NATIVE_MESSAGE_MENU ? (m) => handlers.current.messageActions(m) : undefined,
      onLongPress: (m) => handlers.current.showMessageActions(m),
      onPressSender: (m) => handlers.current.openSender(m),
      onPressFailed: (m) => handlers.current.pressFailed(m),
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

  // Newest first for the inverted list (src/lib/chatRows.js).
  const rows = useMemo(() => chatRows(messages), [messages]);

  // A jump, once its message is among the rows: scrolled to the middle and
  // washed gold (not one that's been deleted).
  const rowsRef = useRef(rows);
  rowsRef.current = rows;
  const rowOf = (target) => rowsRef.current.findIndex((r) => r.type === 'message' && r.message.id === target.id);
  const highlightTimer = useRef(null);
  const landingTimer = useRef(null);
  const listBox = useRef(null);
  const rowViews = useRef(new Map()); // message id -> its row, for where it is
  useEffect(
    () => () => {
      clearTimeout(highlightTimer.current);
      clearTimeout(landingTimer.current);
    },
    []
  );
  // A row that hasn't been measured yet: go near it (goToMessage tries again).
  const onScrollToIndexFailed = ({ index, averageItemLength }) => {
    if (averageItemLength) listRef.current?.scrollToOffset({ offset: averageItemLength * index, animated: false });
  };
  // Until it's there, or can't be (landing, src/lib/chatJump.js). Its place is
  // looked up again each time, as messages may have come in meanwhile.
  const measureRow = async (id) => {
    const [row, list] = await Promise.all([placeInWindow(rowViews.current.get(id)), placeInWindow(listBox.current)]);
    return { row, list };
  };
  // The rows at the list's ends.
  const measureEnds = async () => {
    const at = (m) => (m ? placeInWindow(rowViews.current.get(m.id)) : null);
    const [newest, oldest] = await Promise.all([at(messagesRef.current.at(-1)), at(messagesRef.current[0])]);
    return { newest, oldest };
  };
  const measureRowRef = useRef(null);
  measureRowRef.current = measureRow;
  // The message's foot `gap` above the list's (the list is upside down: its
  // start is the foot of the screen).
  const scrollRowTo = (id, gap) => {
    const index = rowOf({ id });
    if (index !== -1) listRef.current?.scrollToIndex({ index, viewPosition: 0, viewOffset: gap, animated: false });
    return index !== -1;
  };
  const scrollRowToRef = useRef(null);
  scrollRowToRef.current = scrollRowTo;
  // Folded or unfolded a moment ago: the list can still move by itself.
  const foldedAt = useRef(0);
  const justFolded = () => Date.now() - foldedAt.current < FOLD_MS;
  // At its foot, the list follows new messages instead.
  const keepHere = (id, at) => !follow.sticks && hold.hold(id, footGap(at));
  const onListChanged = () => (follow.sticks && !hold.steady ? hold.release() : hold.changed());
  // This copy stays through a fold (another screen's on top, or it has no
  // pane to go to): its rows are other heights now.
  const widthRef = useRef(null);
  const onListLayout = ({ nativeEvent: { layout } }) => {
    const resized = widthRef.current !== null && Math.abs(widthRef.current - layout.width) > 1;
    widthRef.current = layout.width;
    setListWidth(layout.width);
    if (resized && !finding.current && !hold.steady && !follow.sticks && noted.current) {
      foldedAt.current = Date.now();
      hold.hold(noted.current.id, noted.current.gap, { steady: true });
    }
    notePlace();
    onListChanged();
  };
  // Put back after a fold, and still. With the newest message really on screen
  // (measured: the list's own word may be old), it's an ordinary list again.
  const settledRef = useRef(null);
  settledRef.current = async () => {
    const held = hold.steady;
    const newest = messagesRef.current.findLast((m) => !m.status);
    if (!held || !newest || winRef.current.hasNewer) return;
    const gap = footGap(await measureRow(newest.id));
    if (!mounted.current || gap === null || gap < 0 || hold.steady?.id !== held.id || hold.settling) return;
    scrolled.current = { ...scrolled.current, offset: 0 };
    hold.release();
    follow.scrolled(0, { live: isLive() });
    look();
  };
  // `place`: back to where it was after a fold (chatPlace.js), not a jump.
  const goToMessage = (target, { animated, place }) => {
    const mine = finding.current;
    const step = place ? placingStep(place.gap) : landing({ folded: justFolded() });
    let height = Infinity; // the row's, once it's known
    const scroll = (smoothly) => {
      if (place) return scrollRowTo(target.id, height === Infinity ? place.gap : gapFor(place.gap, height));
      const index = rowOf(target);
      if (index !== -1) listRef.current?.scrollToIndex({ index, viewPosition: 0.5, animated: smoothly });
      return index !== -1;
    };
    const lookAgain = () => {
      landingTimer.current = setTimeout(async () => {
        const { row, list } = await measureRow(target.id);
        const ends = place ? await measureEnds() : null;
        if (!mounted.current || finding.current !== mine) return;
        const now = step({ row, list, ...ends, shows: viewable.current.has(target.id) });
        if (row?.height > 0) ({ height } = row);
        // Never there: it's shown where it is, and still held to its place.
        if ((now === 'there' || now === 'lost') && place) placed(place);
        else if (now === 'there') arrived(target, { row, list });
        else if (now === 'lost' || (now === 'again' && !scroll(false))) lostJump(target.id);
        else lookAgain();
      }, LANDING_MS);
    };
    if (scroll(animated)) lookAgain();
    else lostJump(target.id);
  };
  // Back where it was. What it said on the way there may be all it has said
  // (Android drops some scroll events), and the foot would count as read.
  const placed = (place) => {
    const { offset } = scrolled.current;
    if (offset <= AT_END) scrolled.current = { ...scrolled.current, offset: place.offset };
    const from = messagesRef.current.findIndex((m) => m.id === place.id);
    const below = new Set(messagesRef.current.slice(from + 1).map((m) => m.id));
    viewable.current = new Set([...viewable.current].filter((id) => !below.has(id)));
    noted.current = { id: place.id, gap: place.gap };
    // Before the jump ends: that looks at what's on screen.
    hold.hold(place.id, place.gap, { steady: true });
    endJump(place.id);
    clearTimeout(newerTimer.current);
    newerTimer.current = setTimeout(() => checkNewerRef.current(), 600);
  };
  const lostJump = (id) => {
    const quiet = Boolean(finding.current?.place);
    endJump(id);
    if (quiet) return;
    // Not over another screen opened meanwhile.
    if (focusedRef.current) Alert.alert('Couldn’t open that message', 'Try again in a moment.');
  };
  // Scrolled by hand on the way: it's theirs from here.
  const onDrag = () => {
    follow.touched(true);
    hold.release();
    if (!finding.current || placing) return;
    clearTimeout(landingTimer.current);
    endJump(finding.current.id);
  };
  // One already on the list as a place or a jump landed: theirs too.
  const onDragEnd = (event) => {
    const held = hold.holding;
    hold.release();
    follow.touched(false);
    if (held) onScroll(event);
  };
  const onScrollDone = (event) => {
    follow.touched(false); // the drag's own end can go missing
    onScroll(event);
  };
  const arrived = (target, at) => {
    // After a fold, before the jump ends, as for a place (`placed`).
    const folded = justFolded();
    // If the screen turns before the list has moved again, it's held to this.
    const gap = footGap(at);
    noted.current = gap === null ? null : { id: target.id, gap };
    if (folded) hold.hold(target.id, gap, { steady: true });
    endJump(target.id);
    if (!folded) keepHere(target.id, at);
    // A screen reader says what was found.
    AccessibilityInfo.announceForAccessibility(target.deleted ? 'That message was deleted' : `${target.sender?.name || 'Message'}: ${firstLine(target)}`);
    // Let the scroll settle before looking for more to load.
    clearTimeout(newerTimer.current);
    newerTimer.current = setTimeout(() => checkNewerRef.current(), 600);
    if (target.deleted) return;
    clearTimeout(highlightTimer.current);
    setHighlight((h) => ({ id: target.id, n: (h?.n || 0) + 1 }));
    highlightTimer.current = setTimeout(() => setHighlight(null), HIGHLIGHT_MS + 100);
  };
  useEffect(() => {
    if (!jump) return;
    const target = messages.find((m) => m.id === jump.id);
    setJump(null);
    if (!target) {
      lostJump(jump.id);
      return;
    }
    clearTimeout(landingTimer.current);
    goToMessage(target, { animated: !reduceMotion && !jump.straight, place: jump.place });
    // only for a new jump: it reads the latest rows itself
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [jump]);
  // Read receipts: the line under your latest sent message, if any.
  const receipt = useMemo(() => {
    // Not further back in the chat: your latest there isn't your latest.
    const target = room && !win.hasNewer ? latestOwnMessage(messages, myId) : null;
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
  }, [room, messages, win.hasNewer, myId, readStates, receiptsOn]);
  const receiptKey = receipt ? `${receipt.messageId} ${receipt.text}` : '';
  const listExtra = useMemo(() => ({ fontScale, highlight, canPost: room?.canPost, receiptKey }), [fontScale, highlight, room?.canPost, receiptKey]);

  const isDm = room?.kind === 'DIRECT';
  const isGroup = room?.kind === 'GROUP';
  // Not when they've blocked you: that's never said.
  const youBlocked = Boolean(isDm && !room.canPost && other?.blockedByMe);

  // Group, community and event chats: who's in it, and (for its admins) settings.
  const openInfo = () => router.push(`/chat-info?roomId=${encodeURIComponent(roomId)}`);
  // Until it's joined, the name the list has for it.
  const listed = room ? null : rooms?.find((r) => r.id === params.roomId);
  const title = isDm ? other?.name || 'Message' : room || listed ? roomTitle(room || listed) : 'Chat';
  const openSearch = () => router.push({ pathname: '/chat-search', params: { roomId } });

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
        client?.canSearch ? { key: 'search', label: 'Search', icon: 'magnifyingglass', onPress: openSearch } : null,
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
              onPress: () => router.push(reportHref({ kind: 'member', targetId: other.id, name: other.name, picture: other.avatarUrl }))
            }
          : null,
        isDm && other
          ? youBlocked
            ? { key: 'block', label: `Unblock ${other.name}`, icon: 'nosign', onPress: () => unblock(other) }
            : { key: 'block', label: `Block ${other.name}`, icon: 'nosign', onPress: () => block(other) }
          : null,
        isGroup
          ? {
              key: 'report',
              label: 'Report this group',
              icon: 'flag',
              onPress: () => router.push(reportHref({ kind: 'room', targetId: roomId, name: room.title, picture: room.photoUrl }))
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
      <KeyboardRoom style={styles.screen}>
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
            <View style={styles.list} ref={listBox} collapsable={false}>
              <FlatList
                // Another part of the chat is another list, at its newest end.
                key={win.opened}
                ref={listRef}
                inverted
                extraData={listExtra}
                onScrollToIndexFailed={onScrollToIndexFailed}
                // All of a jump's messages at once, so it can scroll to any of them.
                initialNumToRender={Math.max(win.hasNewer ? 60 : 10, firstRows)}
                style={[styles.list, placing === 'placing' && styles.placing]}
                onLayout={onListLayout}
                onContentSizeChange={onListChanged}
                contentContainerStyle={[styles.listContent, { paddingLeft: insets.left, paddingRight: insets.right }]}
                data={rows}
                keyExtractor={(r) => r.key}
                keyboardDismissMode="interactive"
                // The first tap on a quote or a photo acts, keyboard up or not;
                // one on nothing puts the keyboard away.
                keyboardShouldPersistTaps="handled"
                // Reading older messages: new ones arriving don't push what
                // you're reading up the screen; at the newest, they scroll in.
                maintainVisibleContentPosition={keepPlace({ live: following && !win.hasNewer, sticks })}
                onScroll={onScroll}
                onScrollBeginDrag={onDrag}
                onScrollEndDrag={onDragEnd}
                onMomentumScrollEnd={onScrollDone}
                onViewableItemsChanged={onViewable}
                // Android drops any that come sooner, the last one included.
                scrollEventThrottle={32}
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
                    <View ref={rowRef(rowViews, item.message.id)} collapsable={false} onLayout={() => follow.laid(item.message.clientId || item.message.id)}>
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
                    </View>
                  )
                }
              />
              {placing ? (
                <View style={[StyleSheet.absoluteFill, styles.center]} pointerEvents="none">
                  <ActivityIndicator color={colors.gold} accessibilityLabel="Finding the message" />
                </View>
              ) : null}
              {(win.hasNewer || scrolledUp || below > 0) && !placing ? (
                <Pressable
                  onPress={goToNewest}
                  style={[styles.toNewest, { right: insets.right + space.md }]}
                  hitSlop={4}
                  accessibilityRole="button"
                  accessibilityLabel={latestLabel(below)}
                  accessibilityState={{ busy: goingToNewest }}
                >
                  {goingToNewest || loadingNewer ? <ActivityIndicator color={colors.gold} /> : <Icon name="chevron.down" size={18} color={colors.gold} />}
                  {below ? (
                    <View style={styles.newCount}>
                      <Text style={styles.newCountText} maxFontSizeMultiplier={DISPLAY_MAX_SCALE}>
                        {countText(below)}
                      </Text>
                    </View>
                  ) : null}
                </Pressable>
              ) : null}
            </View>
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
                onCancelMode={() => changeMode(null)}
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
                attachLabel={canSendPhotos(room?.kind) ? 'Send a photo' : isDm ? 'More to share' : 'About photos in private groups'}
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
            ) : youBlocked ? (
              <View style={styles.closed}>
                <Text style={styles.readOnly}>You’ve blocked {other.name}.</Text>
                <Pressable onPress={() => unblock(other)} accessibilityRole="button" style={styles.closedButton}>
                  <Text style={styles.closedButtonText}>Unblock</Text>
                </Pressable>
              </View>
            ) : (
              <Text style={styles.readOnly}>{isDm ? 'You can’t message this member.' : 'This chat is read-only.'}</Text>
            )}
          </Animated.View>
        ) : null}
      </KeyboardRoom>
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
    if (draftBeforeEdit.current !== null) {
      if (editing) setEdit(key, editing.id, value); // an edit isn't a draft
      return;
    }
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
      show(getEdit(key, editingId) || draftOf(editing));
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
  const openedIn = useRef(modeKey); // carried on from before: no keyboard until it's tapped
  useEffect(() => {
    if (openedIn.current === modeKey) return undefined;
    openedIn.current = null;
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
  placing: { opacity: 0 },
  toNewest: {
    position: 'absolute',
    bottom: space.md,
    width: 44,
    height: 44,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.steel,
    boxShadow: shadows.goldEdge
  },
  newCount: { position: 'absolute', top: -space.sm, minWidth: 20, paddingHorizontal: 6, borderRadius: radius.pill, backgroundColor: colors.gold, alignItems: 'center' },
  newCountText: { ...type.caption, lineHeight: 20, color: colors.navy, fontWeight: '700' },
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
