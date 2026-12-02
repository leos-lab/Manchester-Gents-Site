'use client';

import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { ChatClient } from '@/lib/chatClient';
import { clockTime, londonParts, nightDateLabel, nightSentence, nightShortDate } from '@/lib/tonight';
import Cover from '@/components/night/Cover';
import CoverImage from '@/components/night/CoverImage';
import NightSentence from '@/components/night/NightSentence';
import UiAvatar from '@/components/ui/Avatar';
import Chips from '@/components/ui/Chips';
import EmptyState from '@/components/ui/EmptyState';
import SearchField from '@/components/ui/SearchField';
import { ChatInfoPanel, NewChatPanel, NewGroupPanel } from './GroupPanels';
import styles from './ChatApp.module.css';
import Button from '@/components/ui/Button';
import TextLink from '@/components/ui/TextLink';
import { useConfirm } from '@/components/ui/ConfirmDialog';
import { friendlyError } from '@/lib/friendlyError';

const GROUP_GAP_MS = 5 * 60 * 1000;

const isUnread = (r) => r.unread > 0 && !r.muted;

// The list's folders, as in the app (mobile/app/(tabs)/chats/index.js): a
// night's chat moves to Archived 48 hours after the night (it's read-only by
// then); Active is everything else; Unread is anything waiting.
const FOLDERS = [
  { key: 'active', label: 'Active', match: (r) => !r.closed },
  { key: 'unread', label: 'Unread', match: isUnread },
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

export default function ChatApp({ me, initialOpen }) {
  const clientRef = useRef(null);
  const [status, setStatus] = useState('connecting');
  const [configured, setConfigured] = useState(true);
  const [rooms, setRooms] = useState([]);
  const [open, setOpen] = useState(null); // joined reply
  const [messages, setMessages] = useState([]);
  const [text, setText] = useState('');
  const [announce, setAnnounce] = useState(false);
  const [typing, setTyping] = useState(null);
  const [error, setError] = useState(null);
  const [noMore, setNoMore] = useState(false);
  const [panel, setPanelState] = useState(null); // 'newChat' | 'newGroup' | 'info'
  const [confirmDialog, confirmIt] = useConfirm();
  const inputRef = useRef(null);
  const [attachOpen, setAttachOpen] = useState(false);
  // The button that opened a panel gets focus back when it closes.
  const panelTrigger = useRef(null);
  const panelRef = useRef(null);
  panelRef.current = panel;
  const setPanel = useCallback((next) => {
    const current = panelRef.current;
    if (next && !current) panelTrigger.current = document.activeElement;
    if (!next && current) {
      const back = panelTrigger.current;
      panelTrigger.current = null;
      if (back && back.isConnected) requestAnimationFrame(() => back.focus?.());
    }
    panelRef.current = next;
    setPanelState(next);
  }, []);
  const listRef = useRef(null);
  const typingTimer = useRef(null);
  const lastTyping = useRef(0);
  const openRef = useRef(null);
  openRef.current = open;

  const refreshRooms = useCallback(async () => {
    try {
      const reply = await clientRef.current?.request('rooms');
      if (reply) setRooms(reply.rooms || []);
    } catch {}
  }, []);

  // Connect once; tokens are fetched fresh on every (re)connect.
  useEffect(() => {
    let cancelled = false;
    let client;
    (async () => {
      const first = await fetch('/api/v1/chat/token', { cache: 'no-store' })
        .then((r) => r.json())
        .catch(() => ({}));
      if (cancelled) return;
      if (!first.chatUrl) {
        setConfigured(false);
        return;
      }
      client = new ChatClient({
        url: first.chatUrl,
        getToken: async () => {
          const res = await fetch('/api/v1/chat/token', { cache: 'no-store' })
            .then((r) => r.json())
            .catch(() => ({}));
          return res.token || null;
        }
      });
      clientRef.current = client;
      client.on('status', setStatus);
      client.on('ready', refreshRooms);
      client.on('rooms_changed', refreshRooms);
      client.on('unauthorized', () => setError('Your session has ended. Sign in again to keep chatting.'));
      client.connect();
    })();
    const onVisible = () => document.visibilityState === 'visible' && clientRef.current?.reconnectNow();
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', onVisible);
      client?.close();
    };
  }, [refreshRooms]);

  const openRoom = useCallback(
    async (target) => {
      const client = clientRef.current;
      if (!client) return;
      if (openRef.current) client.leave(openRef.current.roomId);
      setPanel(null);
      setError(null);
      try {
        const reply = await client.join(target);
        setOpen(reply);
        setMessages(reply.messages || []);
        setNoMore((reply.messages || []).length < 50);
        setAnnounce(false);
        client
          .request('read', { roomId: reply.roomId })
          .then(refreshRooms)
          .catch(() => {});
        const url = new URL(window.location.href);
        url.search = `?room=${encodeURIComponent(reply.roomId)}`;
        window.history.replaceState(null, '', url);
      } catch (e) {
        setError(friendlyError(e));
      }
    },
    [refreshRooms, setPanel]
  );

  // The chat page is pinned to the screen (app/chat/page.module.css). On a
  // phone, size it to the part the keyboard and the browser's bars leave
  // visible, so the header and composer stay in view while typing.
  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return undefined;
    const root = document.documentElement;
    const fit = () => {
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
      if (keyboard) root.dataset.chatKeyboard = 'true';
      else delete root.dataset.chatKeyboard;
    };
    fit();
    vv.addEventListener('resize', fit);
    vv.addEventListener('scroll', fit);
    document.addEventListener('focusin', fit);
    document.addEventListener('focusout', fit);
    return () => {
      vv.removeEventListener('resize', fit);
      vv.removeEventListener('scroll', fit);
      document.removeEventListener('focusin', fit);
      document.removeEventListener('focusout', fit);
      root.style.removeProperty('--chat-top');
      root.style.removeProperty('--chat-height');
      delete root.dataset.chatKeyboard;
    };
  }, []);

  // Escape closes an open message menu first, then a panel. A click outside
  // a message menu closes it. Dialogs (confirmations) handle their own Escape.
  useEffect(() => {
    const menuSelector = `details.${styles.menu}[open]`;
    const closeMenus = (except) =>
      document.querySelectorAll(menuSelector).forEach((d) => {
        if (d !== except) d.removeAttribute('open');
      });
    const onPointerDown = (e) => closeMenus(e.target.closest?.(`details.${styles.menu}`) || null);
    const onKeyDown = (e) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      if (e.target.closest?.('dialog, [role="dialog"]')) return;
      const openMenu = document.querySelector(menuSelector);
      if (openMenu) {
        openMenu.removeAttribute('open');
        openMenu.querySelector('summary')?.focus();
        e.preventDefault();
        return;
      }
      if (panel) {
        e.preventDefault();
        setPanel(null);
      }
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [panel, setPanel]);

  // Open the room from the URL once connected. With none, on a screen wide
  // enough for both panes, open the latest active chat (as the app does), so
  // the right-hand pane is never empty. Phones start on the list.
  const openedInitial = useRef(false);
  useEffect(() => {
    if (status !== 'ready' || openedInitial.current) return;
    if (initialOpen) {
      openedInitial.current = true;
      openRoom(initialOpen);
      return;
    }
    if (!rooms.length) return;
    openedInitial.current = true;
    const wide = typeof window !== 'undefined' && window.matchMedia('(min-width: 761px)').matches;
    const latest = rooms.find((r) => !r.closed);
    if (wide && latest) openRoom({ roomId: latest.id });
  }, [status, initialOpen, openRoom, rooms]);

  // Live events for the open room.
  useEffect(() => {
    const client = clientRef.current;
    if (!client) return undefined;
    const roomId = open?.roomId;
    const upsert = (m) =>
      setMessages((list) => {
        const i = list.findIndex((x) => x.id === m.id || (m.clientId && x.clientId === m.clientId));
        if (i === -1) return [...list, m];
        const next = list.slice();
        next[i] = { ...m, status: undefined };
        return next;
      });
    const offs = [
      client.on('message', ({ message }) => {
        if (message.roomId === roomId) {
          upsert(message);
          setTyping(null);
          if (document.visibilityState === 'visible') client.request('read', { roomId }).catch(() => {});
        }
        refreshRooms();
      }),
      client.on('sent', ({ message }) => message.roomId === roomId && upsert(message)),
      client.on('send_failed', ({ clientId, roomId: r, message }) => {
        if (r !== roomId) return;
        setMessages((list) => list.map((m) => (m.clientId === clientId ? { ...m, status: 'failed' } : m)));
        setError(message);
      }),
      client.on('deleted', ({ roomId: r, messageId }) => {
        if (r === roomId) setMessages((list) => list.map((m) => (m.id === messageId ? { ...m, deleted: true, body: null } : m)));
      }),
      // Renamed or new picture (groups, community).
      client.on('room_updated', (update) => {
        if (update.roomId !== roomId) return;
        setOpen((o) =>
          o ? { ...o, ...(update.title ? { title: update.title } : {}), ...('photoUrl' in update ? { photoUrl: update.photoUrl } : {}) } : o
        );
      }),
      client.on('typing', ({ roomId: r, user }) => {
        if (r !== roomId) return;
        setTyping(user.name);
        clearTimeout(typingTimer.current);
        typingTimer.current = setTimeout(() => setTyping(null), 4000);
      }),
      client.on('rejoined', (reply) => {
        if (reply.roomId !== roomId) return;
        setMessages((list) => {
          const unsent = list.filter((m) => m.status);
          const seen = new Set(reply.messages.map((m) => m.clientId).filter(Boolean));
          return [...reply.messages, ...unsent.filter((m) => !seen.has(m.clientId))];
        });
      }),
      client.on('removed', ({ roomId: r }) => {
        if (r !== roomId) return;
        setOpen(null);
        setMessages([]);
        setError('You’ve left this chat because you gave your place at the night back.');
        refreshRooms();
      })
    ];
    return () => offs.forEach((off) => off());
  }, [open?.roomId, refreshRooms, status]);

  // Keep the newest message in view.
  useEffect(() => {
    const el = listRef.current;
    if (el && el.scrollHeight - el.scrollTop - el.clientHeight < 200) el.scrollTop = el.scrollHeight;
  }, [messages]);
  useEffect(() => {
    if (listRef.current) listRef.current.scrollTop = listRef.current.scrollHeight;
  }, [open?.roomId]);
  // When the list gets shorter (the phone keyboard comes up, the site nav
  // steps aside), stay at the newest message if that's where you were,
  // rather than leaving the latest ones hidden under the composer.
  useEffect(() => {
    const el = listRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return undefined;
    // Scrolls caused by a resize (a phone turning, the keyboard going) don't
    // count as leaving the end; iOS settles the layout after the first resize,
    // so pin again a moment later.
    let atEnd = true;
    let resizedAt = 0;
    let timer = null;
    const onScroll = () => {
      if (Date.now() - resizedAt < 600) return;
      atEnd = el.scrollHeight - el.scrollTop - el.clientHeight < 40;
    };
    const pin = () => {
      if (atEnd) el.scrollTop = el.scrollHeight;
    };
    const onResize = () => {
      resizedAt = Date.now();
      pin();
      clearTimeout(timer);
      timer = setTimeout(pin, 350);
    };
    const observer = new ResizeObserver(onResize);
    el.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onResize);
    observer.observe(el);
    return () => {
      el.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onResize);
      observer.disconnect();
      clearTimeout(timer);
    };
  }, [open?.roomId]);

  const loadOlder = async () => {
    const client = clientRef.current;
    if (!client || !open || noMore || !messages.length) return;
    const el = listRef.current;
    const before = el?.scrollHeight || 0;
    try {
      const reply = await client.request('history', { roomId: open.roomId, before: messages[0].createdAt });
      if (reply.messages.length < 50) setNoMore(true);
      setMessages((list) => [...reply.messages, ...list]);
      requestAnimationFrame(() => {
        if (el) el.scrollTop = el.scrollHeight - before;
      });
    } catch {}
  };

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
  // the set of nights changes). Until it arrives, the room's own cover photo.
  const [nights, setNights] = useState({});
  const eventIdsKey = useMemo(() => [...new Set(rooms.map((r) => r.eventId).filter(Boolean))].sort().join(','), [rooms]);
  useEffect(() => {
    if (!eventIdsKey) return undefined;
    let cancelled = false;
    fetch(`/api/v1/me/chat-nights?ids=${encodeURIComponent(eventIdsKey)}`, { cache: 'no-store' })
      .then((res) => (res.ok ? res.json() : null))
      .then((json) => !cancelled && json?.nights && setNights(json.nights))
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [eventIdsKey]);
  const coverFor = (room) =>
    (room?.eventId && nights[room.eventId]?.cover) ||
    (room?.coverImageUrl ? { url: room.coverImageUrl, focus: { x: 50, y: 50 }, mobileFocus: null } : null);

  // Photos go up through the website first (stored privately), then send.
  const sendPhoto = async (file) => {
    const client = clientRef.current;
    if (!file || !client || !open) return;
    setAttaching(true);
    try {
      const form = new FormData();
      form.append('file', file);
      const res = await fetch('/api/v1/chat/images', { method: 'POST', body: form });
      const json = await res.json().catch(() => null);
      if (!res.ok) throw new Error(json?.error || 'Couldn’t send the photo.');
      const body = text.trim() || undefined;
      const optimistic = client.send(open.roomId, { body, imageUrl: json.imageUrl });
      setMessages((list) => [...list, { ...optimistic, localUri: URL.createObjectURL(file) }]);
      setText('');
    } catch (err) {
      setError(friendlyError(err));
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
        setMessages((list) => [...list, client.send(open.roomId, { location })]);
      },
      () => {
        setAttaching(false);
        setError('Allow location access for this site to share where you are.');
      },
      { enableHighAccuracy: false, timeout: 15000 }
    );
  };

  const send = (e) => {
    e?.preventDefault();
    const body = text.trim();
    const client = clientRef.current;
    if (!body || !client || !open) return;
    setMessages((list) => [...list, client.send(open.roomId, { body, kind: announce ? 'announce' : 'send' })]);
    setText('');
    setAnnounce(false);
    // Keep the keyboard up for the next message.
    inputRef.current?.focus();
  };

  const onKeyDown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey) send(e);
  };

  const onChange = (e) => {
    setText(e.target.value);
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
      if (type === 'block') setMessages((list) => list.filter((m) => m.sender?.id !== payload.userId));
      if (type === 'report') setError(null);
    } catch (e) {
      setError(friendlyError(e));
    }
  };

  const toggleMute = async () => {
    try {
      const reply = await clientRef.current.request('mute', { roomId: open.roomId, muted: !open.muted });
      setOpen((o) => ({ ...o, muted: reply.muted }));
      refreshRooms();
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
  const openOther = open?.kind === 'DIRECT' ? openRoomInfo?.other : null;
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
  // Deleted messages just disappear.
  const shown = messages.filter((m) => !m.deleted);

  // A message menu opens over the bubble, upwards in the lower half of the
  // list and from the right edge when there isn't room to the right, so it's
  // never cut off. On touch screens it's a sheet at the bottom instead (CSS).
  const placeMenu = (e) => {
    const menu = e.currentTarget;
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

  if (!configured) {
    return (
      <main className={styles.unavailable}>
        <h1 className={styles.unavailableTitle}>Chats</h1>
        <p>Chat isn’t switched on yet. Set CHAT_SERVER_URL on the website to connect it.</p>
      </main>
    );
  }

  return (
    <main className={`${styles.app} ${open || panel ? styles.hasOpen : ''} ${panel === 'info' && open ? styles.infoOpen : ''}`}>
      {confirmDialog}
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
        {status !== 'ready' ? <p className={styles.status}>{status === 'connecting' ? 'Connecting…' : 'Reconnecting…'}</p> : null}

        {shownRooms.length ? (
          <ul className={styles.rooms} aria-label={needle ? 'Chats that match' : `${FOLDERS.find((f) => f.key === folder).label} chats`}>
            {shownRooms.map((room) => {
              const unread = isUnread(room);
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
                      <span className={`${styles.roomPreview} ${unread ? styles.roomPreviewUnread : ''}`}>{preview(room)}</span>
                    </span>
                    <span className={styles.roomMeta}>
                      {room.lastMessageAt ? <span>{when(room.lastMessageAt)}</span> : null}
                      {unread ? (
                        <span className={styles.badge} aria-label={`${room.unread} unread`}>
                          {room.unread > 99 ? '99+' : room.unread}
                        </span>
                      ) : null}
                      {room.muted ? <span className={styles.muted}>Muted</span> : null}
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
        {panel === 'info' && open && clientRef.current ? (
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
              setOpen(null);
            }}
          />
        ) : null}
        {open ? (
          <div className={styles.convBody} inert={panel === 'newGroup' || panel === 'newChat'}>
            <header className={styles.convHead}>
              <button type="button" className={styles.back} onClick={() => setOpen(null)} aria-label="Back to your chats">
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
                {open.kind !== 'DIRECT' ? (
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
            <div className={styles.messages} ref={listRef} onScroll={(e) => e.currentTarget.scrollTop < 60 && loadOlder()}>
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
                if (m.kind === 'ANNOUNCEMENT') {
                  return (
                    <Fragment key={`g-${m.id}`}>
                      {dayLine}
                      <div key={m.id} className={styles.announcement}>
                        <strong>Announcement from {m.sender?.name || 'Manchester Gents'}</strong>
                        <p>{m.deleted ? 'Message deleted' : m.body}</p>
                        <span>{clockTime(m.createdAt)}</span>
                      </div>
                    </Fragment>
                  );
                }
                return (
                  <Fragment key={`g-${m.id}`}>
                    {dayLine}
                    <div key={m.id} className={`${styles.message} ${mine ? styles.mine : ''} ${startsGroup ? styles.groupStart : ''}`}>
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
                            <span className={m.status === 'failed' ? styles.failed : undefined}>{stamp}</span>
                          </p>
                        ) : null}
                        <div className={styles.bubbleRow}>
                          <div className={`${styles.bubble} ${m.status ? styles.pending : ''}`} title={startsGroup ? undefined : stamp}>
                            {!m.deleted && m.localUri ? (
                              // Photo still sending: show the local copy.
                              // eslint-disable-next-line @next/next/no-img-element
                              <img src={m.localUri} alt="Photo" className={styles.chatImage} />
                            ) : !m.deleted && m.imageUrl && !m.status ? (
                              // Private photo: the website checks you're in this chat.
                              // eslint-disable-next-line @next/next/no-img-element
                              <img
                                src={
                                  m.imageUrl.startsWith('pinstripe:')
                                    ? `/api/v1/chat/messages/${encodeURIComponent(m.id)}/image?v=medium`
                                    : m.imageUrl
                                }
                                alt="Photo"
                                className={styles.chatImage}
                                loading="lazy"
                              />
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
                            {m.deleted ? <em>Message deleted</em> : m.body ? <span className={styles.text}>{m.body}</span> : null}
                          </div>
                          {!m.deleted && !m.status ? (
                            <details className={styles.menu} onToggle={placeMenu}>
                              <summary aria-label="Message options">
                                <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true">
                                  <circle cx="5" cy="12" r="1.7" />
                                  <circle cx="12" cy="12" r="1.7" />
                                  <circle cx="19" cy="12" r="1.7" />
                                </svg>
                              </summary>
                              <div>
                                {/* On a phone the menu is a sheet over the thread: say which message it's for. */}
                                <p className={styles.menuQuote}>
                                  {mine ? 'Your message' : m.sender?.name || 'Message'}: {quoteOf(m) || 'a message'}
                                </p>
                                {!mine && m.sender ? (
                                  <>
                                    <button
                                      type="button"
                                      onClick={(e) =>
                                        act(
                                          'report',
                                          { messageId: m.id, reason: 'Reported from website' },
                                          {
                                            title: 'Report this message?',
                                            body: 'The Manchester Gents team will read it and decide what to do.',
                                            action: 'Report it'
                                          },
                                          e
                                        )
                                      }
                                    >
                                      Report this message
                                    </button>
                                    <button type="button" onClick={(e) => act('block', { userId: m.sender.id }, { title: `Block ${m.sender.name}?`, action: 'Block', danger: true }, e)}>
                                      Block {m.sender.name}
                                    </button>
                                  </>
                                ) : null}
                                {mine || (me.isAdmin && open.kind === 'EVENT') ? (
                                  <button
                                    type="button"
                                    onClick={(e) =>
                                      act(
                                        'delete',
                                        { messageId: m.id },
                                        mine
                                          ? { title: 'Delete this message for everyone?', action: 'Delete', danger: true }
                                          : {
                                              title: `Remove ${m.sender?.name ? `${m.sender.name}’s` : 'this'} message?`,
                                              body: `It’s taken out of ${openTitle} for everyone in the chat, and can’t be put back.${
                                                quoteOf(m) ? ` “${quoteOf(m)}”` : ''
                                              }`,
                                              action: 'Remove it',
                                              danger: true
                                            },
                                        e
                                      )
                                    }
                                  >
                                    {mine ? 'Delete' : 'Remove this message'}
                                  </button>
                                ) : null}
                                <button
                                  type="button"
                                  className={styles.menuCancel}
                                  onClick={(e) => {
                                    const menu = e.currentTarget.closest('details');
                                    menu?.removeAttribute('open');
                                    menu?.querySelector('summary')?.focus();
                                  }}
                                >
                                  Cancel
                                </button>
                              </div>
                            </details>
                          ) : null}
                        </div>
                      </div>
                    </div>
                  </Fragment>
                );
              })}
              {typing ? <p className={styles.typing}>{typing} is typing</p> : null}
            </div>
            {open.canPost ? (
              <form className={styles.composer} onSubmit={send}>
                {me.isAdmin && open.kind !== 'DIRECT' ? (
                  <label className={styles.announceToggle}>
                    <input type="checkbox" checked={announce} onChange={(e) => setAnnounce(e.target.checked)} />
                    Send as an announcement to everyone
                  </label>
                ) : null}
                <div className={styles.composeRow}>
                  <div className={`${styles.attach} ${open.kind === 'DIRECT' ? styles.attachMany : ''} ${attachOpen ? styles.attachOpen : ''}`}>
                  {open.kind === 'DIRECT' ? (
                    <button
                      type="button"
                      className={`${styles.iconButton} ${styles.plusButton}`}
                      onClick={() => setAttachOpen((v) => !v)}
                      aria-expanded={attachOpen}
                      aria-label="Send a photo or your location"
                      title="Send a photo or your location"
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
                    accept="image/jpeg,image/png,image/webp,image/heic"
                    hidden
                    onChange={(e) => sendPhoto(e.target.files?.[0])}
                  />
                  <button
                    type="button"
                    className={styles.iconButton}
                    onClick={() => {
                      setAttachOpen(false);
                      fileRef.current?.click();
                    }}
                    disabled={attaching || announce}
                    aria-label="Send a photo"
                    title="Send a photo"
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
                  <textarea
                    ref={inputRef}
                    className={styles.input}
                    value={text}
                    onChange={onChange}
                    onKeyDown={onKeyDown}
                    rows={1}
                    maxLength={2000}
                    placeholder={announce ? 'Write an announcement' : 'Write a message'}
                    aria-label="Message"
                  />
                  {/* Pressing Send doesn't take focus from the box, so a phone keeps its keyboard. */}
                  <button type="submit" className={styles.send} disabled={!text.trim()} onPointerDown={(e) => e.preventDefault()}>
                    {announce ? 'Announce' : 'Send'}
                  </button>
                </div>
              </form>
            ) : (
              <p className={styles.readOnly}>
                {open.closed ? (
                  <>
                    This chat closed 48 hours after the night. Keep talking in the{' '}
                    <TextLink tone="inline" onClick={() => openRoom({ roomId: 'community' })}>
                      community chat
                    </TextLink>
                    , or message someone directly.
                  </>
                ) : open.kind === 'DIRECT' ? (
                  'You can’t message this member.'
                ) : (
                  'This chat is read-only.'
                )}
              </p>
            )}
          </div>
        ) : panel === 'newGroup' || panel === 'newChat' ? null : (
          <div className={styles.placeholder}>
            <p>Pick a chat on the left, or write a new message with the pen.</p>
          </div>
        )}
        {error ? (
          <p className={styles.error} role="alert">
            {error}{' '}
            <button type="button" onClick={() => setError(null)}>
              Dismiss
            </button>
          </p>
        ) : null}
      </section>
    </main>
  );
}
