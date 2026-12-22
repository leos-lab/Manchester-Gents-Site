// Shared with the app: keep in sync with mobile/src/lib/chatClient.js (tested there).
// WebSocket client for chat-server/ (protocol: documentation/app-api.md).
// Plain JS with no React Native imports so it can be tested in Node.
//
// - Authenticates on every (re)connect, then re-joins open rooms.
// - request() returns a promise matched to the server's reply by `ref`.
// - send() is optimistic: messages get a clientId, stay "pending" while
//   offline and are retried on reconnect; the server ignores duplicates.
// - Live events are emitted under their server type (message, sent, deleted,
//   reaction, edited, preview, read_state, me, ...); chatMerge.js folds them
//   into a room's state.
// The reaction, reply, edit, preview and receipt parts match the app's
// client: test/chatClientProtocol.test.mjs runs the app's cases on both.

import { buildReplyTo, emptyReactions } from './chatMerge.js';

// Each wait is from half to one and a half times these, at random: a deploy
// drops everyone at once, and they shouldn't all come back at once.
const BACKOFF_MS = [500, 1000, 2000, 5000, 10000, 20000];
const REQUEST_TIMEOUT_MS = 15000;

// An optimistic message's id until the server confirms it. Nothing can
// reply to one: the server has never heard of it.
export const PENDING_PREFIX = 'pending:';
export const isPendingId = (id) => typeof id === 'string' && id.startsWith(PENDING_PREFIX);

let counter = 0;
export function makeClientId() {
  counter = (counter + 1) % 1e6;
  return `m${Date.now().toString(36)}${counter.toString(36)}${Math.random().toString(36).slice(2, 7)}`;
}

export class ChatClient {
  // Timers are wrapped: browsers throw "Illegal invocation" if the global
  // setTimeout/clearTimeout are called as methods of this client.
  constructor({
    url,
    getToken,
    WebSocketImpl = globalThis.WebSocket,
    setTimer = (fn, ms) => setTimeout(fn, ms),
    clearTimer = (id) => clearTimeout(id),
    random = Math.random
  }) {
    this.url = url;
    this.getToken = getToken;
    this.WebSocketImpl = WebSocketImpl;
    this.setTimer = setTimer;
    this.clearTimer = clearTimer;
    this.random = random;
    this.socket = null;
    this.status = 'idle'; // idle | connecting | ready | offline | closed | unauthorized
    this.listeners = new Map();
    this.pending = new Map(); // ref -> { resolve, reject, timer }
    this.queue = []; // requests made before ready
    this.outbox = new Map(); // clientId -> send payload (unconfirmed messages)
    this.joined = new Set(); // roomIds to re-join after reconnect
    // Open chats the tab has hidden for a while: out of their rooms on the
    // server (so the member gets pushes), and re-joined by show().
    this.hidden = new Set();
    this.attempt = 0;
    this.retryTimer = null;
    this.nextRef = 1;
    this.user = null;
    this.timesHidden = new Map(); // roomId -> how often it has gone out of sight (see rejoin)
    // What the server says it can do ('search'): none from older servers.
    this.features = [];
  }

  on(event, fn) {
    if (!this.listeners.has(event)) this.listeners.set(event, new Set());
    this.listeners.get(event).add(fn);
    return () => this.listeners.get(event)?.delete(fn);
  }

  emit(event, payload) {
    for (const fn of this.listeners.get(event) || []) {
      try {
        fn(payload);
      } catch (error) {
        console.warn('chat listener error', error);
      }
    }
  }

  setStatus(status) {
    if (this.status === status) return;
    this.status = status;
    this.emit('status', status);
  }

  connect() {
    if (this.status === 'closed' || this.status === 'unauthorized') return;
    if (this.socket && (this.status === 'connecting' || this.status === 'ready')) return;
    this.clearTimer(this.retryTimer);
    this.setStatus('connecting');
    let socket;
    try {
      socket = new this.WebSocketImpl(this.url);
    } catch {
      this.scheduleReconnect();
      return;
    }
    this.socket = socket;
    socket.onopen = async () => {
      let token;
      try {
        token = await this.getToken();
      } catch {
        // Couldn't get a token (offline): drop this socket and retry later.
        this.drop(socket);
        return;
      }
      // Dropped meanwhile: the next one asks for its own.
      if (this.socket !== socket) return;
      if (!token) return this.close('unauthorized');
      this.raw({ type: 'auth', token, ref: 'auth' });
    };
    socket.onmessage = (event) => this.handle(event.data);
    socket.onerror = () => {};
    socket.onclose = () => {
      if (this.socket !== socket) return;
      this.socket = null;
      this.failPending('Connection lost.');
      if (this.status !== 'closed' && this.status !== 'unauthorized') this.scheduleReconnect();
    };
  }

  // Gives up on this connection, to try again later. Doesn't wait for the
  // server's goodbye (with no network that's long), nor listen to it any more.
  drop(socket) {
    socket.onmessage = null;
    socket.close();
    if (this.socket === socket) socket.onclose();
  }

  // Call when the app returns to the foreground or the network comes back.
  reconnectNow() {
    if (this.status === 'offline' || this.status === 'idle') {
      this.attempt = 0;
      this.connect();
    }
  }

  scheduleReconnect() {
    this.setStatus('offline');
    const delay = Math.round(BACKOFF_MS[Math.min(this.attempt, BACKOFF_MS.length - 1)] * (0.5 + this.random()));
    this.attempt += 1;
    this.retryTimer = this.setTimer(() => this.connect(), delay);
  }

  close(reason = 'closed') {
    this.setStatus(reason);
    this.clearTimer(this.retryTimer);
    const socket = this.socket;
    this.socket = null;
    if (socket) {
      socket.onclose = null;
      try {
        socket.close();
      } catch {}
    }
    this.failPending('Disconnected.');
  }

  raw(payload) {
    try {
      this.socket?.send(JSON.stringify(payload));
      return true;
    } catch {
      return false;
    }
  }

  failPending(message) {
    for (const [, p] of this.pending) {
      this.clearTimer(p.timer);
      p.reject(Object.assign(new Error(message), { code: 'disconnected' }));
    }
    this.pending.clear();
  }

  // Sends a request and resolves with the server's reply (rejects on `error`).
  request(type, payload = {}) {
    return new Promise((resolve, reject) => {
      const ref = this.nextRef++;
      const message = { type, ...payload, ref };
      const timer = this.setTimer(() => {
        this.pending.delete(ref);
        reject(Object.assign(new Error('Timed out.'), { code: 'timeout' }));
      }, REQUEST_TIMEOUT_MS);
      this.pending.set(ref, { resolve, reject, timer });
      if (this.status === 'ready') this.raw(message);
      else this.queue.push(message);
    });
  }

  handle(data) {
    let msg;
    try {
      msg = JSON.parse(data);
    } catch {
      return;
    }

    if (msg.ref === 'auth') {
      if (msg.type === 'ready') {
        this.user = msg.user;
        this.features = Array.isArray(msg.features) ? msg.features : [];
        this.attempt = 0;
        this.setStatus('ready');
        this.emit('ready', msg.user);
        this.flush();
      } else if (msg.type === 'error' && msg.code === 'server_error') {
        // The chat server couldn't look the member up (its database): that
        // says nothing about them. The connection is no use without it.
        if (this.socket) this.drop(this.socket);
      } else if (msg.type === 'error') {
        this.close('unauthorized');
        this.emit('unauthorized', msg);
      }
      return;
    }

    if (msg.ref !== undefined && this.pending.has(msg.ref)) {
      const p = this.pending.get(msg.ref);
      this.pending.delete(msg.ref);
      this.clearTimer(p.timer);
      if (msg.type === 'error') p.reject(Object.assign(new Error(msg.message), { code: msg.code }));
      else p.resolve(msg);
      if (msg.type === 'sent') this.confirmSent(msg);
      return;
    }

    if (msg.type === 'removed' && msg.roomId) {
      this.joined.delete(msg.roomId);
      this.hidden.delete(msg.roomId);
    }
    if (msg.type === 'me' && msg.user) this.applyMe(msg.user);
    this.emit(msg.type, msg);
  }

  // The member changed their read receipt settings (here or on another
  // device). Switched on: re-join open chats so their read states come back
  // (`rejoined` carries them). Switched off: the chat drops them on the `me`
  // event that follows.
  applyMe(settings) {
    const wasOn = this.user?.readReceipts !== false;
    this.user = { ...this.user, ...settings };
    if (!wasOn && this.user.readReceipts !== false && this.status === 'ready') this.rejoinOpen();
  }

  // Re-join rooms the screen still has open and in sight; each reply is
  // emitted as `rejoined`.
  rejoinOpen() {
    for (const roomId of this.joined) if (!this.hidden.has(roomId)) this.rejoin(roomId);
  }

  rejoin(roomId) {
    const times = this.timesHidden.get(roomId);
    this.request('join', { roomId })
      // Hidden again before the answer: messages may have been missed since,
      // so it isn't the latest. show() joins again.
      .then((reply) => this.timesHidden.get(roomId) === times && this.emit('rejoined', reply))
      // No answer though still connected: ask again, or the chat would go on
      // with messages missing.
      .catch((error) => error.code === 'timeout' && this.status === 'ready' && this.timesHidden.get(roomId) === times && this.joined.has(roomId) && this.rejoin(roomId));
  }

  // The open chat has been out of sight a while: leave its room on the
  // server, keeping it open here.
  hide(roomId) {
    if (!this.joined.has(roomId) || this.hidden.has(roomId)) return;
    this.hidden.add(roomId);
    this.timesHidden.set(roomId, (this.timesHidden.get(roomId) || 0) + 1);
    if (this.status === 'ready') this.raw({ type: 'leave', roomId });
  }

  // Back in sight: join again (`rejoined` merges what was missed).
  show(roomId) {
    if (!this.hidden.delete(roomId)) return;
    if (this.joined.has(roomId) && this.status === 'ready') this.rejoin(roomId);
  }

  // Marks a chat read, only if connected now: never queued (see
  // lib/chatPresence.js canMarkRead). Resolves null when not sent.
  markRead(roomId) {
    if (this.status !== 'ready') return Promise.resolve(null);
    return this.request('read', { roomId });
  }

  flush() {
    // Re-join rooms the screen still has open, then send anything queued.
    this.rejoinOpen();
    const queued = this.queue;
    this.queue = [];
    for (const message of queued) this.raw(message);
    for (const payload of this.outbox.values()) this.trySend(payload);
  }

  // Open a room by id, an event's chat by eventId, or a DM by userId.
  async join({ roomId, eventId, userId }) {
    const reply = userId
      ? await this.request('dm', { userId })
      : await this.request('join', roomId ? { roomId } : { eventId });
    this.joined.add(reply.roomId);
    return reply;
  }

  leave(roomId) {
    const wasHidden = this.hidden.delete(roomId);
    if (!this.joined.delete(roomId) || wasHidden) return;
    if (this.status === 'ready') this.raw({ type: 'leave', roomId });
  }

  // Optimistic send: returns the pending message immediately.
  // body, and/or imageUrl ("pinstripe:<id>" from /api/v1/chat/images), or a
  // location { latitude, longitude, name }. A reply passes the browser's copy
  // of the original as replyToMessage (or just its replyToId): the pending
  // message shows its quote until the server's own arrives on `sent`. A
  // reply to a message that isn't sent yet (a pending id) is sent as a
  // plain message, as the server would refuse it. mentions: who it @mentions
  // (mentions.js), over body; the server keeps the ones it allows.
  send(roomId, { body, mentions, replyToId, replyToMessage, imageUrl, location, kind = 'send' }) {
    const clientId = makeClientId();
    const asked = replyToId || replyToMessage?.id || undefined;
    const replyId = isPendingId(asked) ? undefined : asked;
    const payload = { kind, roomId, clientId, body, replyToId: replyId, imageUrl, location };
    if (mentions?.length) payload.mentions = mentions;
    this.outbox.set(clientId, payload);
    const optimistic = {
      id: `${PENDING_PREFIX}${clientId}`,
      clientId,
      roomId,
      kind: kind === 'announce' ? 'ANNOUNCEMENT' : location ? 'LOCATION' : imageUrl ? 'IMAGE' : 'TEXT',
      body,
      mentions: mentions || [],
      imageUrl: imageUrl || null,
      location: location || null,
      replyToId: replyId || null,
      replyTo: replyToMessage && replyId && replyToMessage.id === replyId ? buildReplyTo(replyToMessage) : null,
      reactions: emptyReactions(),
      preview: null,
      editedAt: null,
      createdAt: new Date().toISOString(),
      sender: this.user ? { id: this.user.id, name: this.user.name, isAdmin: this.user.isAdmin } : null,
      status: 'pending'
    };
    this.trySend(payload);
    return optimistic;
  }

  // Your reaction to a message (one emoji), or null to take it off. The
  // `reaction` event that follows (on every device) carries the new summary.
  async react(messageId, emoji) {
    await this.request('react', { messageId, emoji: emoji ?? null });
  }

  // Who reacted, with what: [{ user: { id, name, photoUrl }, emoji, at }].
  async reactions(messageId) {
    const reply = await this.request('reactions', { messageId });
    return reply.people || [];
  }

  // Edits your own text message or photo caption; resolves with the edited
  // message. The server doesn't send `edited` back to this connection, so it
  // is emitted here for the open chat (applyEdit is idempotent).
  // mentions: all of them again, for the new text.
  async edit(messageId, body, mentions = []) {
    const reply = await this.request('edit', { messageId, body, mentions });
    this.emit('edited', { type: 'edited', message: reply.message });
    return reply.message;
  }

  // Your own message: { messageId, readBy, notYet (null: don't show), reactions }.
  async messageInfo(messageId) {
    const { readBy, notYet, reactions } = await this.request('message_info', { messageId });
    return { messageId, readBy: readBy || [], notYet: notYet ?? null, reactions: reactions || [] };
  }

  // Takes the link card off your own message (a `preview` null event follows).
  async removePreview(messageId) {
    await this.request('remove_preview', { messageId });
  }

  // Who can be mentioned in a chat, by what's typed after "@" (at most 8):
  // [{ id, name, handle, photoUrl }]. Only if connected now: never queued.
  async mentionCandidates(roomId, q) {
    if (this.status !== 'ready') throw Object.assign(new Error('Not connected.'), { code: 'disconnected' });
    const reply = await this.request('mention_candidates', { roomId, q });
    return reply.people || [];
  }

  // Whether this server has search inside a chat, and history around a
  // message for opening what it finds. Known once connected.
  get canSearch() {
    return this.features.includes('search');
  }

  // Messages in a chat with q in them, newest first, a page at a time
  // (`before`: the last one's id): { results, more }. Only if connected now:
  // never queued.
  async search(roomId, q, before) {
    if (this.status !== 'ready') throw Object.assign(new Error('Not connected.'), { code: 'disconnected' });
    if (!this.canSearch) throw Object.assign(new Error('Search isn’t available.'), { code: 'unknown_type' });
    const { results, more } = await this.request('search', { roomId, q, before });
    return { results: results || [], more: Boolean(more) };
  }

  // Mutes or unmutes a chat. The server tells the member's other devices
  // with `muted`; it is emitted here too, so every list and open chat on
  // this one hears it the same way.
  async mute(roomId, muted) {
    const reply = await this.request('mute', { roomId, muted });
    this.emit('muted', { type: 'muted', roomId, muted: Boolean(reply.muted) });
  }

  trySend(payload) {
    if (this.status !== 'ready') return;
    const { kind, ...rest } = payload;
    this.request(kind, rest).catch((error) => {
      // Network problems keep it in the outbox for the next reconnect;
      // a refusal from the server (blocked, too long…) fails it for good.
      if (error.code === 'disconnected' || error.code === 'timeout') return;
      this.outbox.delete(payload.clientId);
      this.emit('send_failed', { clientId: payload.clientId, roomId: payload.roomId, message: error.message, code: error.code });
    });
  }

  confirmSent(reply) {
    if (!reply.clientId) return;
    this.outbox.delete(reply.clientId);
    this.emit('sent', reply);
  }

  retry(clientId, roomId, body) {
    const payload = { kind: 'send', roomId, clientId, body };
    this.outbox.set(clientId, payload);
    this.trySend(payload);
  }
}
