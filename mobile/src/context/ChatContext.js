import { createContext, use, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppState } from 'react-native';
import * as Notifications from 'expo-notifications';
import { ChatClient } from '../lib/chatClient';
import { applyMuted } from '../lib/mentions';
import { useAuth } from './AuthContext';
import { api, ApiError } from '../lib/api';
import { isEmailUnverified } from '../lib/emailCheck';

const ChatContext = createContext(null);

// One chat connection for the signed-in member, shared by every screen.
export function ChatProvider({ children }) {
  const { token, chatUrl, updateChatUrl, emailPending } = useAuth();
  const clientRef = useRef(null);
  const [client, setClient] = useState(null);
  const [status, setStatus] = useState('idle');
  const [rooms, setRooms] = useState([]);
  // The member as the chat server sees them: { id, name, isAdmin,
  // readReceipts, readReceiptsNoteSeen }. From `ready`; the receipt settings
  // follow `me` when they change on this or another device.
  // readReceiptsNoteSeen is null from a server that doesn't send it (the
  // one-time note is only shown when it's false).
  const [user, setUser] = useState(null);

  const refreshRooms = useCallback(async () => {
    const c = clientRef.current;
    if (!c) return;
    try {
      const reply = await c.request('rooms');
      setRooms(reply.rooms || []);
    } catch {
      // offline; the list refreshes on reconnect
    }
  }, []);

  useEffect(() => {
    // No chat until they've confirmed their email (the server gives no token).
    if (!token || !chatUrl || emailPending) return undefined;
    // Chat tokens last an hour; fetch a fresh one when this one is nearly up.
    let cached = null;
    let lastRetry = 0;
    const getToken = async () => {
      if (cached && cached.until > Date.now()) return cached.token;
      try {
        const reply = await api.chatToken();
        cached = { token: reply.token, until: Date.now() + 50 * 60 * 1000 };
        // The website says where the chat server is; follow it if it moves
        // (a changed URL reconnects through the effect below).
        if (reply.chatUrl && reply.chatUrl !== chatUrl) updateChatUrl?.(reply.chatUrl);
        return reply.token;
      } catch (error) {
        // Signed out (401) or an unconfirmed email ends the session; anything
        // else is a network blip.
        if (error instanceof ApiError && (error.status === 401 || isEmailUnverified(error))) return null;
        throw error;
      }
    };
    const c = new ChatClient({ url: chatUrl, getToken });
    clientRef.current = c;
    setClient(c);
    const offs = [
      c.on('status', setStatus),
      c.on('ready', (me) => {
        const noteSeen = me?.readReceiptsNoteSeen;
        setUser({ ...me, readReceipts: me?.readReceipts !== false, readReceiptsNoteSeen: typeof noteSeen === 'boolean' ? noteSeen : null });
        refreshRooms();
      }),
      // The client re-joins open chats itself when receipts come back on.
      c.on('me', ({ user: settings }) => setUser((u) => (u ? { ...u, ...settings } : u))),
      c.on('rooms_changed', refreshRooms),
      // Muted or unmuted, here or on another device.
      c.on('muted', (event) => {
        setRooms((list) => applyMuted(list, event));
        refreshRooms();
      }),
      c.on('message', refreshRooms),
      // A deleted message can be the one the Chats list shows (M6).
      c.on('deleted', refreshRooms),
      // The chat server refused the chat token (expired, or the member's
      // sessions changed, e.g. a new password). Get a fresh one and try once
      // more; if the website itself says we're signed out, the API client
      // signs the member out (a 401 from /api/v1/chat/token).
      c.on('unauthorized', () => {
        cached = null;
        if (Date.now() - lastRetry < 60_000) return;
        lastRetry = Date.now();
        c.restart();
      })
    ];
    c.connect();
    // In the background the socket is dropped, so the chat server pushes new
    // messages straight away (it skips members it sees online, and a dead
    // socket only times out after up to a minute).
    const appState = AppState.addEventListener('change', (next) => {
      if (next === 'active') {
        c.reconnectNow();
        refreshRooms();
      } else if (next === 'background') {
        c.suspend();
      }
    });
    // The server only sends live messages for open chats; a push for another
    // chat is the sign that the Chats list and badges are out of date.
    const received = Notifications.addNotificationReceivedListener(() => refreshRooms());
    return () => {
      offs.forEach((off) => off());
      appState.remove();
      received.remove();
      c.close();
      clientRef.current = null;
      setClient(null);
      setRooms([]);
      setUser(null);
    };
  }, [token, chatUrl, emailPending, refreshRooms]);

  // Receipt settings just saved here (PATCH /api/v1/me): shown at once
  // (receipt lines hide or show by `user.readReceipts`). The client itself
  // is left to the server's `me` event that follows: only then does the
  // chat server see the new setting, so only then does switching back on
  // re-join open chats for their read states (a re-join straight after the
  // save could still get none, and the `me` wouldn't re-join again).
  const updateUser = useCallback((settings) => {
    if (settings) setUser((u) => (u ? { ...u, ...settings } : u));
  }, []);

  const unreadTotal = rooms.reduce((sum, r) => sum + (r.muted ? 0 : r.unread || 0), 0);

  // The app icon's badge: unread messages in chats that aren't muted (a
  // mention in a muted one shows in the Chats list, as in Messages).
  useEffect(() => {
    if (!token) {
      Notifications.setBadgeCountAsync(0).catch(() => {});
      return;
    }
    if (status === 'ready') Notifications.setBadgeCountAsync(unreadTotal).catch(() => {});
  }, [unreadTotal, token, status]);

  const value = useMemo(
    () => ({ client, status, user, updateUser, rooms, unreadTotal, refreshRooms, configured: Boolean(chatUrl) }),
    [client, status, user, updateUser, rooms, unreadTotal, refreshRooms, chatUrl]
  );
  return <ChatContext.Provider value={value}>{children}</ChatContext.Provider>;
}

export function useChat() {
  const ctx = use(ChatContext);
  if (!ctx) throw new Error('useChat must be used inside ChatProvider');
  return ctx;
}
