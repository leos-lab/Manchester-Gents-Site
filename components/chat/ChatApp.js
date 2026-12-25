'use client';

import { Fragment, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { ChatClient } from '@/lib/chatClient';
import { lastSaidBy, listRefresher, nightsKey, withRead } from '@/lib/chatList';
import { awayTimer, canMarkRead } from '@/lib/chatPresence';
import { focusStaysOnEscape } from '@/lib/chatFocus';
import {
  applyEdit,
  applyPreview,
  applyQuotedChange,
  applyReaction,
  applyReadState,
  dropAvatar,
  dropReadState,
  optimisticReaction
} from '@/lib/chatMerge';
import { createDraftStore, putBack } from '@/lib/chatDraft';
import { EMPTY_DRAFT, applyMuted, canMention, draftOf, isWaiting, sameMentions, trimDraft } from '@/lib/chatMentions';
import { BIG_EMOJI_SIZE, bigEmojiIn } from '@/lib/chatBigEmoji';
import { START, countText, latestLabel, seenNow, unseen } from '@/lib/chatBelow';
import { chatFoot } from '@/lib/chatFoot';
import {
  askBlocked,
  blockError,
  blockQuestion,
  createBlockList,
  createJoinCheck,
  directFoot,
  hideBlocked,
  onBlockElsewhere,
  requestBlock,
  tellOtherTabs
} from '@/lib/chatBlocks';
import { afterBlocking, isWith, withDetails } from '@/lib/chatDetails';
import { latestOwnMessage, receiptLine, receiptsApply } from '@/lib/chatReceipts';
import { nextReaction, reactionError } from '@/lib/chatReactions';
import { isMac, isSearchKey } from '@/lib/chatSearchKeys';
import {
  JUMP_PAGES,
  canEdit,
  canRemovePreview,
  canReplyTo,
  canSaveEdit,
  editError,
  editUnchanged,
  removePreviewError
} from '@/lib/chatReplies';
import {
  EMPTY_WINDOW,
  addNewer,
  addOlder,
  changeMessages,
  leave as leaveWindow,
  openAround,
  openLatest,
  receive,
  refresh,
  refreshAround,
  rejoin as rejoinWindow
} from '@/lib/chatWindow';
import { clockTime, londonParts, nightDateLabel, nightSentence, nightShortDate } from '@/lib/tonight';
import Cover from '@/components/night/Cover';
import CoverImage from '@/components/night/CoverImage';
import NightSentence from '@/components/night/NightSentence';
import UiAvatar from '@/components/ui/Avatar';
import Chips from '@/components/ui/Chips';
import EmptyState from '@/components/ui/EmptyState';
import SearchField from '@/components/ui/SearchField';
import { ChatInfoPanel, DirectInfoPanel, NewChatPanel, NewGroupPanel } from './GroupPanels';
import EmojiPicker from './EmojiPicker';
import LinkPreviewCard from './LinkPreviewCard';
import PhotoViewer from './PhotoViewer';
import { canSendPhotos, PHOTOS_OFF_TEXT, PHOTOS_OFF_TITLE } from '@/lib/chatPhotos';
import MessageBox from './MessageBox';
import MessageInfoPanel from './MessageInfoPanel';
import MessageText from './MessageText';
import MessageTools from './MessageTools';
import NotificationsBanner from './NotificationsBanner';
import { ReactionPill } from './Reactions';
import ReadReceiptsNote from './ReadReceiptsNote';
import ReceiptLine from './ReceiptLine';
import { ComposerStrip, ReplyQuote } from './ReplyQuote';
import SearchPanel, { SearchIcon } from './SearchPanel';
import styles from './ChatApp.module.css';
import Button from '@/components/ui/Button';
import TextLink from '@/components/ui/TextLink';
import { useConfirm } from '@/components/ui/ConfirmDialog';
import { ReportDialog } from '@/components/ui/ReportButton';
import { PHOTO_HIDDEN_NOTE } from '@/lib/reportReasons';
import { STILL_ACCEPT } from '@/lib/photoUpload';
import { friendlyError } from '@/lib/friendlyError';
import { openTarget } from '@/lib/webNotify';
import { askChatToken, untilAnswered } from '@/lib/chatTokenRequest';
import { offlineLine } from '@/lib/chatOfflineLine';
import { EMAIL_UNVERIFIED, verifyEmailHref } from '@/lib/emailCheck';

const GROUP_GAP_MS = 5 * 60 * 1000;
// How long a message stays washed gold after a jump to it (from a quote or a
// search).
const HIGHLIGHT_MS = 1200;
// Press and hold on a touch screen opens a message's menu.
const LONG_PRESS_MS = 450;
// How long after typing ends the site nav comes back (phones).
const NAV_BACK_MS = 300;
// How much of a message has to be on screen for it to have been seen.
const SEEN_PX = 40;
const toEnd = (el) => el.scrollHeight - el.scrollTop - el.clientHeight;
// The clear gap between a bubble and its toolbar (.tools' border, CSS).
const TOOLS_GAP = 6;

// Every popup in the chat (message menus, the quick reactions)
// is a <details data-pop>.
const POPS = 'details[data-pop]';
const closePops = (except = null) =>
  document.querySelectorAll(`${POPS}[open]`).forEach((d) => {
    if (d !== except) d.removeAttribute('open');
  });

// ↑ to edit your last message is for a keyboard and mouse, not a phone.
const finePointer = () => typeof window !== 'undefined' && window.matchMedia('(pointer: fine)').matches;
const reducedMotion = () => typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
// A phone-sized window: Message info is a sheet along the bottom there.
const narrowScreen = () => typeof window !== 'undefined' && window.matchMedia('(max-width: 760px)').matches;
// Wide enough for the search to sit beside the conversation, which then makes
// room for it (.searchOpen, CSS). Narrower, it's over the conversation, so it
// closes once a result is picked.
const roomBeside = () => typeof window !== 'undefined' && window.matchMedia('(min-width: 1100px)').matches;
// Read means the chat was open and on screen: the tab is showing and the
// window has focus (not just open behind another one), and the chat is
// connected now (lib/chatPresence.js).
const onScreenNow = (client) => canMarkRead({ visible: document.visibilityState === 'visible', focused: document.hasFocus(), status: client.status });

const SESSION_ENDED = 'Your session has ended. Sign in again to keep chatting.';

// Whether something covers the conversation, or at least its foot: New
// message, New group (inert), chat info where there's no room beside
// (hidden, CSS), a phone's Message info, search or emoji picker, or a photo.
const COVERS = 'dialog[open][data-sheet], dialog[open][data-covers]';
const PHONE_COVERS = `${COVERS}, dialog[open].${styles.emojiSheet}`;
const covered = (el) => Boolean(el.closest('[inert]') || document.querySelector(narrowScreen() ? PHONE_COVERS : COVERS)) || getComputedStyle(el).visibility === 'hidden';

// A list just opened at a message: photos above it have no height until they
// load, so it's put back in the middle as they do, for a moment or until the
// member scrolls. Returns what ends it.
function holdInView(list, el) {
  const again = (e) => e.target.tagName === 'IMG' && el.scrollIntoView({ block: 'center' });
  const moves = ['wheel', 'touchstart', 'pointerdown', 'keydown'];
  const end = () => {
    clearTimeout(timer);
    list.removeEventListener('load', again, true);
    moves.forEach((move) => list.removeEventListener(move, end));
  };
  const timer = setTimeout(end, 2000);
  list.addEventListener('load', again, true);
  moves.forEach((move) => list.addEventListener(move, end, { passive: true }));
  return end;
}

const DELETED = 'This message was deleted';

const photoSrc = (m, size) => (m.imageUrl.startsWith('pinstripe:') ? `/api/v1/chat/messages/${encodeURIComponent(m.id)}/image?v=${size}` : m.imageUrl);
const photoOf = (m) => ({
  messageId: m.id,
  src: photoSrc(m, 'display'),
  from: `Photo from ${m.sender?.name || 'a former member'}, ${when(m.createdAt)}`,
  name: `manchester-gents-${m.createdAt.slice(0, 10)}.jpg`,
  senderId: m.sender?.id
});

// Scrolling back up the list: a wheel, a finger, the scrollbar or a key.
const UP_KEYS = ['ArrowUp', 'PageUp', 'Home'];
const isScrollUp = (e) =>
  e.type === 'wheel' ? e.deltaY < 0 : e.type === 'keydown' ? UP_KEYS.includes(e.key) || (e.key === ' ' && e.shiftKey) : e.type === 'touchmove' || e.target === e.currentTarget;

// The message in the middle of the list on screen.
function inViewId(list) {
  if (!list) return null;
  const { top, height } = list.getBoundingClientRect();
  const row = [...list.querySelectorAll('[id^="msg-"]')].find((el) => el.getBoundingClientRect().bottom >= top + height / 2);
  return row?.id.slice('msg-'.length) ?? null;
}

// Calls back once the list has stopped scrolling (or never started).
// Returns what cancels it.
function onceSettled(list, done) {
  let last = list.scrollTop;
  let still = 0;
  let frame = 0;
  const look = () => {
    still = list.scrollTop === last ? still + 1 : 0;
    last = list.scrollTop;
    if (still >= 5) done();
    else frame = requestAnimationFrame(look);
  };
  frame = requestAnimationFrame(look);
  return () => cancelAnimationFrame(frame);
}

// On a phone a chat opened from the list has its own place in the browser's
// history, so Back returns to the list. This marks it.
const FROM_LIST = 'mgChatFromList';

// The list's folders, as in the app (mobile/app/(tabs)/chats/index.js): a
// night's chat moves to Archived 48 hours after the night (it's read-only by
// then); Active is everything else; Unread is anything waiting (a muted chat
// only when someone in it has mentioned you).
const FOLDERS = [
  { key: 'active', label: 'Active', match: (r) => !r.closed },
  { key: 'unread', label: 'Unread', match: isWaiting },
  { key: 'archived', label: 'Archived', match: (r) => r.closed }
];

// The club-wide chat is "Community" on the server; it reads better in full.
const titleOf = (r) => (r?.kind === 'COMMUNITY' && (!r.title || r.title === 'Community') ? 'Community chat' : r?.title || '');

// "7.12pm" today, "Mon" this week, "13 Dec" before that (London time).
function when(iso) {
  const p = londonParts(iso);
  const today = londonParts(new Date());
  if (!p || !today) return '';
  const days = today.dayNumber - p.dayNumber;
  if (days <= 0) return clockTime(iso);
  if (days < 7) return p.weekday.slice(0, 3);
  return nightShortDate({ startTime: iso }, { year: p.year !== today.year });
}

// "Today", "Yesterday", or "Thursday 16 January" above a day's messages.
function dayLabel(iso) {
  const p = londonParts(iso);
  const today = londonParts(new Date());
  if (!p || !today) return '';
  const days = today.dayNumber - p.dayNumber;
  if (days <= 0) return 'Today';
  if (days === 1) return 'Yesterday';
  return nightDateLabel({ startTime: iso }, { time: false, year: p.year !== today.year });
}

function initials(name = '') {
  const p = name.trim().split(/\s+/);
  return ((p[0]?.[0] || '') + (p[1]?.[0] || '')).toUpperCase() || 'MG';
}

// A member's face (components/ui/Avatar): the photo, or a disc in a tone
// that stays the same for the same person.
function Avatar({ name, src, size = 40 }) {
  return <UiAvatar src={src} name={name} size={size} />;
}

// A night chat wears its cover, the club-wide chat the logo, a group its
// picture (or its initials on steel), a DM the other member's face.
function RoomThumb({ room, cover, size = 46 }) {
  if (room.kind === 'EVENT') {
    return <Cover size="thumb" cover={cover} seed={room.eventId || room.id} style={{ '--cover-thumb': `${size}px` }} />;
  }
  if (room.kind === 'DIRECT') return <Avatar name={room.other?.name || room.title} src={room.other?.photoUrl} size={size} />;
  if (room.photoUrl) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={room.photoUrl} alt="" className={styles.squareThumb} style={{ width: size, height: size }} />;
  }
  if (room.kind === 'COMMUNITY') {
    return (
      <span className={styles.club} style={{ width: size, height: size }} aria-hidden="true">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/images/Logo.svg" alt="" />
      </span>
    );
  }
  return (
    <span className={`${styles.club} ${styles.groupThumb}`} style={{ width: size, height: size, fontSize: size * 0.34 }} aria-hidden="true">
      {initials(room.title)}
    </span>
  );
}

// A message in one short line, for the menu sheet and the remove confirmation.
function quoteOf(m) {
  if (m.kind === 'IMAGE') return 'a photo';
  if (m.kind === 'LOCATION') return 'a location';
  const text = String(m.body || '').replace(/\s+/g, ' ').trim();
  return text.length > 80 ? `${text.slice(0, 79)}…` : text;
}

function preview(room) {
  const body = room.lastBody?.trim();
  if (room.lastKind === 'ANNOUNCEMENT') return body ? `Announcement: ${body}` : 'Announcement';
  if (body) return body;
  if (room.lastKind === 'LOCATION') return 'Shared a location';
  if (room.lastKind === 'IMAGE') return 'Sent a photo';
  if (room.kind === 'COMMUNITY') return 'Everyone at Manchester Gents';
  if (room.kind === 'EVENT') return room.closed ? 'This chat has closed' : 'Say hello before the night';
  if (room.kind === 'GROUP') return room.regarding ? `About ${room.regarding.title}` : 'Group chat';
  return 'Say hello';
}

const mapsLink = (location) => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(location)}`;

// On the night itself, an event chat opens with the night's cover and its
// sentence: "Tonight at The Lodge, from seven."
function TonightBanner({ night, cover, seed }) {
  const said = nightSentence(night);
  if (!said || said.phase !== 'tonight') return null;
  return (
    <div className={styles.tonight}>
      <CoverImage cover={cover} seed={seed} crop="wide" sizes="(max-width: 760px) 100vw, 400px" />
      <div className={styles.tonightWords}>
        <NightSentence as="h2" size="compact" tone="gold" sub={said.sub} subClassName={styles.tonightSub}>
          {said.sentence}
        </NightSentence>
      </div>
      {night.location ? (
        <Button
          href={mapsLink(night.location)}
          variant="ghost"
          size="sm"
          className={styles.tonightButton}
          target="_blank"
          rel="noreferrer"
        >
          Directions
        </Button>
      ) : null}
    </div>
  );
}

function CameraIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      width="20"
      height="20"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <rect x="3" y="6" width="18" height="13" rx="2" />
      <path d="M8.5 6l1.5-2h4l1.5 2" />
      <circle cx="12" cy="12.5" r="3.5" />
    </svg>
  );
}

function PinIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      width="20"
      height="20"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M12 21s-6.5-6.2-6.5-11a6.5 6.5 0 0 1 13 0c0 4.8-6.5 11-6.5 11z" />
      <circle cx="12" cy="10" r="2.4" />
    </svg>
  );
}

// A muted chat, beside its time in the list: a small bell with a line
// through it (the app's bell.slash.fill).
function MutedIcon() {
  return (
    <svg viewBox="0 0 24 24" width="13" height="13" fill="currentColor" role="img" aria-label="Muted">
      <path d="M7.4 4.6A6 6 0 0 1 18 8.5c0 3.2.6 5 1.3 6.2zM4.6 17.5c-.9 0-1.3-1-.7-1.7C5 14.5 6 13 6 9.2l8.3 8.3zM9.5 19h5a2.5 2.5 0 0 1-5 0z" />
      <path d="M3.5 3.5l17 17" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}

export default function ChatApp({ me, initialOpen }) {
  const clientRef = useRef(null);
  const [status, setStatus] = useState('connecting');
  const [configured, setConfigured] = useState(true);
  const [rooms, setRooms] = useState([]);
  const [open, setOpen] = useState(null); // joined reply
  // The part of the chat that's loaded (lib/chatWindow.js). The refs are the
  // latest, for handlers that outlive a render and requests in a row.
  const [win, setWin] = useState(EMPTY_WINDOW);
  const winRef = useRef(win);
  const { messages } = win; // oldest -> newest
  const messagesRef = useRef(messages);
  // Who you've blocked (lib/chatBlocks.js). Whatever comes into the window
  // (a page on its way, what was there before) goes through it, so nothing of
  // theirs is ever left in the chat.
  const blocksChanged = useRef(null);
  const [blocksStatus, setBlocksStatus] = useState('asking');
  const [blocks] = useState(() =>
    createBlockList({ load: askBlocked, onChange: (change) => blocksChanged.current(change), onStatus: setBlocksStatus })
  );
  const [blockedIds, setBlockedIds] = useState(blocks.ids);
  // Being blocked or unblocked now, one at a time: { id, blocked }. For a
  // block that takes more than a moment also `slow`, their name, as the menu
  // it was picked from has closed.
  const [blocking, setBlocking] = useState(null);
  const blockingRef = useRef(false);
  // The error on show, if it's about a block that may have been done after all.
  const unsureBlock = useRef(null);
  // The pages of older and newer messages being fetched, if any.
  const olderRequest = useRef(null);
  const newerRequest = useRef(null);
  const updateWindow = useCallback((change) => {
    const before = winRef.current;
    const next = hideBlocked(change(before), blocks.ids);
    if (next === before) return;
    winRef.current = next;
    messagesRef.current = next.messages;
    setWin(next);
    if (next.opened === before.opened) return;
    // Another part of the chat: pages on their way are for the old one.
    olderRequest.current = null;
    newerRequest.current = null;
  }, [blocks]);
  const setMessages = useCallback((change) => updateWindow((w) => changeMessages(w, change)), [updateWindow]);
  // What's typed: only the message box follows it (typing doesn't re-render
  // the conversation).
  const [draftStore] = useState(createDraftStore);
  const [announce, setAnnounce] = useState(false);
  const [typing, setTyping] = useState(null);
  const [error, setError] = useState(null);
  const [panel, setPanelState] = useState(null); // 'newChat' | 'newGroup' | 'info' | 'messageInfo' | 'search'
  // The chat server's view of you: { id, name, readReceipts, readReceiptsNoteSeen }
  // (from `ready`, then the `me` events when a setting changes anywhere).
  const [chatUser, setChatUser] = useState(null);
  // Where everyone else has read up to in the open chat (newest first), from
  // the join, then live `read_state` events. Empty while your receipts are off.
  const [readStates, setReadStates] = useState([]);
  // Message info: { messageId, section, mine, sheet }.
  const [infoTarget, setInfoTarget] = useState(null);
  const infoTargetRef = useRef(null);
  infoTargetRef.current = infoTarget;
  const [confirmDialog, confirmIt] = useConfirm();
  const [reporting, setReporting] = useState(null); // the message being reported
  const inputRef = useRef(null);
  const [attachOpen, setAttachOpen] = useState(false);
  const [photosOffIn, setPhotosOffIn] = useState(null); // the private chat showing why it has no photos
  // The button that opened a panel gets focus back when it closes.
  const panelTrigger = useRef(null);
  const panelRef = useRef(null);
  panelRef.current = panel;
  // returnFocus false: closed from somewhere else that has focus (Escape in
  // the composer), which keeps it.
  const setPanel = useCallback((next, { returnFocus = true } = {}) => {
    const current = panelRef.current;
    if (next && !current) panelTrigger.current = document.activeElement;
    if (!next && current) {
      const back = panelTrigger.current;
      panelTrigger.current = null;
      if (returnFocus && back && back.isConnected) requestAnimationFrame(() => back.focus?.());
    }
    panelRef.current = next;
    setPanelState(next);
  }, []);
  const listRef = useRef(null);
  const typingTimer = useRef(null);
  const lastTyping = useRef(0);
  const openRef = useRef(null);
  openRef.current = open;

  // Which chat is on screen: goes up whenever another one opens (or none);
  // `mounted` is false once the page has gone. Work that outlives an await
  // (history pages, a jump to a quote) checks it is still for this chat.
  const roomEpoch = useRef(0);
  const mounted = useRef(false);
  const onScreen = (epoch) => mounted.current && roomEpoch.current === epoch;
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  // Search inside the open chat: whether this chat server has it, whether it
  // takes the whole screen (a phone), and its field and results while open.
  const [canSearch, setCanSearch] = useState(false);
  const [searchSheet, setSearchSheet] = useState(false);
  const searchRef = useRef(null);
  // Finding a message to jump to: { id }. Nothing's marked read meanwhile.
  const finding = useRef(null);
  const [showFinding, setShowFinding] = useState(false);
  // On the way back to the newest messages from an older part of the chat.
  const toNewest = useRef(false);
  // Which joins know of your latest block or unblock.
  const [joins] = useState(createJoinCheck);
  // In a DM, you've unblocked them and the chat hasn't been joined again yet:
  // whether you can post now isn't known.
  const [unblocked, setUnblocked] = useState(false);
  // A button that's going was pressed (Block in a message's menu, Unblock at
  // the foot of the chat): the keyboard goes to what's there now.
  const [toFoot, setToFoot] = useState(false);
  const unblockRef = useRef(null);
  const readOnlyRef = useRef(null);
  const [scrolledUp, setScrolledUp] = useState(false);
  // New messages below what's on screen, and the newest that has been on it
  // (lib/chatBelow.js).
  const [below, setBelow] = useState(0);
  const belowRef = useRef(0);
  const seen = useRef(null);
  // Ends holding a message just jumped to in view (holdInView).
  const settling = useRef(null);
  useEffect(() => () => settling.current?.(), []);

  // Replying to or editing a message: { kind: 'reply' | 'edit', message }.
  // While editing, the box holds the edit and what was typed before is put
  // aside (draftBeforeEdit) until the edit is saved or cancelled.
  const [mode, setModeState] = useState(null);
  const modeRef = useRef(null);
  const draftBeforeEdit = useRef(null);
  const draftRoom = useRef(null); // the chat the draft's mentions are for
  const unsentCaptions = useRef(new Map()); // roomId -> words of a photo that failed while another chat was open
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  const changeMode = useCallback((next) => {
    const current = modeRef.current;
    if (current?.kind === 'edit' && next?.kind !== 'edit') {
      draftStore.set(draftBeforeEdit.current || EMPTY_DRAFT);
      draftBeforeEdit.current = null;
    }
    if (next?.kind === 'edit') {
      if (current?.kind !== 'edit') draftBeforeEdit.current = draftStore.get();
      draftStore.set(draftOf(next.message));
    }
    modeRef.current = next;
    setModeState(next);
    if (!next) return;
    requestAnimationFrame(() => {
      const box = inputRef.current;
      box?.focus();
      // An edit goes on from the end of the message.
      if (next.kind === 'edit' && modeRef.current === next) box?.setSelectionRange(box.value.length, box.value.length);
    });
  }, [draftStore]);

  // The full emoji picker, for this message id (loaded the first time).
  const [picking, setPicking] = useState(null);
  const [pickerWanted, setPickerWanted] = useState(false);
  // A jump to a message that's loaded, { id, at, straight }, the gold wash on
  // it afterwards, and what a screen reader is told.
  const [jump, setJump] = useState(null);
  const [jumpedTo, setJumpedTo] = useState('');
  const [highlight, setHighlight] = useState(null);
  const unsettle = useRef(null); // stops waiting for a jump's scroll to end
  const highlightTimer = useRef(null);
  useEffect(() => () => clearTimeout(highlightTimer.current), []);

  // The list again, shortly: a burst of messages is one load
  // (lib/chatList.js). { now: true } doesn't wait.
  const [list] = useState(() =>
    listRefresher({
      load: async () => {
        const reply = await clientRef.current?.request('rooms');
        if (reply) setRooms(reply.rooms || []);
      }
    })
  );
  const refreshRooms = list.refresh;

  // Marks a chat read, but only while it's really on screen (the spec: the
  // website marks read only when the tab is visible and focused) with its
  // newest messages: not further back after a jump, or on the way there, or
  // with new ones still below, as those haven't been shown.
  // Its count in the list goes at once.
  const markRead = useCallback(
    (roomId) => {
      const client = clientRef.current;
      if (!client || !roomId || winRef.current.hasNewer || finding.current || !onScreenNow(client)) return;
      if (unseen(winRef.current, seen.current, me.id)) return;
      client
        .markRead(roomId)
        .then((reply) => {
          if (!reply) return;
          setRooms((all) => withRead(all, roomId));
          refreshRooms();
        })
        .catch(() => {});
    },
    [refreshRooms, me.id]
  );

  // Connect once; tokens are fetched fresh on every (re)connect.
  useEffect(() => {
    let cancelled = false;
    let client;
    // They've changed their address (here or on another device) and have to
    // confirm it: the chat server closes the connection. A full page load, as
    // this page's copy of the session doesn't know yet.
    const checkEmail = () => !cancelled && window.location.assign(verifyEmailHref(`/chat${window.location.search}`));
    const signedOut = ({ unverified }) => {
      if (unverified) checkEmail();
      else if (!cancelled) setError(SESSION_ENDED);
    };
    const start = (first) => {
      if (first.signedOut) {
        setStatus('unauthorized');
        signedOut(first);
        return;
      }
      if (!first.chatUrl) {
        setConfigured(false);
        return;
      }
      client = new ChatClient({
        url: first.chatUrl,
        // Null only when signed out, which ends the connection. It throws
        // when there's no answer, and the client tries again.
        getToken: async () => {
          const reply = await askChatToken();
          if (reply.signedOut) signedOut(reply);
          return reply.token || null;
        }
      });
      clientRef.current = client;
      joins.reset();
      client.on('status', setStatus);
      client.on('ready', (user) => {
        setChatUser(user || null);
        setCanSearch(client.canSearch);
        refreshRooms({ now: true });
        blocks.sync();
      });
      // A setting changed (here, another browser or the app); the client has
      // already merged it into its own user.
      client.on('me', () => setChatUser(client.user ? { ...client.user } : null));
      client.on('rooms_changed', () => refreshRooms());
      client.on('avatar_gone', ({ userId }) => setRooms((list) => dropAvatar(list, userId)));
      // Muted or unmuted, here or on another device.
      client.on('muted', (event) => {
        setRooms((list) => applyMuted(list, event));
        refreshRooms();
      });
      client.on('unauthorized', (reply) => {
        if (reply?.code === EMAIL_UNVERIFIED) checkEmail();
        else setError(SESSION_ENDED);
      });
      client.connect();
    };
    const asking = untilAnswered(askChatToken, { onAnswer: start, onFail: () => setStatus('offline') });
    // Back in the tab, or online again: try now, not when the wait is up.
    const tryNow = () => {
      asking.now();
      client?.reconnectNow();
    };
    const onVisible = () => document.visibilityState === 'visible' && tryNow();
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('online', tryNow);
    return () => {
      cancelled = true;
      asking.stop();
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('online', tryNow);
      client?.close();
    };
  }, [refreshRooms, blocks, joins]);
  useEffect(() => () => blocks.stop(), [blocks]);

  // Blocked or unblocked in another tab: straight away. On another device,
  // nothing says so, so it's asked for on coming back to this page.
  useEffect(() => onBlockElsewhere(me.id, ({ userId, blocked }) => blocks.set(userId, blocked)), [blocks, me.id]);
  useEffect(() => {
    const onBack = () => document.visibilityState === 'visible' && clientRef.current && blocks.sync();
    document.addEventListener('visibilitychange', onBack);
    window.addEventListener('focus', onBack);
    return () => {
      document.removeEventListener('visibilitychange', onBack);
      window.removeEventListener('focus', onBack);
    };
  }, [blocks]);

  // The chat on screen, and chats being opened. The one on screen is left only
  // once another has taken its place, so a chat that can't be opened leaves
  // the last one as it was, still live.
  const shownRoom = useRef(null);
  const opening = useRef({ turn: 0, waiting: 0 });
  const leaveOthers = useCallback(() => {
    const client = clientRef.current;
    if (!client || opening.current.waiting) return;
    for (const roomId of [...client.joined]) if (roomId !== shownRoom.current) client.leave(roomId);
  }, []);
  // Staying in the chat on screen after all: one still being opened doesn't
  // take its place.
  const stay = useCallback(() => {
    opening.current.turn += 1;
  }, []);
  // The address says which chat is on screen: after Back or Forward to one
  // that can't be opened, it's put right.
  const fixAddress = useCallback(() => {
    if (window.location.pathname !== '/chat') return;
    const roomId = shownRoom.current;
    const search = roomId ? `?room=${encodeURIComponent(roomId)}` : '';
    if (window.location.search !== search) window.history.replaceState(roomId ? window.history.state : null, '', `/chat${search}`);
  }, []);
  const openRoom = useCallback(
    async (target) => {
      const client = clientRef.current;
      if (!client) return;
      const turn = ++opening.current.turn;
      opening.current.waiting += 1;
      const fromList = !openRef.current;
      setPanel(null);
      setError(null);
      try {
        const reply = await client.join(target);
        // Another chat was picked meanwhile, or this one closed.
        if (turn !== opening.current.turn) return;
        // Another chat: earlier pages and jumps are for the old one.
        roomEpoch.current += 1;
        olderRequest.current = null;
        newerRequest.current = null;
        finding.current = null;
        toNewest.current = false;
        setToFoot(false);
        // Asked for before a block or unblock made meanwhile: once more, below.
        const { stale } = joins.read(reply);
        setUnblocked(false);
        setShowFinding(false);
        shownRoom.current = reply.roomId;
        setOpen(reply);
        updateWindow((w) => openLatest({ ...EMPTY_WINDOW, opened: w.opened }, reply));
        // It opens at its newest end.
        seen.current = seenNow(winRef.current, START, () => true);
        setReadStates(reply.readStates || []);
        setAnnounce(false);
        markRead(reply.roomId);
        if (stale) client.rejoin(reply.roomId);
        const url = new URL(window.location.href);
        const search = `?room=${encodeURIComponent(reply.roomId)}`;
        if (url.search !== search) {
          url.search = search;
          if (narrowScreen() && fromList) window.history.pushState({ [FROM_LIST]: true }, '', url);
          else window.history.replaceState(window.history.state, '', url);
        }
      } catch (e) {
        if (turn === opening.current.turn) {
          // The server's words for it are about a night's chat.
          setError(target.roomId && e.code === 'forbidden' ? 'That chat isn’t available.' : friendlyError(e));
          // With no chat on screen, one that only failed because the
          // connection did keeps its link: a reload tries it again.
          if (shownRoom.current || (e.code !== 'disconnected' && e.code !== 'timeout')) fixAddress();
        }
      } finally {
        opening.current.waiting -= 1;
        leaveOthers();
      }
    },
    [fixAddress, joins, leaveOthers, markRead, setPanel, updateWindow]
  );

  // Back to the list: out of the chat's room on the server too, or it would
  // count this member as looking at it (and hold back their pushes).
  const leaveRoom = useCallback(() => {
    stay();
    shownRoom.current = null;
    leaveOthers();
    setOpen(null);
  }, [leaveOthers, stay]);
  const closeRoom = useCallback(() => {
    leaveRoom();
    if (window.history.state?.[FROM_LIST]) window.history.back();
    else window.history.replaceState(window.history.state, '', window.location.pathname);
  }, [leaveRoom]);
  // The browser's Back and Forward, between the list and a chat.
  useEffect(() => {
    const onPop = () => {
      if (window.location.pathname !== '/chat') return;
      const roomId = new URLSearchParams(window.location.search).get('room');
      if (!roomId) leaveRoom();
      else if (roomId !== shownRoom.current) openRoom({ roomId });
      else stay();
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, [leaveRoom, openRoom, stay]);

  // A tab hidden a while (lib/chatPresence.js AWAY_AFTER_MS) leaves the open
  // chat's room, so the member gets pushes for it; shown again, the chat
  // re-joins and `rejoined` merges what was missed (and marks it read).
  const openRoomId = open?.roomId;
  useEffect(() => {
    const client = clientRef.current;
    if (!client || !openRoomId) return undefined;
    const onAway = () => {
      client.hide(openRoomId);
      updateWindow(leaveWindow);
    };
    const away = awayTimer({ onAway, onBack: () => client.show(openRoomId) });
    const onChange = () => (document.visibilityState === 'hidden' ? away.hidden() : away.visible());
    onChange();
    document.addEventListener('visibilitychange', onChange);
    return () => {
      document.removeEventListener('visibilitychange', onChange);
      // Another chat, or none: openRoom and closeRoom have left this one.
      away.cancel();
    };
  }, [openRoomId, updateWindow]);

  // A tapped notification, when this tab was already on chat: the service
  // worker (public/sw.js) focuses it and says which chat to open. Its link is
  // checked again here; one for another page on the site goes there.
  useEffect(() => {
    const worker = typeof navigator !== 'undefined' ? navigator.serviceWorker : null;
    if (!worker) return undefined;
    const onMessage = (event) => {
      if (event.data?.type !== 'open') return;
      const target = openTarget(event.data.url, window.location.origin);
      if (!target) return;
      if (target.path !== '/chat') {
        window.location.assign(target.href);
        return;
      }
      if (!target.roomId) return;
      if (target.roomId !== shownRoom.current) openRoom({ roomId: target.roomId });
      else stay();
    };
    worker.addEventListener('message', onMessage);
    return () => worker.removeEventListener('message', onMessage);
  }, [openRoom, stay]);

  // Coming back to the tab, or to the window: the open chat is read now.
  useEffect(() => {
    const onBack = () => openRef.current && markRead(openRef.current.roomId);
    document.addEventListener('visibilitychange', onBack);
    window.addEventListener('focus', onBack);
    return () => {
      document.removeEventListener('visibilitychange', onBack);
      window.removeEventListener('focus', onBack);
    };
  }, [markRead]);

  // The chat page is pinned to the screen (app/chat/page.module.css). On a
  // phone, size it to the part the keyboard and the browser's bars leave
  // visible, so the header and composer stay in view while typing.
  const fitRef = useRef(null);
  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return undefined;
    const root = document.documentElement;
    let navBack = null;
    const fit = () => {
      fitRef.current = fit;
      root.style.setProperty('--chat-top', `${vv.offsetTop}px`);
      root.style.setProperty('--chat-height', `${vv.height}px`);
      // The keyboard is up (the visible part is much shorter than the page,
      // and not because of zooming): the site nav steps aside so more of the
      // conversation shows (app/chat/page.module.css).
      // iOS Safari doesn't always shrink the visual viewport, so a text field
      // being selected on a touch screen counts too.
      const field = document.activeElement?.matches?.('textarea, input:not([type="checkbox"]):not([type="radio"])');
      const touch = window.matchMedia('(hover: none) and (pointer: coarse)').matches;
      const keyboard = (vv.scale < 1.05 && window.innerHeight - vv.height > 150) || (touch && field);
      if (keyboard) {
        clearTimeout(navBack);
        navBack = null;
        root.dataset.chatKeyboard = 'true';
      } else if (root.dataset.chatKeyboard && navBack === null) {
        // Not at once: a tap on the chat's header takes the focus first, and
        // the nav coming back would push the button out from under it.
        navBack = setTimeout(() => {
          navBack = null;
          delete root.dataset.chatKeyboard;
        }, NAV_BACK_MS);
      }
    };
    fit();
    vv.addEventListener('resize', fit);
    vv.addEventListener('scroll', fit);
    document.addEventListener('focusin', fit);
    document.addEventListener('focusout', fit);
    return () => {
      fitRef.current = null;
      vv.removeEventListener('resize', fit);
      vv.removeEventListener('scroll', fit);
      document.removeEventListener('focusin', fit);
      document.removeEventListener('focusout', fit);
      clearTimeout(navBack);
      root.style.removeProperty('--chat-top');
      root.style.removeProperty('--chat-height');
      delete root.dataset.chatKeyboard;
    };
  }, []);

  // A panel closing takes the field being typed in with it, and Safari says
  // nothing of the focus going.
  useEffect(() => {
    fitRef.current?.();
  }, [panel]);

  // Escape closes an open message menu first, then a panel. A click outside
  // a message menu closes it. Dialogs (confirmations) handle their own Escape.
  // Then a reply or edit is cancelled.
  useEffect(() => {
    const onPointerDown = (e) => closePops(e.target.closest?.(POPS) || null);
    const onKeyDown = (e) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      if (e.target.closest?.('dialog, [role="dialog"]')) return;
      const openMenu = document.querySelector(`${POPS}[open]`);
      if (openMenu) {
        openMenu.removeAttribute('open');
        openMenu.querySelector('summary')?.focus();
        e.preventDefault();
        return;
      }
      if (panel) {
        e.preventDefault();
        // Pressed in the composer (anywhere outside the panel): focus stays
        // there. From inside the panel: back to what opened it.
        const stays = focusStaysOnEscape(e.target, { panelSelector: `.${CSS.escape(styles.panel)}`, doc: document });
        setPanel(null, { returnFocus: !stays });
        return;
      }
      if (modeRef.current) {
        e.preventDefault();
        changeMode(null);
      }
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [panel, setPanel, changeMode]);

  // Open the room from the URL once connected. With none, no chat opens by
  // itself, however wide the screen (as in the app): an open chat counts as
  // read, and tells the others so.
  const openedInitial = useRef(false);
  useEffect(() => {
    if (status !== 'ready' || openedInitial.current) return;
    openedInitial.current = true;
    if (initialOpen) openRoom(initialOpen);
  }, [status, initialOpen, openRoom]);

  // Live events for the open room.
  useEffect(() => {
    const client = clientRef.current;
    if (!client) return undefined;
    const roomId = open?.roomId;
    // A live message in its place by time, replacing its optimistic copy
    // (by clientId) or an earlier copy (by id), never shown twice. While an
    // older part of the chat is shown it waits (lib/chatWindow.js).
    const upsert = (incoming) => updateWindow((w) => receive(w, incoming.status ? { ...incoming, status: undefined } : incoming));
    const offs = [
      // Offline: messages may be missed until the chat is joined again.
      client.on('status', (now) => now !== 'ready' && updateWindow(leaveWindow)),
      client.on('message', ({ message }) => {
        if (message.roomId === roomId) {
          upsert(message);
          setTyping(null);
        }
        // The server leaves out anyone blocked: perhaps not any more.
        if (blocks.ids.has(message.sender?.id)) blocks.sync();
        refreshRooms();
      }),
      client.on('sent', ({ message }) => {
        if (message.roomId === roomId) upsert(message);
        refreshRooms();
      }),
      client.on('send_failed', ({ clientId, roomId: r, message }) => {
        if (r !== roomId) return;
        setMessages((list) => list.map((m) => (m.clientId === clientId ? { ...m, status: 'failed' } : m)));
        setError(message);
      }),
      client.on('deleted', ({ roomId: r, messageId }) => {
        refreshRooms();
        if (r !== roomId) return;
        setMessages((list) =>
          applyQuotedChange(
            list.map((m) => (m.id === messageId ? { ...m, deleted: true, body: null } : m)),
            { id: messageId, deleted: true }
          )
        );
        setPhoto((now) => (now?.messageId === messageId ? null : now));
        // Replying to or editing it, or its Message info open: not any more.
        if (modeRef.current?.message.id === messageId) changeMode(null);
        if (infoTargetRef.current?.messageId === messageId && panelRef.current === 'messageInfo') setPanel(null);
        searchRef.current?.drop((m) => m.id === messageId);
      }),
      // Someone's reaction, yours from another device, or the server's answer
      // to your own: its summary replaces what's shown (optimistic included).
      client.on('reaction', (event) => event.roomId === roomId && setMessages((list) => applyReaction(list, event))),
      // An edit (someone's, or yours from here or another device); quotes of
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
      // Read receipts: someone's read position moved (or is hidden: null).
      client.on('read_state', (event) => event.roomId === roomId && setReadStates((list) => applyReadState(list, event))),
      // Your receipts switched off (here, another browser or the app): you
      // see no one's reads. Switched on, the client re-joins once the server
      // says so, and `rejoined` brings them back.
      client.on('me', ({ user: settings }) => settings?.readReceipts === false && setReadStates([])),
      client.on('muted', ({ roomId: r, muted }) => r === roomId && setOpen((o) => (o && o.roomId === r ? { ...o, muted } : o))),
      // Renamed or new picture (groups, community).
      client.on('room_updated', (update) => {
        if (update.roomId !== roomId) return;
        setOpen((o) =>
          o ? { ...o, ...(update.title ? { title: update.title } : {}), ...('photoUrl' in update ? { photoUrl: update.photoUrl } : {}) } : o
        );
      }),
      // A member's profile photo was taken down.
      client.on('avatar_gone', ({ userId }) => {
        setMessages((list) => dropAvatar(list, userId));
        setReadStates((list) => dropAvatar(list, userId));
      }),
      client.on('typing', ({ roomId: r, user }) => {
        if (r !== roomId) return;
        setTyping(user.name);
        clearTimeout(typingTimer.current);
        typingTimer.current = setTimeout(() => setTyping(null), 4000);
      }),
      client.on('rejoined', (reply) => {
        if (reply.roomId !== roomId) return;
        // Merge anything missed while offline; unsent messages and the earlier
        // pages stay. Further back in the chat, only if you were on your way
        // to the newest.
        const { stale, afresh } = joins.read(reply);
        updateWindow((w) => {
          const next = rejoinWindow(w, reply);
          return afresh || (toNewest.current && next.hasNewer) ? openLatest(next, reply) : next;
        });
        // What's on screen further back may have been edited or deleted.
        const around = client.canSearch ? refreshAround(winRef.current, reply, inViewId(listRef.current)) : null;
        if (around) {
          const epoch = roomEpoch.current;
          const asked = winRef.current.messages;
          client
            .request('history', { roomId, around })
            .then((page) => onScreen(epoch) && updateWindow((w) => refresh(w, page, asked)))
            .catch(() => {});
        }
        // Back online, or back in the tab: anything missed is read now (if
        // the chat is on screen).
        markRead(roomId);
        // From before your latest block or unblock: the one after it says who
        // has read what, and whether you can post.
        if (stale) return;
        setUnblocked(false);
        setReadStates(reply.readStates || []);
        // Renamed, blocked or unblocked, closed: missed while away.
        setOpen((o) => withDetails(o, reply));
      }),
      client.on('removed', ({ roomId: r }) => {
        if (r !== roomId) return;
        shownRoom.current = null;
        setOpen(null);
        updateWindow((w) => ({ ...EMPTY_WINDOW, opened: w.opened + 1 }));
        setError('You’ve left this chat because you gave your place at the night back.');
        refreshRooms();
      })
    ];
    return () => offs.forEach((off) => off());
  }, [open?.roomId, refreshRooms, markRead, status, changeMode, setPanel, setMessages, updateWindow, blocks, joins]);

  // Another chat, or none: a reply, an edit, a jump, a search or the emoji
  // picker belong to the one before.
  useEffect(() => {
    roomEpoch.current += 1;
    olderRequest.current = null;
    newerRequest.current = null;
    finding.current = null;
    toNewest.current = false;
    setShowFinding(false);
    changeMode(null);
    setPicking(null);
    setJump(null);
    setJumpedTo('');
    if (panelRef.current === 'messageInfo' || panelRef.current === 'search') setPanel(null);
    // What's typed stays in the box for the next chat, but as plain words:
    // its mentions were of people in the last one.
    if (open?.roomId && open.roomId !== draftRoom.current) {
      draftRoom.current = open.roomId;
      const { text, mentions } = draftStore.get();
      if (mentions.length) draftStore.set({ text, mentions: [] });
    }
    const unsent = open?.roomId && unsentCaptions.current.get(open.roomId);
    if (unsent) {
      unsentCaptions.current.delete(open.roomId);
      draftStore.set(putBack(unsent, draftStore.get()));
    }
  }, [open?.roomId, changeMode, setPanel, draftStore]);

  // Where the list stays as a page goes in above it: { top, height, opened }
  // from before. Set, not added to: the browser may have kept the place itself.
  const keepPlace = useRef(null);
  useLayoutEffect(() => {
    const kept = keepPlace.current;
    const el = listRef.current;
    keepPlace.current = null;
    if (kept && el && kept.opened === win.opened) el.scrollTop = kept.top + el.scrollHeight - kept.height;
  }, [win]);
  // Keeps the list at its newest message as photos load, the window changes
  // size and messages come (lib/chatFoot.js).
  const [foot] = useState(() =>
    chatFoot({
      list: () => listRef.current,
      newest: () => !winRef.current.hasNewer,
      finding: () => Boolean(finding.current),
      smooth: () => !reducedMotion(),
      whenStill: onceSettled,
      onLook: () => lookRef.current()
    })
  );
  // A chat, or another part of it, opens at its newest end, unless it was
  // opened for a message (the jump scrolls to that).
  useLayoutEffect(() => {
    if (!finding.current) foot.put();
  }, [open?.roomId, win.opened, foot]);
  // Keep the newest message in view, if you're near it or have just sent it.
  // Not further back in the chat: each page that loads would carry you along.
  const showNewest = useRef(false);
  const wasNewest = useRef(true);
  // The last page came in below: the end of what was loaded isn't the end any
  // more, and no scroll says so. Before a photo can load (a layout effect),
  // and after the one above, which has put a list opened afresh at its end.
  useLayoutEffect(() => {
    if (!wasNewest.current && !win.hasNewer) foot.landed();
  }, [win.hasNewer, foot]);
  useEffect(() => {
    const following = wasNewest.current && !win.hasNewer && !finding.current;
    wasNewest.current = !win.hasNewer;
    if (showNewest.current || (following && foot.near())) foot.put();
    showNewest.current = false;
  }, [messages, win.hasNewer, foot]);
  // When the list gets shorter (the phone keyboard comes up, the site nav
  // steps aside), stay at the newest message if that's where you were,
  // rather than leaving the latest ones hidden under the composer. And as
  // photos load, which have no height until then.
  useEffect(() => {
    const el = listRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return undefined;
    const onLoad = () => {
      foot.loaded();
      lookRef.current();
    };
    const onResize = () => {
      foot.resized();
      lookRef.current();
    };
    // Scrolling back up, on the way to the newest messages: not going there
    // any more.
    const onMove = (e) => {
      if (!isScrollUp(e)) return;
      foot.moved();
      toNewest.current = false;
    };
    const moves = ['wheel', 'touchmove', 'pointerdown', 'keydown'];
    const observer = new ResizeObserver(onResize);
    el.addEventListener('scroll', foot.scrolled, { passive: true });
    moves.forEach((move) => el.addEventListener(move, onMove, { passive: true }));
    window.addEventListener('resize', onResize);
    el.addEventListener('load', onLoad, true);
    observer.observe(el);
    return () => {
      el.removeEventListener('scroll', foot.scrolled);
      moves.forEach((move) => el.removeEventListener(move, onMove));
      window.removeEventListener('resize', onResize);
      el.removeEventListener('load', onLoad, true);
      observer.disconnect();
      foot.stop();
    };
  }, [open?.roomId, foot]);

  // One page before or after what's loaded; resolves with its messages, or
  // null when there are no more or it failed (the next scroll tries again).
  // One at a time: asking again while one is on its way gets the same answer,
  // so a scroll and a jump to a quote never fetch the same page twice.
  const fetchPage = (request, ask, add) => {
    if (request.current) return request.current;
    const client = clientRef.current;
    const roomId = openRef.current?.roomId;
    if (!client || !roomId || !ask) return Promise.resolve(null);
    const epoch = roomEpoch.current;
    const { breaks } = winRef.current;
    const page = (async () => {
      try {
        const reply = await client.request('history', { roomId, ...ask });
        // The page has gone, or shows another chat: not for this list.
        if (!onScreen(epoch) || request.current !== page) return null;
        add(reply, breaks);
        return reply.messages;
      } catch {
        return null;
      } finally {
        if (request.current === page) request.current = null;
      }
    })();
    request.current = page;
    return page;
  };
  const fetchOlder = () => {
    const { oldest, hasOlder } = winRef.current;
    return fetchPage(olderRequest, hasOlder && oldest ? { before: oldest.createdAt, beforeId: oldest.id } : null, (reply) => {
      const el = listRef.current;
      const before = winRef.current;
      updateWindow((w) => addOlder(w, reply, oldest));
      // The list keeps its place on screen as the page goes in above it.
      if (el && winRef.current !== before) keepPlace.current = { top: el.scrollTop, height: el.scrollHeight, opened: before.opened };
    });
  };
  const fetchNewer = () => {
    const { newest, hasNewer } = winRef.current;
    return fetchPage(newerRequest, hasNewer && newest ? { after: newest.createdAt, afterId: newest.id } : null, (reply, breaks) =>
      updateWindow((w) => addNewer(w, reply, newest, breaks))
    );
  };

  // Near either end of what's loaded: more. Looked at on scrolling, and
  // again after each page, as a tall window may still not be full. Not while
  // out of the room (it's joined again first), or on the way elsewhere.
  const checkEnds = () => {
    const el = listRef.current;
    if (!el || finding.current || toNewest.current) return;
    const { hasNewer, away } = winRef.current;
    look();
    if (el.scrollTop < 60) fetchOlder();
    if (hasNewer && !away && toEnd(el) < Math.max(el.clientHeight, 400)) fetchNewer();
  };
  // What's below the part on screen: whether that's far, and how many new
  // messages. Once they've all been on it, the chat's read. Looked at as it's
  // scrolled, and as the list or its place changes (a message, a photo).
  const look = () => {
    const el = listRef.current;
    if (!el || !seen.current || finding.current || covered(el)) return;
    setScrolledUp(toEnd(el) > el.clientHeight * 1.5);
    const before = belowRef.current || unseen(winRef.current, seen.current, me.id);
    const foot = el.getBoundingClientRect().bottom + 1;
    seen.current = seenNow(winRef.current, seen.current, (m) => {
      const row = document.getElementById(`msg-${m.id}`)?.getBoundingClientRect();
      return Boolean(row) && row.top + Math.min(row.height, SEEN_PX) <= foot;
    });
    belowRef.current = unseen(winRef.current, seen.current, me.id);
    setBelow(belowRef.current);
    if (before && !belowRef.current && openRef.current) markRead(openRef.current.roomId);
  };
  const lookRef = useRef(look);
  lookRef.current = look;
  const checkEndsRef = useRef(checkEnds);
  checkEndsRef.current = checkEnds;
  useEffect(() => {
    lookRef.current();
    const el = listRef.current;
    if (el && (win.hasNewer || el.scrollHeight <= el.clientHeight)) checkEndsRef.current();
  }, [win]);

  // To the newest messages: by scrolling, or from an older part of the chat,
  // where they're loaded first. Offline, it happens on reconnecting
  // (`rejoined`), with whatever's been sent meanwhile.
  const goToNewest = async () => {
    settling.current?.();
    if (!winRef.current.hasNewer) {
      foot.go();
      return;
    }
    const client = clientRef.current;
    const roomId = openRef.current?.roomId;
    if (toNewest.current || !client || !roomId) return;
    const epoch = roomEpoch.current;
    const { breaks } = winRef.current;
    toNewest.current = true;
    // A jump still on its way isn't wanted any more.
    finding.current = null;
    setShowFinding(false);
    if (client.status !== 'ready') return;
    try {
      const reply = await client.request('history', { roomId });
      if (!onScreen(epoch) || !toNewest.current) return;
      updateWindow((w) => (w.hasNewer ? openLatest(w, reply, breaks) : w));
    } catch (e) {
      // Offline: `rejoined` does it. Otherwise the button's there to try again.
      if (e.code !== 'disconnected' && onScreen(epoch)) toNewest.current = false;
    }
  };
  // There: the list was opened afresh at its newest end, or a page that was
  // already on its way got to it first.
  useEffect(() => {
    if (!toNewest.current) return;
    toNewest.current = false;
    foot.put();
    checkEndsRef.current();
  }, [win.opened, win.hasNewer, foot]);
  // The newest messages reached (again): they're read.
  const wasBack = useRef(false);
  useEffect(() => {
    if (wasBack.current && !win.hasNewer && openRoomId) markRead(openRoomId);
    wasBack.current = win.hasNewer;
  }, [win.hasNewer, openRoomId, markRead]);

  // Your own message, just sent: always shown, even if you'd scrolled up.
  const addSent = (optimistic) => {
    settling.current?.();
    showNewest.current = !winRef.current.hasNewer;
    updateWindow((w) => receive(w, optimistic));
    if (winRef.current.hasNewer) goToNewest();
  };

  // Opens the chat at a message (a quote's original, or a search result):
  // scrolled to and washed gold for a moment. Not loaded, the messages around
  // it are; a server too old for that gets earlier pages until it's there (up
  // to JUMP_PAGES). It stops if the page goes, another chat opens, or another
  // message is asked for meanwhile.
  const openMessage = async (id) => {
    const client = clientRef.current;
    const roomId = openRef.current?.roomId;
    const epoch = roomEpoch.current;
    if (!mounted.current || !client || !roomId || finding.current?.id === id) return;
    toNewest.current = false;
    setError(null);
    const mine = { id };
    finding.current = mine;
    const current = () => onScreen(epoch) && finding.current === mine;
    const loaded = () => messagesRef.current.some((m) => m.id === id);
    if (loaded()) {
      setShowFinding(false);
      setJump({ id, at: Date.now() });
      return;
    }
    const { breaks } = winRef.current;
    setShowFinding(true);
    let failure = null;
    try {
      if (client.canSearch) {
        const reply = await client.request('history', { roomId, around: id });
        if (!current()) return;
        updateWindow((w) => openAround(w, reply, breaks));
      } else {
        for (let page = 0; page < JUMP_PAGES && !loaded(); page += 1) {
          const older = await fetchOlder();
          if (!current()) return;
          if (!older) break;
        }
      }
    } catch (e) {
      failure = e;
    }
    if (!current()) return;
    if (loaded()) {
      setJump({ id, at: Date.now(), straight: true });
      return;
    }
    endJump();
    setError(
      !failure || failure.code === 'not_found'
        ? 'Couldn’t find that message'
        : `Couldn’t open that message. ${failure.code === 'rate_limited' ? 'Try again in a moment.' : 'Check your connection, then try again.'}`
    );
  };
  // Got there, or can't.
  const endJump = () => {
    finding.current = null;
    setShowFinding(false);
    look();
    if (openRef.current) markRead(openRef.current.roomId);
  };
  // One you've blocked can't be opened.
  const openQuote = (message) => {
    const quote = message.replyTo;
    if (quote?.id && !quote.blocked) openMessage(quote.id);
  };

  // The jump itself, once the original is on the page. A deleted one isn't
  // washed. One that's just been loaded is gone to straight away, before the
  // page is painted.
  useLayoutEffect(() => {
    if (!jump) return;
    setJump(null);
    const target = messagesRef.current.find((m) => m.id === jump.id);
    const washed = Boolean(target) && !target.deleted;
    const el = target ? document.getElementById(`msg-${target.id}`) : null;
    settling.current?.();
    if (el) {
      foot.left();
      el.scrollIntoView({ block: 'center', behavior: jump.straight || reducedMotion() ? 'auto' : 'smooth' });
      if (jump.straight) settling.current = holdInView(listRef.current, el);
    }
    // Off first, so a second jump to the same message washes it again.
    setHighlight(null);
    clearTimeout(highlightTimer.current);
    unsettle.current?.();
    // Once it's in view: a long scroll would use up the wash on the way.
    if (el && listRef.current) {
      unsettle.current = onceSettled(listRef.current, () => {
        foot.landed();
        if (!washed) return;
        setHighlight({ id: jump.id, at: jump.at });
        highlightTimer.current = setTimeout(() => setHighlight(null), HIGHLIGHT_MS);
      });
    }
    setJumpedTo(washed ? `${target.sender?.name || 'Message'}, ${when(target.createdAt)}: ${quoteOf(target)}` : 'That message was deleted');
    endJump();
    // Only for a new jump: it reads the latest list itself.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [jump]);

  // Search inside the open chat: a panel beside the conversation, or the
  // whole screen on a phone, decided as it opens. Opening it marks nothing
  // read and leaves the chat where it is.
  const openSearch = useCallback(() => {
    if (panelRef.current === 'search') {
      searchRef.current?.focus();
      return;
    }
    setSearchSheet(narrowScreen());
    setPanel('search');
  }, [setPanel]);
  const pickResult = (message) => {
    if (searchSheet || !roomBeside()) setPanel(null);
    openMessage(message.id);
  };
  // Ctrl-F (⌘F on a Mac) in an open chat opens it, or goes back to its field.
  // Pressed in that field, it's the browser's own search of the page.
  const searchable = Boolean(open) && canSearch;
  useEffect(() => {
    if (!searchable) return undefined;
    const onKeyDown = (e) => {
      if (e.defaultPrevented || !isSearchKey(e, isMac(navigator))) return;
      if (panelRef.current === 'newChat' || panelRef.current === 'newGroup') return;
      const modal = [...document.querySelectorAll('dialog[open]')].some((d) => d.matches(':modal'));
      if (modal || searchRef.current?.hasFocus()) return;
      e.preventDefault();
      openSearch();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [searchable, openSearch]);

  const [photo, setPhoto] = useState(null); // open full screen (PhotoViewer)
  // What came under a panel, a photo or the emoji picker (`covered`) is on
  // screen now.
  useEffect(() => lookRef.current(), [panel, photo, picking]);
  const [query, setQuery] = useState('');
  const [folder, setFolder] = useState('active');
  const [attaching, setAttaching] = useState(false);
  const fileRef = useRef(null);
  const needle = query.trim().toLowerCase();
  const inFolder = FOLDERS.find((f) => f.key === folder).match;
  // A search looks through every chat, whichever folder is on.
  const shownRooms = rooms.filter((r) => (needle ? titleOf(r).toLowerCase().includes(needle) : inFolder(r)));
  const folderCount = (key) => rooms.filter(FOLDERS.find((f) => f.key === key).match).length;

  // Night chats: covers, venue and how many are going (one request whenever
  // the nights or their covers change). Until it arrives, the room's own cover photo.
  const [nights, setNights] = useState({});
  const nightsNow = useMemo(() => nightsKey(rooms), [rooms]);
  useEffect(() => {
    const ids = JSON.parse(nightsNow).map(([eventId]) => eventId);
    if (!ids.length) return undefined;
    let cancelled = false;
    fetch(`/api/v1/me/chat-nights?ids=${encodeURIComponent(ids.join(','))}`, { cache: 'no-store' })
      .then((res) => (res.ok ? res.json() : null))
      .then((json) => !cancelled && json?.nights && setNights(json.nights))
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [nightsNow]);
  const coverFor = (room) =>
    (room?.eventId && nights[room.eventId]?.cover) ||
    (room?.coverImageUrl ? { url: room.coverImageUrl, focus: { x: 50, y: 50 }, mobileFocus: null } : null);

  // The message being replied to, if any (taken when it's sent), and the end
  // of that reply once it has gone.
  const replyingTo = () => (modeRef.current?.kind === 'reply' ? modeRef.current.message : undefined);
  const endReply = (message) => {
    if (message && modeRef.current?.kind === 'reply' && modeRef.current.message.id === message.id) changeMode(null);
  };

  // What's been typed as a message: the box, or while an edit is open in the
  // box, what was put aside for it (never the edit's words, which belong to
  // another message). setDraft changes whichever it is.
  const draft = () => (modeRef.current?.kind === 'edit' ? draftBeforeEdit.current || EMPTY_DRAFT : draftStore.get());
  const setDraft = (next) => {
    if (modeRef.current?.kind === 'edit') draftBeforeEdit.current = next;
    else draftStore.set(next);
  };

  // Photos go up through the website first (stored privately), then send.
  const sendPhoto = async (file) => {
    const client = clientRef.current;
    const roomId = openRef.current?.roomId;
    if (!file || !client || !roomId || !canSendPhotos(openRef.current.kind)) return;
    // Who it replies to is settled now; an edit started during the upload
    // doesn't change it.
    const replyToMessage = replyingTo();
    const epoch = roomEpoch.current;
    // Whatever's been typed goes with the photo, as its caption. It's taken
    // now: by the time the photo is up, the box may hold the next message, or
    // words for another chat.
    const caption = draft();
    const { body, mentions } = trimDraft(caption);
    setDraft(EMPTY_DRAFT);
    setAttaching(true);
    try {
      const form = new FormData();
      form.append('file', file);
      const res = await fetch('/api/v1/chat/images', { method: 'POST', body: form });
      const json = await res.json().catch(() => null);
      if (!res.ok) throw new Error(json?.error || 'Couldn’t send the photo.');
      const optimistic = client.send(roomId, { body: body || undefined, mentions, imageUrl: json.imageUrl, replyToMessage });
      if (onScreen(epoch)) {
        addSent({ ...optimistic, localUri: URL.createObjectURL(file) });
        endReply(replyToMessage);
      }
    } catch (err) {
      setError(friendlyError(err));
      // Its words go back in the box, or wait for this chat to be opened
      // again: they were never meant for another one.
      if (openRef.current?.roomId === roomId && draftRoom.current === roomId) setDraft(putBack(caption, draft()));
      else unsentCaptions.current.set(roomId, putBack(unsentCaptions.current.get(roomId) || EMPTY_DRAFT, caption));
    } finally {
      setAttaching(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const sendLocation = () => {
    const client = clientRef.current;
    if (!client || !open || !navigator.geolocation) return setError('Location isn’t available in this browser.');
    setAttaching(true);
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        setAttaching(false);
        if (!window.confirm('Share your current location in this chat?')) return;
        const location = { latitude: coords.latitude, longitude: coords.longitude, name: null };
        const replyToMessage = replyingTo();
        addSent(client.send(open.roomId, { location, replyToMessage }));
        endReply(replyToMessage);
      },
      () => {
        setAttaching(false);
        setError('Allow location access for this site to share where you are.');
      },
      { enableHighAccuracy: false, timeout: 15000 }
    );
  };

  // Saves an edit: the same words again just leave edit mode (nothing is
  // sent). Refused, it stays in edit mode with what was typed, and says why.
  const saveEdit = async (message, { body, mentions }) => {
    const client = clientRef.current;
    const latest = messagesRef.current.find((m) => m.id === message.id) || message;
    if (editUnchanged(latest, body) && sameMentions(latest.mentions, mentions)) {
      changeMode(null);
      return;
    }
    // A ref too: a quick second click or Enter comes before the render that
    // disables Save.
    if (!client || !canSaveEdit(latest, body) || savingRef.current) return;
    savingRef.current = true;
    setSaving(true);
    try {
      await client.edit(message.id, body, mentions);
      if (modeRef.current?.kind === 'edit' && modeRef.current.message.id === message.id) changeMode(null);
    } catch (err) {
      setError(`Couldn’t save your edit. ${editError(err)}`);
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  const send = (e) => {
    e?.preventDefault();
    const client = clientRef.current;
    if (!client || !open) return;
    const { body, mentions } = trimDraft(draftStore.get());
    if (modeRef.current?.kind === 'edit') {
      saveEdit(modeRef.current.message, { body, mentions });
      inputRef.current?.focus();
      return;
    }
    if (!body) return;
    const replyToMessage = replyingTo();
    addSent(client.send(open.roomId, { body, mentions, kind: announce ? 'announce' : 'send', replyToMessage }));
    draftStore.set(EMPTY_DRAFT);
    setAnnounce(false);
    endReply(replyToMessage);
    // Keep the keyboard up for the next message.
    inputRef.current?.focus();
  };

  // Your last message that can be edited (↑ in an empty box). Not further
  // back in the chat: your last one there isn't your last.
  const lastEditable = () => {
    if (winRef.current.hasNewer) return null;
    const list = messagesRef.current;
    for (let i = list.length - 1; i >= 0; i -= 1) if (canEdit(list[i], me.id, openRef.current)) return list[i];
    return null;
  };

  // Keys in the message box, after its own (Enter, and the list of people to
  // mention: MessageBox).
  const onKeyDown = (e) => {
    // Escape cancels a reply or an edit, once nothing is open over the
    // chat: an open popup or panel closes first (the Escape handler above).
    if (e.key === 'Escape' && modeRef.current && !document.querySelector(`${POPS}[open]`) && !panelRef.current) {
      e.preventDefault();
      changeMode(null);
      return;
    }
    // ↑ in an empty box edits your last message (with a keyboard and mouse).
    if (e.key === 'ArrowUp' && !draftStore.get().text && !modeRef.current && !e.shiftKey && !e.altKey && !e.metaKey && !e.ctrlKey && finePointer()) {
      const last = lastEditable();
      if (last) {
        e.preventDefault();
        startEdit(last);
      }
    }
  };

  const onTyping = () => {
    // An edit isn't a new message: no "is typing".
    if (modeRef.current?.kind === 'edit') return;
    const now = Date.now();
    if (open && now - lastTyping.current > 2500) {
      lastTyping.current = now;
      clientRef.current?.raw({ type: 'typing', roomId: open.roomId });
    }
  };

  // A message menu's action, after the site's own "Are you sure?".
  const act = async (type, payload, ask, event) => {
    const menu = event?.currentTarget?.closest?.('details');
    if (menu) {
      menu.removeAttribute('open');
      menu.querySelector('summary')?.focus();
    }
    if (ask && !(await confirmIt(ask))) return;
    try {
      await clientRef.current.request(type, payload);
      // Its menu has gone, and the keyboard's place on the page with it.
      if (type === 'delete' && finePointer()) inputRef.current?.focus();
    } catch (e) {
      setError(friendlyError(e));
    }
  };

  // Blocks or unblocks someone, from a message's menu, chat info or the foot
  // of the chat. `blocksChanged` does the rest.
  const setBlocked = async (member, blocked, { foot: fromFoot = false } = {}) => {
    if (blockingRef.current) return;
    if (blocked && !(await confirmIt(blockQuestion(member.name, { inChat: true })))) return;
    if (blockingRef.current) return;
    blockingRef.current = true;
    setBlocking({ id: member.id, blocked });
    const slow = blocked ? setTimeout(() => setBlocking({ id: member.id, blocked, slow: member.name }), 400) : null;
    try {
      await requestBlock(clientRef.current, { userId: member.id, blocked });
      setToFoot(fromFoot);
      setError(null);
      blocks.set(member.id, blocked);
      tellOtherTabs({ by: me.id, userId: member.id, blocked });
    } catch (e) {
      const said = blockError(e, { name: member.name, blocked });
      unsureBlock.current = e.unsure ? { id: member.id, said } : null;
      setError(said);
      if (e.unsure) blocks.sync();
    } finally {
      clearTimeout(slow);
      blockingRef.current = false;
      setBlocking(null);
    }
  };

  // You've blocked or unblocked someone, here or anywhere else. Blocked, all
  // that's theirs goes at once: messages, search results, their read. In a DM
  // with them there are no receipts and no message box now either. Then the
  // chat is joined again, for what only the server knows: the reactions, who
  // could read your message, whether you can post, and an unblocked member's
  // messages.
  blocksChanged.current = ({ added, removed, first }) => {
    setBlockedIds(blocks.ids);
    const unsure = unsureBlock.current;
    if (unsure && (added.includes(unsure.id) || removed.includes(unsure.id))) {
      unsureBlock.current = null;
      setError((shown) => (shown === unsure.said ? null : shown));
    }
    const before = winRef.current;
    const theirs = (m) => added.includes(m?.sender?.id);
    updateWindow((w) => w);
    searchRef.current?.drop(theirs);
    if (added.length) {
      setTyping(null);
      setReadStates((list) => added.reduce(dropReadState, list));
      setPhoto((shown) => (added.includes(shown?.senderId) ? null : shown));
      if (theirs(modeRef.current?.message) || added.some((id) => isWith(openRef.current, id))) changeMode(null);
      if (panelRef.current === 'messageInfo' && theirs(before.messages.find((m) => m.id === infoTargetRef.current?.messageId))) setPanel(null);
      setOpen((o) => added.reduce(afterBlocking, o));
    }
    // Blocks from before the page opened: the chat came without them.
    if (first && winRef.current === before) return;
    refreshRooms({ now: true });
    const client = clientRef.current;
    const roomId = openRef.current?.roomId;
    if (!client) return;
    joins.changed(client.nextRef, removed.length > 0);
    if (!roomId) return;
    if ([...added, ...removed].some((id) => isWith(openRef.current, id))) setUnblocked(removed.includes(openRef.current.otherUserId));
    // Offline, or out of sight a while: it's joined again on coming back.
    if (client.status === 'ready' && client.joined.has(roomId) && !client.hidden.has(roomId)) client.rejoin(roomId);
  };
  // Unblocked, but joining the chat again was refused (the server had a
  // moment): asked again until it answers, as the message box waits for it.
  useEffect(() => {
    if (!unblocked) return;
    const again = setInterval(() => {
      const client = clientRef.current;
      const roomId = openRef.current?.roomId;
      if (roomId && client?.status === 'ready' && client.joined.has(roomId) && !client.hidden.has(roomId)) client.rejoin(roomId);
    }, 5000);
    return () => clearInterval(again);
  }, [unblocked]);
  useEffect(() => {
    if (!toFoot || unblocked) return;
    setToFoot(false);
    // Only if the keyboard's place went with the button.
    if (document.activeElement && document.activeElement !== document.body) return;
    const foot = inputRef.current || unblockRef.current || readOnlyRef.current;
    // On a touch screen the message box would bring its keyboard up.
    if (foot !== inputRef.current || finePointer()) foot?.focus();
  }, [toFoot, unblocked]);

  // Reactions: not on group events, deleted or unsent messages, and only
  // where the member can post. That's the same rule as replying (canReplyTo).
  const canReact = (message) => canReplyTo(message, open);
  const changeReactions = (messageId, change) =>
    setMessages((list) => {
      const message = list.find((m) => m.id === messageId);
      return message ? applyReaction(list, { messageId, reactions: change(message.reactions) }) : list;
    });
  // One reaction per member: picking another replaces it, picking yours
  // again takes it off. Shown at once; put back if the server says no, but
  // only if nothing newer (the server's own summary) has replaced the guess.
  // Resolves true when the server took it (false: nothing to do, or refused).
  const react = (message, picked) => {
    const client = clientRef.current;
    const latest = messagesRef.current.find((m) => m.id === message.id) || message;
    if (!client || !canReplyTo(latest, openRef.current)) return Promise.resolve(false);
    const previous = latest.reactions?.mine ?? null;
    const next = nextReaction(previous, picked);
    if (next === previous) return Promise.resolve(false);
    changeReactions(message.id, (summary) => optimisticReaction(summary, next, summary?.mine ?? null));
    return client.react(message.id, next).then(
      () => true,
      (err) => {
        changeReactions(message.id, (summary) => ((summary?.mine ?? null) === next ? optimisticReaction(summary, previous, next) : summary));
        setError(`${next === null ? 'Couldn’t remove your reaction.' : 'Couldn’t react.'} ${reactionError(err)}`);
        return false;
      }
    );
  };
  // Message info's "remove" on your own reaction: through react() when this
  // browser knows which it is (so the pill changes at once), else straight to
  // the server. Message info then asks the server what's true.
  const removeReaction = (messageId) => {
    const latest = messagesRef.current.find((m) => m.id === messageId);
    if (latest?.reactions?.mine) return react(latest, latest.reactions.mine);
    const client = clientRef.current;
    if (!client) return Promise.resolve(false);
    return client.react(messageId, null).then(
      () => true,
      (err) => {
        setError(`Couldn’t remove your reaction. ${reactionError(err)}`);
        return false;
      }
    );
  };

  // Message info (the receipt line, Info in your own message's menu, or a
  // pill: `section: 'reactions'`). A sheet on a phone, a panel beside the
  // chat on a computer, decided as it opens.
  const openMessageInfo = (message, section = null) => {
    if (!message?.id || message.status) return;
    setInfoTarget({ messageId: message.id, section, mine: message.sender?.id === me.id, sheet: narrowScreen() });
    setPanel('messageInfo');
  };
  const closeMessageInfo = () => setPanel(null);
  const openEmojiPicker = (message) => {
    setPickerWanted(true);
    setPicking(message.id);
  };
  const pickingMessage = picking ? messages.find((m) => m.id === picking) || null : null;

  // Reply (the toolbar or the menu): the strip above the box says to whom,
  // and the next message sent quotes it.
  const startReply = (message) => {
    if (!canReplyTo(message, openRef.current)) return;
    changeMode({ kind: 'reply', message });
  };
  // Edit: the box fills with its words (a photo's caption) until it's saved
  // or cancelled, then what was typed before comes back.
  const startEdit = (message) => {
    if (!canEdit(message, me.id, openRef.current)) return;
    setAnnounce(false);
    setAttachOpen(false);
    changeMode({ kind: 'edit', message });
  };
  // Takes the link card off your own message at once; it comes back if the
  // server says no.
  const removePreview = (message) => {
    const client = clientRef.current;
    if (!client) return;
    const card = message.preview;
    setMessages((list) => applyPreview(list, { messageId: message.id, preview: null }));
    client.removePreview(message.id).catch((err) => {
      setMessages((list) => {
        const now = list.find((m) => m.id === message.id);
        return now && !now.preview ? applyPreview(list, { messageId: message.id, preview: card }) : list;
      });
      setError(`Couldn’t remove the preview. ${removePreviewError(err)}`);
    });
  };
  const copyText = async (message) => {
    try {
      await navigator.clipboard.writeText(message.body || '');
    } catch {
      setError('Couldn’t copy that message.');
    }
  };

  // A message's menu, in the app's order: Message info (Info, your own
  // messages) goes after Remove preview.
  const messageMenuItems = (m) => {
    if (m.deleted || m.status) return [];
    const mine = m.sender?.id === me.id;
    const items = [];
    if (canReplyTo(m, open)) items.push({ key: 'reply', label: 'Reply', run: () => startReply(m) });
    if (m.body) items.push({ key: 'copy', label: 'Copy', run: () => copyText(m) });
    if (canEdit(m, me.id, open)) items.push({ key: 'edit', label: 'Edit', run: () => startEdit(m) });
    if (canRemovePreview(m, me.id)) items.push({ key: 'remove-preview', label: 'Remove preview', run: () => removePreview(m) });
    if (mine) items.push({ key: 'info', label: 'Info', run: () => openMessageInfo(m) });
    if (!mine && m.sender) {
      items.push({
        key: 'report',
        label: 'Report this message',
        run: () => setReporting(m)
      });
      items.push({
        key: 'block',
        label: blocking?.id === m.sender.id ? 'Blocking…' : `Block ${m.sender.name}`,
        run: () => setBlocked(m.sender, true, { foot: true })
      });
    }
    if (mine || (me.isAdmin && open?.kind === 'EVENT')) {
      items.push({
        key: 'delete',
        label: mine ? 'Delete' : 'Remove this message',
        danger: true,
        run: () =>
          act(
            'delete',
            { messageId: m.id },
            mine
              ? { title: 'Delete this message for everyone?', action: 'Delete', danger: true }
              : {
                  title: `Remove ${m.sender?.name ? `${m.sender.name}’s` : 'this'} message?`,
                  body: `It’s taken out of ${openTitle} for everyone in the chat, and can’t be put back.${quoteOf(m) ? ` “${quoteOf(m)}”` : ''}`,
                  action: 'Remove it',
                  danger: true
                }
          )
      });
    }
    return items;
  };

  // Press and hold a message on a touch screen (or right-click it with a
  // mouse) to open its menu. The lift of the finger that follows a long
  // press isn't a click on whatever is under it.
  const press = useRef(null);
  const openMenuFor = (id) => {
    const menu = document.getElementById(`more-${id}`);
    if (!menu) return false;
    closePops(menu);
    menu.open = true;
    return true;
  };
  // The click from the lift (if the browser sends one) comes before any new
  // touch, so the next pointerdown ends the swallowing: the first tap in the
  // sheet always counts. Should no click come, it also ends a moment after
  // the finger lifts.
  const swallowNextClick = () => {
    let timer = null;
    const release = () => {
      clearTimeout(timer);
      document.removeEventListener('click', swallow, { capture: true });
      document.removeEventListener('pointerdown', release, { capture: true });
      document.removeEventListener('pointerup', lifted, { capture: true });
      document.removeEventListener('touchend', lifted, { capture: true });
    };
    const swallow = (e) => {
      e.preventDefault();
      e.stopPropagation();
      release();
    };
    const lifted = () => {
      clearTimeout(timer);
      timer = setTimeout(release, 400);
    };
    document.addEventListener('click', swallow, { capture: true });
    document.addEventListener('pointerdown', release, { capture: true });
    document.addEventListener('pointerup', lifted, { capture: true });
    document.addEventListener('touchend', lifted, { capture: true });
  };
  const pressHandlers = (m) => ({
    onPointerDown: (e) => {
      if (e.pointerType !== 'touch') return;
      clearTimeout(press.current?.timer);
      const start = { x: e.clientX, y: e.clientY };
      start.timer = setTimeout(() => {
        press.current = null;
        if (openMenuFor(m.id)) swallowNextClick();
      }, LONG_PRESS_MS);
      press.current = start;
    },
    onPointerMove: (e) => {
      const p = press.current;
      if (p && Math.hypot(e.clientX - p.x, e.clientY - p.y) > 10) {
        clearTimeout(p.timer);
        press.current = null;
      }
    },
    onPointerUp: () => {
      clearTimeout(press.current?.timer);
      press.current = null;
    },
    onPointerCancel: () => {
      clearTimeout(press.current?.timer);
      press.current = null;
    },
    onContextMenu: (e) => {
      // Selected words or a link: the browser's own menu (copy, open link).
      const selection = window.getSelection?.();
      if (selection && !selection.isCollapsed && e.currentTarget.contains(selection.anchorNode)) return;
      if (e.target.closest?.('a') && !window.matchMedia('(hover: none)').matches) return;
      if (openMenuFor(m.id)) e.preventDefault();
    }
  });
  useEffect(() => () => clearTimeout(press.current?.timer), []);

  const toggleMute = async () => {
    try {
      // The `muted` event that follows changes the chat and the list.
      await clientRef.current.mute(open.roomId, !open.muted);
    } catch (e) {
      setError(friendlyError(e));
    }
  };

  const openRoomInfo = open ? rooms.find((r) => r.id === open.roomId) || null : null;
  const openTitle = useMemo(() => {
    if (!open) return '';
    const room = rooms.find((r) => r.id === open.roomId);
    return (room && titleOf(room)) || titleOf({ kind: open.kind, title: open.title }) || 'Chat';
  }, [open, rooms]);

  // Read receipts: the line under your latest sent message, if any
  // (lib/chatReceipts.js: none before the launch, in a blocked DM, or
  // from a server that doesn't send them; only "Sent" with your receipts off).
  const receiptsOn = chatUser?.readReceipts !== false;
  const receipt = useMemo(() => {
    // Not further back in the chat: your latest there isn't your latest.
    const target = open && !win.hasNewer ? latestOwnMessage(messages, me.id) : null;
    const result =
      target &&
      receiptLine({
        message: target,
        roomKind: open.kind,
        readStates,
        audience: open.audience,
        myId: me.id,
        readReceiptsFrom: open.readReceiptsFrom,
        receiptsOn
      });
    return result ? { messageId: target.id, text: result.text } : null;
  }, [open, messages, win.hasNewer, readStates, me.id, receiptsOn]);
  const openOther = open?.kind === 'DIRECT' ? openRoomInfo?.other : null;
  const otherName = openOther?.name || 'this member';
  const unblocking = unblocked || (blocking?.id === open?.otherUserId && blocking?.blocked === false);
  const directLine =
    open?.kind === 'DIRECT' ? directFoot({ blocked: blockedIds.has(open.otherUserId), unblocking, status: blocksStatus }) : null;
  const openEventId = open?.eventId || openRoomInfo?.eventId || null;
  const openNight = openEventId ? nights[openEventId] || null : null;
  const openCover = open?.kind === 'EVENT' ? coverFor(openRoomInfo || { eventId: openEventId }) : null;
  const openSlug = openNight?.slug || openRoomInfo?.slug || null;
  const tonightNight =
    open?.kind === 'EVENT' && (openNight?.startTime || openRoomInfo?.startTime)
      ? {
          title: openNight?.title || openTitle,
          startTime: openNight?.startTime || openRoomInfo?.startTime,
          location: openNight?.location || null
        }
      : null;
  const subtitle = !open
    ? ''
    : open.kind === 'EVENT'
      ? open.closed
        ? 'This chat has closed. You can still read it.'
        : Number.isInteger(openNight?.going) && openNight.going > 0
          ? `${openNight.going} ${openNight.going === 1 ? 'gent' : 'gents'} going`
          : 'Everyone going to this night'
      : open.kind === 'COMMUNITY'
        ? 'Everyone at Manchester Gents'
        : open.kind === 'GROUP'
          ? open.regarding
            ? `About ${open.regarding.title}`
            : 'Group chat'
          : 'Only the two of you see these messages';
  // Deleted messages stay, saying so.
  const shown = messages;
  const editing = mode?.kind === 'edit';
  // Message info, while it's open.
  const showInfo = panel === 'messageInfo' && Boolean(open && infoTarget);
  const infoMessage = showInfo ? messages.find((m) => m.id === infoTarget.messageId) || null : null;
  const infoReceipts =
    showInfo &&
    infoTarget.mine &&
    Boolean(infoMessage) &&
    receiptsApply({ message: infoMessage, myId: me.id, readReceiptsFrom: open.readReceiptsFrom, audience: open.audience, receiptsOn });

  const showSearch = panel === 'search' && searchable;

  // A message menu opens over the bubble, upwards in the lower half of the
  // list and from the right edge when there isn't room to the right, so it's
  // never cut off. On touch screens it's a sheet at the bottom instead (CSS).
  const placeMenu = (e) => {
    const menu = e.currentTarget;
    // The toolbar stays in view while one of its popups is open (for
    // browsers without :has()).
    const tools = menu.closest('[data-tools]');
    if (tools) tools.toggleAttribute('data-open', Boolean(tools.querySelector('details[open]')));
    if (!menu.open) return;
    const list = listRef.current;
    const panel = menu.querySelector('div');
    if (!list || !panel) return;
    const box = list.getBoundingClientRect();
    const at = menu.getBoundingClientRect();
    menu.dataset.up = at.top - box.top > box.height / 2 ? 'true' : 'false';
    const width = panel.offsetWidth || 200;
    menu.dataset.align = at.left + width > box.right - 8 ? 'end' : 'start';
  };

  // A message's toolbar floats beside the bubble, on the side away from the
  // sender, and takes no room in the row. Before it shows (on hover or focus)
  // this checks there's room there inside the list; if not (a narrow window,
  // a wide bubble) it goes above the bubble instead (data-above, CSS).
  const placeTools = (e, mine) => {
    const tools = e.currentTarget.querySelector('[data-bubble-row] > [data-tools]');
    const list = listRef.current;
    if (!tools || !list) return;
    const row = tools.parentElement.getBoundingClientRect();
    const box = list.getBoundingClientRect();
    const left = box.left + list.clientLeft + 4;
    const right = left + list.clientWidth - 8;
    // Shown, it has the gap on its near side (a clear border it hasn't got yet).
    const width = tools.offsetWidth + TOOLS_GAP;
    const fits = mine ? row.left - width >= left : row.right + width <= right;
    tools.toggleAttribute('data-above', !fits);
  };

  // Not connected, but trying (signed out, it isn't).
  const waiting = status !== 'ready' && status !== 'unauthorized';
  // For a while now, not just a blip: the line over the message box.
  const [offline, setOffline] = useState(false);
  const [line] = useState(() => offlineLine({ onChange: setOffline }));
  useEffect(() => line.set(waiting), [line, waiting]);
  useEffect(() => () => line.stop(), [line]);

  if (!configured) {
    return (
      <main className={styles.unavailable}>
        <h1 className={styles.unavailableTitle}>Chats</h1>
        <p>Chat isn’t switched on yet. Set CHAT_SERVER_URL on the website to connect it.</p>
      </main>
    );
  }

  const errorLine = (className) =>
    error ? (
      <p className={className} role="alert">
        {error}{' '}
        <button type="button" onClick={() => setError(null)}>
          Dismiss
        </button>
      </p>
    ) : null;

  return (
    <main
      className={`${styles.app} ${open || panel ? styles.hasOpen : ''} ${panel === 'info' && open ? styles.infoOpen : ''} ${
        showInfo && !infoTarget.sheet ? styles.messageInfoOpen : ''
      } ${showSearch && !searchSheet ? styles.searchOpen : ''}`}
    >
      {confirmDialog}
      <ReadReceiptsNote chatUser={chatUser} onSaved={(settings) => setChatUser((u) => (u ? { ...u, ...settings } : u))} onError={setError} />
      <aside className={styles.sidebar} aria-label="Your chats">
        <div className={styles.sidebarHead}>
          <h1>Chats</h1>
          <button type="button" className={styles.composeButton} onClick={() => setPanel('newChat')} aria-label="New message" title="New message">
            <svg
              viewBox="0 0 24 24"
              width="20"
              height="20"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.7"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M11 4H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-5" />
              <path d="M18.4 2.6a2 2 0 0 1 2.9 2.9L12 14.8l-3.6.9.9-3.6z" />
            </svg>
          </button>
        </div>
        <div className={styles.searchRow}>
          <SearchField
            action={null}
            id="chat-search"
            label="Search chats"
            placeholder="Search chats"
            className={styles.searchBox}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
        <Chips
          className={styles.chips}
          label="Show"
          current={needle ? null : folder}
          items={FOLDERS.map((f) => ({
            key: f.key,
            label: f.label,
            count: f.key !== 'active' && folderCount(f.key) ? folderCount(f.key) : null,
            onClick: () => {
              setQuery('');
              setFolder(f.key);
            }
          }))}
        />
        {waiting ? <p className={styles.status}>{status === 'connecting' ? 'Connecting…' : 'Offline. Reconnecting…'}</p> : null}
        {/* After the read receipts note, which comes first (it needs the chat server's `ready`). */}
        <NotificationsBanner userId={me.id} waiting={!chatUser || chatUser.readReceiptsNoteSeen === false} />

        {shownRooms.length ? (
          <ul className={styles.rooms} aria-label={needle ? 'Chats that match' : `${FOLDERS.find((f) => f.key === folder).label} chats`}>
            {shownRooms.map((room) => {
              const unread = isWaiting(room);
              const active = open?.roomId === room.id;
              return (
                <li key={room.id}>
                  <button
                    type="button"
                    onClick={() => openRoom({ roomId: room.id })}
                    className={`${styles.room} ${active ? styles.roomActive : ''}`}
                    aria-current={active ? 'true' : undefined}
                  >
                    <RoomThumb room={room} cover={room.kind === 'EVENT' ? coverFor(room) : null} />
                    <span className={styles.roomText}>
                      <b className={styles.roomTitle}>{titleOf(room)}</b>
                      <span className={`${styles.roomPreview} ${unread ? styles.roomPreviewUnread : ''}`}>
                        {lastSaidBy(room, chatUser?.id || me.id)}
                        {preview(room)}
                      </span>
                    </span>
                    <span className={styles.roomMeta}>
                      <span className={styles.roomWhen}>
                        {room.muted ? <MutedIcon /> : null}
                        {room.lastMessageAt ? <span>{when(room.lastMessageAt)}</span> : null}
                      </span>
                      {/* "@": an unread message mentions you, gold even when muted. */}
                      {room.unreadMentions > 0 || room.unread > 0 ? (
                        <span className={styles.badges}>
                          {room.unreadMentions > 0 ? (
                            <span className={styles.badge} role="img" aria-label="You were mentioned" title="You were mentioned">
                              @
                            </span>
                          ) : null}
                          {room.unread > 0 ? (
                            <span className={`${styles.badge} ${room.muted ? styles.badgeMuted : ''}`} role="img" aria-label={`${room.unread} unread`}>
                              {room.unread > 99 ? '99+' : room.unread}
                            </span>
                          ) : null}
                        </span>
                      ) : null}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        ) : null}
        {rooms.length && !needle && folder !== 'unread' ? (
          <p className={styles.archiveNote}>
            {folder === 'archived'
              ? 'A night’s chat closes 48 hours after the night. You can still read it here.'
              : 'A night’s chat moves to Archived 48 hours after the night.'}
          </p>
        ) : null}

        {rooms.length && !shownRooms.length ? (
          <EmptyState compact className={styles.emptyRooms}>
            {needle ? 'No chats match that.' : folder === 'unread' ? 'You’re all caught up.' : folder === 'archived' ? 'No night chats have closed yet.' : 'No active chats.'}
          </EmptyState>
        ) : null}
        {status === 'ready' && rooms.length === 0 ? (
          <EmptyState compact className={styles.emptyRooms}>
            Count yourself in to a <Link href="/events">night</Link> to join its chat, or message any member.
          </EmptyState>
        ) : null}
        {/* A phone shows only the list until a chat is open. */}
        {open || panel ? null : errorLine(`${styles.error} ${styles.errorOnList}`)}
      </aside>

      <section className={styles.conversation} aria-label={open ? openTitle : 'Conversation'}>
        {panel === 'newChat' ? (
          <NewChatPanel
            full
            Avatar={Avatar}
            onClose={() => setPanel(null)}
            onNewGroup={() => setPanel('newGroup')}
            onPick={(member) => {
              setPanel(null);
              openRoom({ userId: member.id });
            }}
          />
        ) : null}
        {panel === 'newGroup' && clientRef.current ? (
          <NewGroupPanel
            full
            client={clientRef.current}
            onClose={() => setPanel(null)}
            onCreated={(reply) => {
              setPanel(null);
              openRoom({ roomId: reply.roomId });
            }}
          />
        ) : null}
        {panel === 'info' && openOther ? (
          <DirectInfoPanel
            key={open.roomId}
            member={openOther}
            thumb={<Avatar name={openOther.name} src={openOther.photoUrl} size={92} />}
            blocked={blockedIds.has(openOther.id)}
            busy={blocking?.id === openOther.id}
            onBlock={(blocked) => setBlocked(openOther, blocked)}
            onClose={() => setPanel(null)}
          />
        ) : null}
        {panel === 'info' && open && open.kind !== 'DIRECT' && clientRef.current ? (
          <ChatInfoPanel
            key={open.roomId}
            client={clientRef.current}
            room={open}
            title={openTitle}
            thumb={
              <RoomThumb
                room={{ ...(openRoomInfo || {}), id: open.roomId, kind: open.kind, eventId: openEventId, photoUrl: open.photoUrl, title: openTitle }}
                cover={openCover}
                size={96}
              />
            }
            me={me}
            onClose={() => setPanel(null)}
            onLeft={() => {
              setPanel(null);
              closeRoom();
            }}
          />
        ) : null}
        {showInfo && clientRef.current ? (
          <MessageInfoPanel
            key={infoTarget.messageId}
            client={clientRef.current}
            messageId={infoTarget.messageId}
            roomId={open.roomId}
            roomKind={open.kind}
            myId={me.id}
            mine={infoTarget.mine}
            receipts={infoReceipts}
            section={infoTarget.section}
            sheet={infoTarget.sheet}
            onRemoveReaction={infoMessage && canReact(infoMessage) ? () => removeReaction(infoMessage.id) : null}
            onClose={closeMessageInfo}
          />
        ) : null}
        {showSearch && clientRef.current ? (
          <SearchPanel
            key={open.roomId}
            ref={searchRef}
            client={clientRef.current}
            roomId={open.roomId}
            myId={me.id}
            sheet={searchSheet}
            when={when}
            onPick={pickResult}
            onClose={() => setPanel(null)}
          />
        ) : null}
        {open ? (
          <div className={styles.convBody} inert={panel === 'newGroup' || panel === 'newChat'}>
            <header className={styles.convHead}>
              <button type="button" className={styles.back} onClick={closeRoom} aria-label="Back to your chats">
                <svg
                  viewBox="0 0 24 24"
                  width="22"
                  height="22"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="M15 5l-7 7 7 7" />
                </svg>
              </button>
              {openOther ? (
                <Link href={`/members/${openOther.id}`} className={styles.convWho}>
                  <Avatar name={openOther.name} src={openOther.photoUrl} size={42} />
                  <span className={styles.convText}>
                    <b>{openOther.name}</b>
                    <span>{subtitle}</span>
                  </span>
                </Link>
              ) : (
                <div className={styles.convWho}>
                  <RoomThumb
                    room={{
                      ...(openRoomInfo || {}),
                      id: open.roomId,
                      kind: open.kind,
                      eventId: openEventId,
                      photoUrl: open.photoUrl,
                      title: openTitle
                    }}
                    cover={openCover}
                    size={42}
                  />
                  <div className={styles.convText}>
                    <h2>{openTitle}</h2>
                    <span>{subtitle}</span>
                  </div>
                </div>
              )}
              <div className={styles.convActions}>
                {open.kind === 'EVENT' && openSlug ? (
                  <Button href={`/events/${openSlug}`} variant="line" size="sm" className={styles.seeNight}>
                    See the night
                  </Button>
                ) : null}
                {canSearch ? (
                  <button
                    type="button"
                    className={`${styles.headButton} ${styles.searchButton}`}
                    onClick={() => (panel === 'search' ? setPanel(null) : openSearch())}
                    aria-pressed={panel === 'search'}
                  >
                    <SearchIcon />
                    <span>Search</span>
                  </button>
                ) : null}
                {open.kind !== 'DIRECT' || openOther ? (
                  <button
                    type="button"
                    className={styles.headButton}
                    onClick={() => setPanel(panel === 'info' ? null : 'info')}
                    aria-pressed={panel === 'info'}
                  >
                    Info
                  </button>
                ) : null}
                <button type="button" className={styles.headButton} onClick={toggleMute} aria-pressed={Boolean(open.muted)}>
                  {open.muted ? 'Unmute' : 'Mute'}
                </button>
              </div>
            </header>
            {tonightNight ? <TonightBanner night={tonightNight} cover={openCover} seed={openEventId} /> : null}
            <div className={styles.messages} ref={listRef} onScroll={checkEnds}>
              {shown.length === 0 ? (
                <p className={styles.hello}>
                  {open.kind === 'DIRECT'
                    ? 'Only the two of you can see these messages.'
                    : open.kind === 'EVENT'
                      ? 'Everyone going to this night can see messages here.'
                      : 'Everyone in this chat can see messages here.'}
                </p>
              ) : null}
              {shown.map((m, i) => {
                const prev = shown[i - 1];
                const mine = m.sender?.id === me.id;
                const day = dayLabel(m.createdAt);
                const newDay = !prev || dayLabel(prev.createdAt) !== day;
                const startsGroup =
                  newDay ||
                  !prev ||
                  prev.kind === 'SYSTEM' ||
                  prev.kind === 'ANNOUNCEMENT' ||
                  prev.sender?.id !== m.sender?.id ||
                  new Date(m.createdAt) - new Date(prev.createdAt) > GROUP_GAP_MS;
                const stamp = m.status === 'failed' ? 'Not sent' : m.status === 'pending' ? 'Sending…' : clockTime(m.createdAt);
                const dayLine = newDay ? (
                  <p key={`day-${m.id}`} className={styles.day}>
                    {day}
                  </p>
                ) : null;
                // Group events: created, added, left, renamed, admins.
                if (m.kind === 'SYSTEM') {
                  return (
                    <Fragment key={`g-${m.id}`}>
                      {dayLine}
                      <p key={m.id} className={styles.system}>
                        {m.body}
                      </p>
                    </Fragment>
                  );
                }
                // Reactions, replies and the menu: none on unsent messages
                // (MessageTools isn't drawn for them).
                const sent = !m.deleted && !m.status;
                const items = sent ? messageMenuItems(m) : [];
                const reactable = sent && canReact(m);
                const replyable = sent && canReplyTo(m, open);
                const tools = sent ? (
                  <MessageTools
                    messageId={m.id}
                    summaryLine={`${mine ? 'Your message' : m.sender?.name || 'Message'}: ${quoteOf(m) || 'a message'}`}
                    mine={m.reactions?.mine ?? null}
                    canReact={reactable}
                    onReact={(emoji) => react(m, emoji)}
                    onMoreEmojis={() => openEmojiPicker(m)}
                    canReply={replyable}
                    onReply={() => startReply(m)}
                    items={items}
                    placeMenu={placeMenu}
                  />
                ) : null;
                const pill =
                  sent && m.reactions?.total ? (
                    <div className={styles.reactionRow}>
                      <ReactionPill summary={m.reactions} onOpen={() => openMessageInfo(m, 'reactions')} />
                    </div>
                  ) : null;
                const receiptRow =
                  receipt?.messageId === m.id ? (
                    <ReceiptLine text={receipt.text} announcement={m.kind === 'ANNOUNCEMENT'} onOpen={() => openMessageInfo(m)} />
                  ) : null;
                const quote = m.replyTo && !m.deleted ? <ReplyQuote replyTo={m.replyTo} mine={mine} onOpen={() => openQuote(m)} /> : null;
                const big = BIG_EMOJI_SIZE[bigEmojiIn(m)];
                const washed = highlight?.id === m.id ? styles.washed : '';
                const presses = sent ? pressHandlers(m) : null;
                if (m.kind === 'ANNOUNCEMENT') {
                  return (
                    <Fragment key={`g-${m.id}`}>
                      {dayLine}
                      <div key={m.id} id={`msg-${m.id}`} className={`${styles.announcement} ${washed}`} {...presses}>
                        <div className={styles.announcementHead}>
                          <strong>Announcement from {m.sender?.name || 'Manchester Gents'}</strong>
                          {tools}
                        </div>
                        {quote}
                        <p>{m.deleted ? <em>{DELETED}</em> : <MessageText message={m} myId={me.id} />}</p>
                        <span>
                          {m.editedAt && !m.deleted ? 'Edited · ' : ''}
                          {stamp}
                        </span>
                        {pill}
                      </div>
                      {receiptRow}
                    </Fragment>
                  );
                }
                return (
                  <Fragment key={`g-${m.id}`}>
                    {dayLine}
                    <div
                      key={m.id}
                      id={`msg-${m.id}`}
                      className={`${styles.message} ${mine ? styles.mine : ''} ${startsGroup ? styles.groupStart : ''} ${washed}`}
                      onPointerEnter={tools ? (e) => placeTools(e, mine) : undefined}
                      onFocus={tools ? (e) => placeTools(e, mine) : undefined}
                    >
                      {!mine ? (
                        startsGroup ? (
                          <Link
                            href={m.sender ? `/members/${m.sender.id}` : '#'}
                            className={styles.face}
                            aria-label={m.sender?.name || 'Former member'}
                          >
                            <Avatar name={m.sender?.name} src={m.sender?.photoUrl} size={34} />
                          </Link>
                        ) : (
                          <span className={styles.face} aria-hidden="true" />
                        )
                      ) : null}
                      <div className={styles.messageBody}>
                        {startsGroup || m.status ? (
                          <p className={styles.who}>
                            {!mine ? (
                              <Link href={m.sender ? `/members/${m.sender.id}` : '#'} className={styles.whoName}>
                                {m.sender?.name || 'Former member'}
                              </Link>
                            ) : null}
                            <span className={m.status === 'failed' ? styles.failed : undefined}>
                              {m.editedAt && !m.deleted && !m.status ? 'Edited · ' : ''}
                              {stamp}
                            </span>
                          </p>
                        ) : null}
                        <div className={styles.bubbleRow} data-bubble-row>
                          <div
                            className={`${styles.bubble} ${m.status ? styles.pending : ''} ${m.deleted ? styles.deleted : ''} ${big ? styles.big : ''}`}
                            style={big ? { fontSize: big } : undefined}
                            title={startsGroup ? undefined : `${m.editedAt ? 'Edited · ' : ''}${stamp}`}
                            {...presses}
                          >
                            {quote}
                            {!m.deleted && m.localUri ? (
                              // Photo still sending: show the local copy.
                              // eslint-disable-next-line @next/next/no-img-element
                              <img src={m.localUri} alt="Photo" className={styles.chatImage} />
                            ) : !m.deleted && m.imageUrl && !m.status ? (
                              <button type="button" className={styles.photoButton} onClick={() => setPhoto(photoOf(m))} aria-label="Open photo">
                                {/* Private photo: the website checks you're in this chat. */}
                                {/* eslint-disable-next-line @next/next/no-img-element */}
                                <img src={photoSrc(m, 'medium')} alt="" className={styles.chatImage} loading="lazy" />
                              </button>
                            ) : null}
                            {!m.deleted && m.location ? (
                              <a
                                className={styles.place}
                                href={`https://maps.apple.com/?ll=${m.location.latitude},${m.location.longitude}&q=${encodeURIComponent(m.location.name || 'Shared location')}`}
                                target="_blank"
                                rel="noreferrer"
                              >
                                <PinIcon />
                                {m.location.name || 'Shared location'}
                              </a>
                            ) : null}
                            {m.deleted ? (
                              <em>{DELETED}</em>
                            ) : m.body ? (
                              <span className={styles.text}>
                                <MessageText message={m} myId={me.id} />
                              </span>
                            ) : null}
                            {!m.deleted && m.preview?.title ? <LinkPreviewCard preview={m.preview} mine={mine} /> : null}
                          </div>
                          {tools}
                        </div>
                        {!startsGroup && !m.status && m.editedAt && !m.deleted ? <p className={styles.edited}>Edited</p> : null}
                        {pill}
                        {receiptRow}
                      </div>
                    </div>
                  </Fragment>
                );
              })}
              {typing && !win.hasNewer ? <p className={styles.typing}>{typing} is typing</p> : null}
            </div>
            <div className={styles.overList}>
              <p className={styles.srOnly} role="status">
                {jumpedTo}
              </p>
              {showFinding ? (
                <p className={styles.finding} role="status">
                  Finding that message…
                </p>
              ) : null}
              {win.hasNewer || scrolledUp || below ? (
                <button
                  type="button"
                  className={styles.toNewest}
                  onClick={goToNewest}
                  aria-label={latestLabel(below)}
                  title="Go to the latest messages"
                >
                  {below ? <span className={styles.newCount}>{countText(below)}</span> : null}
                  <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M6 9.5l6 6 6-6" />
                  </svg>
                </button>
              ) : null}
            </div>
            {/* Always there, as a screen reader only says what changes in it. */}
            <div role="status">
              {waiting && offline ? <p className={styles.reconnecting}>Reconnecting… messages will send when you’re back online.</p> : null}
              {blocking?.slow ? <p className={styles.reconnecting}>Blocking {blocking.slow}…</p> : null}
            </div>
            {open.canPost ? (
              <form className={styles.composer} onSubmit={send}>
                <ComposerStrip mode={mode} myId={me.id} onCancel={() => changeMode(null)} />
                {me.isAdmin && open.kind !== 'DIRECT' && !editing ? (
                  <label className={styles.announceToggle}>
                    <input type="checkbox" checked={announce} onChange={(e) => setAnnounce(e.target.checked)} />
                    Send as an announcement to everyone
                  </label>
                ) : null}
                {/* Always there, so a screen reader hears it arrive. */}
                <div role="status">
                  {photosOffIn === open.roomId && !canSendPhotos(open.kind) && !editing ? (
                    <div className={styles.photosOff}>
                      <p>
                        <strong>{PHOTOS_OFF_TITLE}</strong>
                        {PHOTOS_OFF_TEXT}
                      </p>
                      <TextLink tone="inline" onClick={() => setPhotosOffIn(null)}>
                        Got it
                      </TextLink>
                    </div>
                  ) : null}
                </div>
                <div className={styles.composeRow}>
                  {/* Hidden, not removed, while editing: a photo may still be on its way up. */}
                  <div
                    className={`${styles.attach} ${open.kind === 'DIRECT' ? styles.attachMany : ''} ${attachOpen ? styles.attachOpen : ''} ${
                      editing ? styles.attachHidden : ''
                    }`}
                  >
                  {open.kind === 'DIRECT' ? (
                    <button
                      type="button"
                      className={`${styles.iconButton} ${styles.plusButton}`}
                      onClick={() => setAttachOpen((v) => !v)}
                      aria-expanded={attachOpen}
                      aria-label="More to share"
                      title="More to share"
                    >
                      <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
                        <path d="M12 5v14M5 12h14" />
                      </svg>
                    </button>
                  ) : null}
                  <div className={styles.attachItems}>
                  <input
                    ref={fileRef}
                    type="file"
                    accept={STILL_ACCEPT}
                    hidden
                    onChange={(e) => sendPhoto(e.target.files?.[0])}
                  />
                  <button
                    type="button"
                    className={styles.iconButton}
                    onClick={() => {
                      setAttachOpen(false);
                      if (canSendPhotos(open.kind)) fileRef.current?.click();
                      else setPhotosOffIn((shown) => (shown === open.roomId ? null : open.roomId));
                    }}
                    disabled={attaching || announce}
                    aria-label={canSendPhotos(open.kind) ? 'Send a photo' : 'About photos in private chats'}
                    title={canSendPhotos(open.kind) ? 'Send a photo' : 'About photos in private chats'}
                  >
                    <CameraIcon />
                    <span className={styles.attachLabel}>Photo</span>
                  </button>
                  {open.kind === 'DIRECT' ? (
                    <button
                      type="button"
                      className={styles.iconButton}
                      onClick={() => {
                        setAttachOpen(false);
                        sendLocation();
                      }}
                      disabled={attaching}
                      aria-label="Share your location"
                      title="Share your location"
                    >
                      <PinIcon />
                      <span className={styles.attachLabel}>Location</span>
                    </button>
                  ) : null}
                  </div>
                  </div>
                  <MessageBox
                    store={draftStore}
                    client={clientRef.current}
                    mentionsIn={canMention(open.kind) ? open.roomId : null}
                    inputRef={inputRef}
                    placeholder={
                      editing ? (mode.message.kind === 'IMAGE' ? 'Add a caption' : 'Edit your message') : announce ? 'Write an announcement' : 'Write a message'
                    }
                    label={editing ? 'Edit your message' : 'Message'}
                    sendLabel={editing ? 'Save edit' : undefined}
                    sendText={editing ? (saving ? 'Saving…' : 'Save') : announce ? 'Announce' : 'Send'}
                    canSend={(text) => (editing ? !saving && canSaveEdit(mode.message, text) : Boolean(text.trim()))}
                    onTyping={onTyping}
                    onSend={send}
                    onKeyDown={onKeyDown}
                  />
                </div>
              </form>
            ) : null}
            {/* Always there too. */}
            <div role="status">
              {open.canPost ? null : (
                <p className={styles.readOnly} ref={readOnlyRef} tabIndex={-1}>
                  {open.closed ? (
                    <>
                      This chat closed 48 hours after the night. Keep talking in the{' '}
                      <TextLink tone="inline" onClick={() => openRoom({ roomId: 'community' })}>
                        community chat
                      </TextLink>
                      , or message someone directly.
                    </>
                  ) : directLine === 'yours' ? (
                    <>
                      You’ve blocked {otherName}.{' '}
                      <TextLink
                        ref={unblockRef}
                        tone="inline"
                        aria-label={unblocking ? undefined : `Unblock ${otherName}`}
                        aria-disabled={unblocking || undefined}
                        onClick={() => !unblocking && setBlocked({ id: open.otherUserId, name: otherName }, false, { foot: true })}
                      >
                        {unblocking ? 'Unblocking…' : 'Unblock'}
                      </TextLink>
                    </>
                  ) : directLine === 'theirs' ? (
                    'You can’t message this member.'
                  ) : directLine === 'unsure' ? (
                    'You can’t send messages here at the moment.'
                  ) : directLine === 'asking' ? (
                    // Known in a moment: the line's space is kept.
                    '\u00a0'
                  ) : (
                    'This chat is read-only.'
                  )}
                </p>
              )}
            </div>
          </div>
        ) : panel === 'newGroup' || panel === 'newChat' ? null : (
          <div className={styles.placeholder}>
            <p>Pick a chat on the left, or write a new message with the pen.</p>
          </div>
        )}
        <PhotoViewer photo={photo} onClose={() => setPhoto(null)} />
        {reporting ? (
          <ReportDialog
            what={reporting.imageUrl ? 'this photo' : 'this message'}
            note={reporting.imageUrl ? PHOTO_HIDDEN_NOTE : null}
            send={async (reason) => {
              try {
                await clientRef.current.request('report', { messageId: reporting.id, reason });
              } catch (e) {
                throw new Error(friendlyError(e));
              }
            }}
            onClose={() => {
              setReporting(null);
              if (finePointer()) inputRef.current?.focus();
            }}
          />
        ) : null}
        {pickerWanted ? (
          <EmojiPicker
            open={Boolean(pickingMessage)}
            mine={pickingMessage?.reactions?.mine ?? null}
            onPick={(emoji) => {
              if (pickingMessage) react(pickingMessage, emoji);
              setPicking(null);
            }}
            onClose={() => setPicking(null)}
          />
        ) : null}
        {errorLine(styles.error)}
      </section>
    </main>
  );
}
