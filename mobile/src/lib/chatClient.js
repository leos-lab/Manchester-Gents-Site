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
  constructor({ url, getToken, WebSocketImpl = globalThis.WebSocket, setTimer = (fn, ms) => setTimeout(fn, ms), clearTimer = (id) => clearTimeout(id), random = Math.random }) {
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
    // roomId -> how many open screens show it. A chat can be open twice (in
    // its tab and pushed from a notification): closing one mustn't stop live
    // updates for the other, so `leave` is only sent when the last one closes.
    this.joined = new Map();
    // roomId -> how many of those screens are out of sight (another screen
    // on top, another tab). With none in sight the server is told `leave`,
    // so it doesn't count the member as in the chat (that holds back their
    // pushes); `show` joins again and emits the reply as `rejoined`.
    this.hidden = new Map();
    // Joins on their way: { roomId }, null until the server says which room
    // it is (an event's chat, a DM). See letGo.
    this.joining = new Set();
    this.lettingGo = new Set(); // rooms to leave once those are answered
    this.failed = new Map(); // clientId -> payload of a message the server refused (for retry)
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

  // The app went to the background: drop the socket, so the chat server sees
  // the member as away at once and sends pushes for new messages (it skips
  // members who are online). Unsent messages stay in the outbox and open
  // rooms are re-joined when reconnectNow() runs on return.
  suspend() {
    if (this.status === 'closed' || this.status === 'unauthorized' || this.status === 'idle') return;
    this.clearTimer(this.retryTimer);
    const socket = this.socket;
    this.socket = null;
    if (socket) {
      socket.onclose = null;
      try {
        socket.close();
      } catch {}
    }
    this.failPending('Connection lost.');
    this.attempt = 0;
    this.setStatus('offline');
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

  // After an 'unauthorized' close: start again with a fresh token.
  restart() {
    if (this.status !== 'unauthorized') return;
    this.attempt = 0;
    this.status = 'idle';
    this.connect();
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
  // (`rejoined` carries them). Switched off: the room screen drops them on
  // the `me` event that follows.
  applyMe(settings) {
    const wasOn = this.user?.readReceipts !== false;
    this.user = { ...this.user, ...settings };
    if (!wasOn && this.user.readReceipts !== false && this.status === 'ready') this.rejoinOpen();
  }

  // Re-join rooms a screen has open and in sight; each reply is emitted as `rejoined`.
  rejoinOpen() {
    for (const roomId of this.joined.keys()) if (this.isLive(roomId)) this.rejoin(roomId);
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

  // Is one of the room's open screens in sight?
  isLive(roomId) {
    return (this.joined.get(roomId) || 0) > (this.hidden.get(roomId) || 0);
  }

  // One open screen of the room went out of sight.
  hide(roomId) {
    if (!this.joined.has(roomId)) return;
    const wasLive = this.isLive(roomId);
    this.hidden.set(roomId, Math.min((this.hidden.get(roomId) || 0) + 1, this.joined.get(roomId)));
    if (!wasLive || this.isLive(roomId)) return;
    this.timesHidden.set(roomId, (this.timesHidden.get(roomId) || 0) + 1);
    this.letGo(roomId);
  }

  // A hidden screen of the room is in sight again. `missed`: it may have
  // missed messages, so it's joined again (for `rejoined`) even while another
  // screen has kept the room open meanwhile (Message info over the chat).
  show(roomId, { missed = false } = {}) {
    const hidden = this.hidden.get(roomId) || 0;
    if (!hidden) return;
    const wasLive = this.isLive(roomId);
    if (hidden > 1) this.hidden.set(roomId, hidden - 1);
    else this.hidden.delete(roomId);
    if ((missed || !wasLive) && this.isLive(roomId) && this.status === 'ready') this.rejoin(roomId);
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
    const mine = { roomId: roomId || null };
    this.joining.add(mine);
    try {
      const reply = userId ? await this.request('dm', { userId }) : await this.request('join', roomId ? { roomId } : { eventId });
      this.joined.set(reply.roomId, (this.joined.get(reply.roomId) || 0) + 1);
      return reply;
    } finally {
      this.joining.delete(mine);
      for (const id of [...this.lettingGo]) this.letGo(id);
    }
  }

  // A room's details, as `join` gives them, without keeping it open (chat
  // info): out of it again at once, unless a screen has it in sight.
  async peek(target) {
    const reply = await this.join(target);
    this.leave(reply.roomId);
    return reply;
  }

  // No screen has the room in sight: tell the server. Not while a join that
  // could be for the same room is on its way (unfolding an iPhone Duo opens
  // the chat in the pane just before the pushed one closes): the server
  // would take the member out of the chat they've just opened, and nothing
  // live would reach it. It's looked at again once that join is answered.
  letGo(roomId) {
    this.lettingGo.delete(roomId);
    if (this.isLive(roomId) || this.status !== 'ready') return;
    if ([...this.joining].some((j) => !j.roomId || j.roomId === roomId)) this.lettingGo.add(roomId);
    else this.raw({ type: 'leave', roomId });
  }

  // A screen of the room closed; `hidden` if it was out of sight (see hide).
  leave(roomId, { hidden = false } = {}) {
    if (!this.joined.has(roomId)) return;
    const wasLive = this.isLive(roomId);
    if (hidden) this.dropHidden(roomId);
    const open = this.joined.get(roomId) - 1;
    if (open > 0) this.joined.set(roomId, open);
    else {
      this.joined.delete(roomId);
      this.hidden.delete(roomId);
    }
    if (wasLive && !this.isLive(roomId)) this.letGo(roomId);
  }

  // One fewer hidden screen, without joining (the screen is closing).
  dropHidden(roomId) {
    const hidden = this.hidden.get(roomId) || 0;
    if (hidden > 1) this.hidden.set(roomId, hidden - 1);
    else this.hidden.delete(roomId);
  }

  // Optimistic send: returns the pending message immediately.
  // body, and/or imageUrl ("pinstripe:<id>" from /api/v1/chat/images), or a
  // location { latitude, longitude, name }. A reply passes the phone's copy
  // of the original as replyToMessage (or just its replyToId): the pending
  // message shows its quote until the server's own arrives on `sent`. A
  // reply to a message that isn't sent yet (a pending id) is sent as a
  // plain message, as the server would refuse it. mentions: who it @mentions
  // (mentions.js), over body; the server keeps the ones it allows.
  send(roomId, message) {
    const { payload, optimistic } = this.prepare(roomId, message);
    this.dispatch(payload);
    return optimistic;
  }

  // The same without sending it yet: { payload, optimistic }, for a photo
  // that's shown while it uploads (`photo`; photoQueue.js adds its imageUrl
  // to the payload, then dispatches it). at: the time it shows, in ms.
  prepare(roomId, { body, mentions, replyToId, replyToMessage, imageUrl, location, kind = 'send', photo = false, at = Date.now() }) {
    const clientId = makeClientId();
    const asked = replyToId || replyToMessage?.id || undefined;
    const replyId = isPendingId(asked) ? undefined : asked;
    const payload = { kind, roomId, clientId, body, replyToId: replyId, imageUrl, location };
    if (mentions?.length) payload.mentions = mentions;
    const optimistic = {
      id: `${PENDING_PREFIX}${clientId}`,
      clientId,
      roomId,
      kind: kind === 'announce' ? 'ANNOUNCEMENT' : location ? 'LOCATION' : imageUrl || photo ? 'IMAGE' : 'TEXT',
      body,
      mentions: mentions || [],
      imageUrl: imageUrl || null,
      location: location || null,
      replyToId: replyId || null,
      replyTo: replyToMessage && replyId && replyToMessage.id === replyId ? buildReplyTo(replyToMessage) : null,
      reactions: emptyReactions(),
      preview: null,
      editedAt: null,
      createdAt: new Date(at).toISOString(),
      sender: this.user ? { id: this.user.id, name: this.user.name, isAdmin: this.user.isAdmin } : null,
      status: 'pending'
    };
    return { payload, optimistic };
  }

  // Sends it now, or on reconnecting.
  dispatch(payload) {
    this.outbox.set(payload.clientId, payload);
    this.trySend(payload);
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
  // is emitted here for every open screen (applyEdit is idempotent).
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
      this.failed.set(payload.clientId, payload);
      this.emit('send_failed', { clientId: payload.clientId, roomId: payload.roomId, message: error.message, code: error.code });
    });
  }

  confirmSent(reply) {
    if (!reply.clientId) return;
    this.outbox.delete(reply.clientId);
    this.emit('sent', reply);
  }

  // Sends a refused message again exactly as it was (photo, location or
  // announcement included). `fallback` rebuilds it when the original payload
  // is gone (e.g. the screen was reopened).
  retry(clientId, fallback = {}) {
    const payload = this.failed.get(clientId) || { kind: 'send', clientId, ...fallback };
    this.failed.delete(clientId);
    this.outbox.set(clientId, payload);
    this.trySend(payload);
  }
}
