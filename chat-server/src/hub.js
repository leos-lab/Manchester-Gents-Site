// Transport-agnostic chat logic. A "conn" is anything with send(obj) and close().
// server.js plugs real WebSockets in; tests plug in fakes.
import { CHAT_MESSAGE, CHAT_PHOTO, alertWords, isUnder18 } from './reports.js';
import { verifyChatToken } from './token.js';
import { COMMUNITY_ROOM_ID, displayName, emptyReactions, summariseReactions } from './store.js';
import { normaliseEmoji } from './emoji.js';
import { firstLink } from './links.js';
import { MAX_MENTIONS, keptMentions, mentionedIds, pickCandidates, readMentions, sameMentions, shapeMentions } from './mentions.js';
import { MIN_QUERY, readQuery } from './search.js';
import { parseWebPushNotice } from './webPush.js';

const MAX_BODY = 2000;
const RATE_WINDOW_MS = 10_000;
const RATE_MAX = 12;
// Read-only requests (Message info, who reacted) have a budget of their own,
// so refreshing an open panel never uses up the member's sends.
const LOOK_MAX = 30;
// Reporting hides a photo for everyone, so nobody can run through a chat's.
const REPORT_MAX = 5;
const TYPING_TTL_MS = 4000;
const PUSH_QUOTE_MAX = 60;
// Link previews: this many asked of the website at once; later ones wait in
// line (up to PREVIEW_QUEUE_MAX, beyond which they're dropped).
const PREVIEWS_AT_ONCE = 4;
const PREVIEW_QUEUE_MAX = 200;
// "Your chat list changed" goes out at once, then at most this often per
// chat while messages keep coming (each one makes a client load its list).
// Everyone online hears about the community chat, so that's less often.
const LIST_NEWS_MS = 2000;
const COMMUNITY_LIST_NEWS_MS = 10_000;
const NOT_ON_APP = 'They’re not on the new app or website yet, so you can’t add them.';
// The community chat is in everyone's list: they hear within this long of each
// other, so they don't all fetch their lists at once.
const COMMUNITY_SPREAD_MS = 5000;
// What this server can do that older ones can't, told to clients in `ready`
// so they only offer what will work. search: `search`, and `history` with
// `around` and `after`.
const FEATURES = ['search'];
// Messages that can carry a link preview (the ones whose words can be edited).
const PREVIEW_KINDS = new Set(['TEXT', 'IMAGE', 'ANNOUNCEMENT']);

// A message as the push names it: its words, cut short, or what it is.
function quoteForPush(msg) {
  if (msg.kind === 'LOCATION') return 'your location';
  const text = (msg.body || '').replace(/\s+/g, ' ').trim();
  if (!text) return msg.imageUrl ? 'your photo' : 'your message';
  const chars = [...text];
  return `"${chars.length > PUSH_QUOTE_MAX ? chars.slice(0, PUSH_QUOTE_MAX).join('') + '…' : text}"`;
}

// { latitude, longitude, name? } with sane coordinates, or null.
function parseLocation(loc) {
  if (!loc || typeof loc !== 'object') return null;
  const latitude = Number(loc.latitude);
  const longitude = Number(loc.longitude);
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return null;
  if (Math.abs(latitude) > 90 || Math.abs(longitude) > 180) return null;
  const name = typeof loc.name === 'string' ? loc.name.trim().slice(0, 120) || null : null;
  return { latitude, longitude, name };
}

// The member's own read-receipt settings, as their clients show them.
function receiptSettings(user) {
  return { readReceipts: user.readReceipts !== false, readReceiptsNoteSeen: Boolean(user.readReceiptsNoteSeenAt) };
}

// What decides whether a member's reads count: the switch, when it was last
// turned on, and whether they're blocked (store.js).
function receiptSwitch(user) {
  const onAt = user.readReceiptsOnAt ? new Date(user.readReceiptsOnAt).getTime() : null;
  return `${user.readReceipts !== false}|${onAt}|${Boolean(user.blocked)}`;
}

export class ChatHub {
  // requestPreview: (url) => Promise<{ id } | null>, the website's link
  // previews (see previewClient.js). Without it there are no previews.
  // sendWebPush: (userIds, { title, body, path }) => Promise, the browser
  // pusher's toUsers (webPush.js), for the website's sends; null with web push off.
  // setTimer: (fn, ms), for the tests; a waiting one never keeps the process up.
  constructor({ store, sendPush, secret, requestPreview = null, emailReport = null, sendWebPush = null, log = console, setTimer = (fn, ms) => setTimeout(fn, ms).unref() }) {
    this.store = store;
    this.sendPush = sendPush;
    this.sendWebPush = sendWebPush;
    this.secret = secret;
    this.requestPreview = requestPreview;
    // ({ messageId, reporterId }) => the website emails the club about it.
    this.emailReport = emailReport;
    this.log = log;
    this.rooms = new Map(); // roomId -> Set<conn>
    this.conns = new Set();
    this.previewQueue = []; // waiting preview requests
    this.previewsInFlight = 0;
    this.previewWaiters = []; // resolved when no preview request is left (tests)
    this.reactionSends = new Map(); // messageId -> the last reaction send queued for it
    this.setTimer = setTimer;
    this.listNews = new Map(); // roomId -> changes to its line in the chat list, waiting to be told
    this.receiptsSeen = new Map(); // userId -> their read-receipt switch as last seen
  }

  attach(conn) {
    conn.state = { user: null, rooms: new Set(), sent: [], looked: [], asked: [], searched: [], jumped: [], reported: [], typingAt: 0 };
    this.conns.add(conn);
  }

  detach(conn) {
    for (const eventId of conn.state?.rooms || []) this.rooms.get(eventId)?.delete(conn);
    this.conns.delete(conn);
  }

  // Ends a member's connection from this side: from now on nothing goes to
  // it or is taken from it, though the socket takes a moment to close.
  drop(conn) {
    this.detach(conn);
    conn.state.dropped = true;
    conn.close();
  }

  reply(conn, req, payload) {
    conn.send({ ...payload, ...(req?.ref !== undefined ? { ref: req.ref } : {}) });
  }

  fail(conn, req, code, message) {
    this.reply(conn, req, { type: 'error', code, message });
  }

  broadcast(roomId, payload, { except } = {}) {
    for (const c of this.rooms.get(roomId) || []) {
      if (c === except) continue;
      // Hide messages from people this member has blocked.
      if (payload.type === 'message' && payload.message.sender && c.state.blocked?.has(payload.message.sender.id)) continue;
      c.send(payload);
    }
  }

  onlineUserIds(roomId) {
    return [...(this.rooms.get(roomId) || [])].map((c) => c.state.user.id);
  }

  async handle(conn, raw) {
    if (conn.state.dropped) return;
    let req;
    try {
      req = typeof raw === 'string' ? JSON.parse(raw) : raw;
    } catch {
      return this.fail(conn, null, 'bad_json', 'Message was not valid JSON.');
    }
    if (!req || typeof req.type !== 'string') return this.fail(conn, req, 'bad_request', 'Missing type.');

    try {
      if (req.type === 'auth') return await this.auth(conn, req);
      if (!conn.state.user) return this.fail(conn, req, 'unauthenticated', 'Send auth first.');
      const handler = {
        rooms: this.rooms_,
        react: this.react,
        reactions: this.reactionsList,
        message_info: this.messageInfo,
        join: this.join,
        dm: this.dm,
        leave: this.leave,
        history: this.history,
        search: this.search,
        send: (c, r) => this.inTurn(c, () => this.sendMessage(c, r)),
        announce: (c, r) => this.inTurn(c, () => this.sendMessage(c, r, 'ANNOUNCEMENT')),
        read: this.read,
        typing: this.typing,
        mute: this.mute,
        delete: this.deleteMessage,
        edit: this.editMessage,
        remove_preview: this.removePreview,
        report: this.report,
        block: this.block,
        unblock: this.unblock,
        create_group: this.createGroup,
        add_members: this.addMembers,
        leave_group: this.leaveGroup,
        group_members: this.groupMembers,
        mention_candidates: this.mentionCandidates,
        set_admin: this.setAdmin,
        remove_member: this.removeMember,
        rename_group: this.renameGroup,
        ping: (c, r) => this.reply(c, r, { type: 'pong' })
      }[req.type];
      if (!handler) return this.fail(conn, req, 'unknown_type', `Unknown type ${req.type}.`);
      return await handler.call(this, conn, req);
    } catch (error) {
      this.log.error('chat handler error', req.type, error);
      return this.fail(conn, req, 'server_error', 'Something went wrong.');
    }
  }

  async auth(conn, req) {
    // Chat tokens only (1 hour, from the website's /api/v1/chat/token). The
    // app's long sign-in token is signed with a key this server doesn't hold.
    const claims = verifyChatToken(req.token, this.secret);
    if (!claims || claims.kind !== 'chat') return this.fail(conn, req, 'bad_token', 'Sign in again.');
    const [user, version] = await Promise.all([this.store.getUser(claims.sub), this.store.getSessionVersion()]);
    // Same kill switches as the site: the global version logs everyone out; a
    // member's own version (bumped on password reset) signs out just them.
    if (!user || claims.sv !== version || (claims.uv ?? 0) !== (user.sessionVersion ?? 0)) {
      return this.fail(conn, req, 'bad_token', 'Sign in again.');
    }
    // A token from before they changed their address doesn't get them in until
    // the new one is confirmed (the website gives them no new token either).
    if (!user.emailConfirmed) return this.fail(conn, req, 'email_unverified', 'Confirm your email address first.');
    conn.state.user = user;
    this.receiptsSeen.set(user.id, receiptSwitch(user));
    conn.state.uv = claims.uv ?? 0;
    conn.state.sv = claims.sv;
    conn.state.blocked = new Set(await this.store.blockedIds(user.id));
    this.reply(conn, req, {
      type: 'ready',
      features: FEATURES,
      user: { id: user.id, name: displayName(user), isAdmin: user.role === 'ADMIN', ...receiptSettings(user) }
    });
  }

  async rooms_(conn, req) {
    const rooms = await this.store.listRooms(conn.state.user);
    this.reply(conn, req, { type: 'rooms', rooms });
  }

  // Open a room by roomId, or an event's chat by eventId (created on first use).
  async join(conn, req) {
    let roomId = req.roomId;
    if (!roomId && req.eventId) roomId = (await this.store.eventRoom(req.eventId))?.id;
    if (roomId === COMMUNITY_ROOM_ID) await this.store.communityRoom();
    const access = roomId ? await this.store.getAccess(conn.state.user, roomId) : { canRead: false };
    if (!access.canRead) return this.fail(conn, req, 'forbidden', 'RSVP to join this chat.');
    if (!this.rooms.has(roomId)) this.rooms.set(roomId, new Set());
    this.rooms.get(roomId).add(conn);
    conn.state.rooms.add(roomId);
    const viewer = this.viewer(conn);
    const [{ messages, more }, readStates, audience, readReceiptsFrom] = await Promise.all([
      this.store.historyPage(roomId, { blocked: [...viewer.blocked] }),
      this.store.readStates(roomId, viewer),
      this.store.receiptAudience(access, viewer),
      this.store.readReceiptsFrom()
    ]);
    this.reply(conn, req, {
      type: 'joined',
      roomId,
      kind: access.room.kind,
      eventId: access.room.eventId,
      title: access.title || null,
      otherUserId: access.otherUserId || null,
      canPost: access.canPost,
      // Event chats close 48h after the event; the app points people to the
      // community chat or DMs.
      closed: Boolean(access.closed),
      regarding: access.regarding || null,
      photoUrl: access.room.photoUrl || null,
      canManage: Boolean(access.canManage),
      closesAt: access.closesAt || null,
      muted: access.muted,
      messages: await this.decorate(this.filterBlocked(conn, messages), viewer),
      hasOlder: more,
      // Read receipts: where the others have read up to (as this member may
      // see it), how many could read a message of theirs, and the launch
      // time (messages before it show no receipt).
      readStates,
      audience,
      readReceiptsFrom
    });
  }

  // Group chats: any member can start one, name it, optionally say which
  // event it's about, and add people; members add more people or leave.
  async createGroup(conn, req) {
    const me = conn.state.user;
    const title = typeof req.title === 'string' ? req.title.trim().slice(0, 60) : '';
    const userIds = Array.isArray(req.userIds) ? req.userIds.filter((id) => typeof id === 'string' && id !== me.id).slice(0, 100) : [];
    if (!title) return this.fail(conn, req, 'bad_request', 'Give the group a name.');
    if (!userIds.length) return this.fail(conn, req, 'bad_request', 'Add at least one member.');
    const regardingEventId = typeof req.eventId === 'string' && req.eventId ? req.eventId : null;
    if (regardingEventId && !(await this.store.eventSummary(regardingEventId))) {
      return this.fail(conn, req, 'not_found', 'Event not found.');
    }
    if (!(await this.store.onApp(userIds)).length) return this.fail(conn, req, 'not_on_app', NOT_ON_APP);
    const room = await this.store.createGroup({ creatorId: me.id, title, userIds, regardingEventId });
    await this.systemMessage(room.id, me, `${displayName(me)} created the group`);
    for (const id of [me.id, ...userIds]) this.forEachConnOf(id, (c) => c.send({ type: 'rooms_changed' }));
    return this.join(conn, { ...req, roomId: room.id });
  }

  async addMembers(conn, req) {
    const access = await this.store.getAccess(conn.state.user, req.roomId);
    if (access.room?.kind !== 'GROUP' || !access.canPost) return this.fail(conn, req, 'forbidden', 'You can’t add people to this chat.');
    const userIds = Array.isArray(req.userIds) ? req.userIds.slice(0, 100) : [];
    if (userIds.length && !(await this.store.onApp(userIds)).length) return this.fail(conn, req, 'not_on_app', NOT_ON_APP);
    const added = await this.store.addGroupMembers(req.roomId, userIds);
    if (added.length) {
      const names = (await this.store.groupMembers(req.roomId)).filter((m) => added.includes(m.id)).map((m) => m.name);
      await this.systemMessage(req.roomId, conn.state.user, `${displayName(conn.state.user)} added ${names.join(', ')}`);
      for (const id of added) this.forEachConnOf(id, (c) => c.send({ type: 'rooms_changed' }));
    }
    this.reply(conn, req, { type: 'members_added', roomId: req.roomId, added });
  }

  async leaveGroup(conn, req) {
    const access = await this.store.getAccess(conn.state.user, req.roomId);
    if (access.room?.kind !== 'GROUP' || !access.canRead) return this.fail(conn, req, 'forbidden', 'Not in this group.');
    await this.systemMessage(req.roomId, conn.state.user, `${displayName(conn.state.user)} left`);
    await this.store.removeGroupMember(req.roomId, conn.state.user.id);
    // 'removed' closes the group on this member's other phones too; reason
    // 'left' so the app doesn't tell them someone took them out.
    this.forEachConnOf(conn.state.user.id, (c) => {
      if (c.state.rooms.delete(req.roomId)) this.rooms.get(req.roomId)?.delete(c);
      c.send({ type: 'removed', roomId: req.roomId, reason: 'left' });
      c.send({ type: 'rooms_changed' });
    });
    this.reply(conn, req, { type: 'left_group', roomId: req.roomId });
  }

  // Who's in a chat: a group's members, everyone going to an event, or every
  // member on the app for the community chat. (Not for DMs.)
  async groupMembers(conn, req) {
    if (req.roomId === COMMUNITY_ROOM_ID) await this.store.communityRoom();
    const access = await this.store.getAccess(conn.state.user, req.roomId);
    if (!access.canRead || access.room?.kind === 'DIRECT') return this.fail(conn, req, 'forbidden', 'Not in this chat.');
    const members = access.room.kind === 'GROUP' ? await this.store.groupMembers(req.roomId) : await this.store.roomMembers(access.room);
    this.reply(conn, req, { type: 'group_members', roomId: req.roomId, members });
  }

  // Group admins: make or remove admins (never the last one), remove members,
  // rename the group.
  async manageable(conn, req) {
    const access = await this.store.getAccess(conn.state.user, req.roomId);
    if (access.room?.kind !== 'GROUP' || !access.canManage) {
      this.fail(conn, req, 'forbidden', 'Only group admins can do that.');
      return null;
    }
    return access;
  }

  async setAdmin(conn, req) {
    if (!(await this.manageable(conn, req))) return;
    const members = await this.store.groupMembers(req.roomId);
    const target = members.find((m) => m.id === req.userId);
    if (!target) return this.fail(conn, req, 'not_found', 'Not in this group.');
    const makeAdmin = req.isAdmin !== false;
    if (!makeAdmin && members.filter((m) => m.isAdmin).length === 1 && target.isAdmin) {
      return this.fail(conn, req, 'bad_request', 'A group needs at least one admin.');
    }
    await this.store.setGroupAdmin(req.roomId, req.userId, makeAdmin);
    await this.systemMessage(
      req.roomId,
      conn.state.user,
      makeAdmin ? `${displayName(conn.state.user)} made ${target.name} an admin` : `${target.name} is no longer an admin`
    );
    this.reply(conn, req, { type: 'ok' });
  }

  async removeMember(conn, req) {
    if (!(await this.manageable(conn, req))) return;
    const target = (await this.store.groupMembers(req.roomId)).find((m) => m.id === req.userId);
    if (!target || req.userId === conn.state.user.id) return this.fail(conn, req, 'bad_request', 'Use Leave group to leave.');
    await this.store.removeGroupMember(req.roomId, req.userId);
    await this.systemMessage(req.roomId, conn.state.user, `${displayName(conn.state.user)} removed ${target.name}`);
    this.forEachConnOf(req.userId, (c) => {
      if (c.state.rooms.delete(req.roomId)) this.rooms.get(req.roomId)?.delete(c);
      c.send({ type: 'removed', roomId: req.roomId });
      c.send({ type: 'rooms_changed' });
    });
    this.reply(conn, req, { type: 'ok' });
  }

  async renameGroup(conn, req) {
    if (!(await this.manageable(conn, req))) return;
    const title = typeof req.title === 'string' ? req.title.trim().slice(0, 60) : '';
    if (!title) return this.fail(conn, req, 'bad_request', 'Give the group a name.');
    await this.store.renameGroup(req.roomId, title);
    await this.systemMessage(req.roomId, conn.state.user, `${displayName(conn.state.user)} renamed the group to ${title}`);
    this.broadcast(req.roomId, { type: 'room_updated', roomId: req.roomId, title });
    // Its name is in the list, so members with it open hear too.
    await this.listsChanged({ id: req.roomId, kind: 'GROUP' });
    this.reply(conn, req, { type: 'ok' });
  }

  // From the website: a chat's picture changed.
  async onRoomChanged({ roomId, photoUrl }) {
    this.broadcast(roomId, { type: 'room_updated', roomId, photoUrl: photoUrl ?? null });
    const room = await this.store.roomById(roomId);
    if (room) await this.listsChanged(room);
  }

  // From the website: a member's profile photo was taken down (it's locked, see
  // lib/lockedPictures.js there). Open chats and lists stop showing it at once.
  // They're told whose, and never the photo's address.
  onAvatarGone({ userId }) {
    for (const c of this.conns) if (c.state.user) c.send({ type: 'avatar_gone', userId });
  }

  // A line in the chat about what happened (created, added, left).
  async systemMessage(roomId, actor, body) {
    const { message } = await this.store.insertMessage({ roomId, userId: actor.id, kind: 'SYSTEM', body });
    await this.broadcastMessage(roomId, message);
    await this.listsChanged({ id: roomId, kind: 'GROUP' }, { senderId: actor.id, exceptIn: true });
  }

  // Start (or reopen) a DM with any member who's on the app.
  async dm(conn, req) {
    const me = conn.state.user;
    const other = req.userId ? await this.store.getUser(req.userId) : null;
    if (!other || other.id === me.id || other.isPlaceholder || other.blocked) {
      return this.fail(conn, req, 'not_found', 'Member not found.');
    }
    if (!other.onApp) {
      return this.fail(conn, req, 'not_on_app', `${displayName(other)} isn’t on the new app or website yet, so you can’t message them.`);
    }
    const room = await this.store.directRoom(me.id, other.id);
    return this.join(conn, { ...req, roomId: room.id });
  }

  leave(conn, req) {
    this.rooms.get(req.roomId)?.delete(conn);
    conn.state.rooms.delete(req.roomId);
    this.reply(conn, req, { type: 'left', roomId: req.roomId });
  }

  async history(conn, req) {
    const access = await this.store.getAccess(conn.state.user, req.roomId);
    if (!access.canRead) return this.fail(conn, req, 'forbidden', 'RSVP to join this chat.');
    const text = (value) => (typeof value === 'string' && value ? value : null);
    const viewer = this.viewer(conn);
    const blocked = [...viewer.blocked];
    const answer = async (messages, extra) =>
      this.reply(conn, req, { type: 'history', roomId: req.roomId, messages: await this.decorate(this.filterBlocked(conn, messages), viewer), ...extra });

    const around = text(req.around);
    if (around) {
      // A jump, with a limit of its own: scrolling, however fast, asks for
      // pages before and after instead.
      if (this.rateLimited(conn, 'jumped', LOOK_MAX)) return this.fail(conn, req, 'rate_limited', 'Slow down a little.');
      const page = await this.store.historyAround(req.roomId, around, { blocked });
      if (!page) return this.fail(conn, req, 'not_found', 'Message not found.');
      return answer(page.messages, { around, hasOlder: page.hasOlder, hasNewer: page.hasNewer });
    }
    const after = text(req.after);
    if (after) {
      const { messages, more } = await this.store.historyPage(req.roomId, { after, afterId: text(req.afterId), blocked });
      return answer(messages, { hasNewer: more });
    }
    const { messages, more } = await this.store.historyPage(req.roomId, { before: req.before, beforeId: text(req.beforeId), blocked });
    return answer(messages, { hasOlder: more });
  }

  // Messages in a chat with these words in them, newest first, 30 at a time
  // (`before`: the last one's id, for the next page). The same access as
  // history; what's left out is in store.searchMessages. It marks nothing
  // read. A connection's searches run one at a time: they're asked for as
  // someone types, and one member shouldn't take all the database's time.
  async search(conn, req) {
    if (this.rateLimited(conn, 'searched', LOOK_MAX)) return this.fail(conn, req, 'rate_limited', 'Slow down a little.');
    const turn = (conn.state.searching || Promise.resolve()).then(() => (conn.state.dropped ? undefined : this.searchNow(conn, req)));
    conn.state.searching = turn.catch(() => {});
    return turn;
  }

  async searchNow(conn, req) {
    const access = await this.store.getAccess(conn.state.user, req.roomId);
    if (!access.canRead) return this.fail(conn, req, 'forbidden', 'Not in this chat.');
    const q = readQuery(req.q);
    if (!q) return this.fail(conn, req, 'too_short', `Type at least ${MIN_QUERY} characters.`);
    const found = await this.store.searchMessages(access.room.id, q, {
      before: typeof req.before === 'string' && req.before ? req.before : null,
      blocked: [...conn.state.blocked]
    });
    if (!found) return this.fail(conn, req, 'not_found', 'Message not found.');
    // Someone blocked while it ran is left out too.
    const results = found.results.filter((m) => !m.sender || !conn.state.blocked.has(m.sender.id));
    this.reply(conn, req, { type: 'search', roomId: req.roomId, q, results, more: found.more });
  }

  // Who is looking: their id, the people they've blocked and whether they
  // have read receipts on.
  viewer(conn) {
    return { id: conn.state.user.id, blocked: conn.state.blocked, readReceipts: conn.state.user.readReceipts !== false };
  }

  // Every message the hub sends to one member goes through here: the fields
  // that differ per viewer (reactions) are added for that viewer. Deleted
  // messages show none.
  async decorate(messages, viewer) {
    const live = messages.filter((m) => !m.deleted).map((m) => m.id);
    const reactions = await this.store.reactionSummaries(live, viewer);
    // A quote hides its text and photo from a viewer who blocked its author,
    // or whose author blocked them.
    const authors = [...new Set(messages.map((m) => m.replyTo?.sender?.id).filter((id) => id && !viewer.blocked.has(id)))];
    const blockedBy = await this.store.blockersAmong(viewer.id, authors);
    return messages.map((m) => {
      const out = { ...m, reactions: reactions.get(m.id) || emptyReactions() };
      const q = m.replyTo;
      if (q) {
        const hide = q.sender && (viewer.blocked.has(q.sender.id) || blockedBy.has(q.sender.id));
        out.replyTo = hide ? { ...q, text: null, imageUrl: null, blocked: true } : q;
      }
      return out;
    });
  }

  // A brand-new message to everyone in the room.
  broadcastMessage(roomId, message, { except } = {}) {
    return this.sendToRoom(roomId, 'message', this.fresh(message), { except });
  }

  // A message (new or edited) to everyone in the room who sees its sender's
  // messages. Plain messages look the same to all, so they share one payload;
  // a reply's quote can differ per viewer (blocks), so it goes out in two
  // versions: one query finds who gets the masked one, then the send itself
  // is synchronous, so messages keep their order.
  async sendToRoom(roomId, type, message, { except } = {}) {
    const conns = [...(this.rooms.get(roomId) || [])].filter((c) => c !== except && !(message.sender && c.state.blocked?.has(message.sender.id)));
    const quote = message.replyTo;
    if (!message.replyToId || !quote) {
      for (const c of conns) c.send({ type, message });
      return;
    }
    const authorId = quote.sender?.id;
    const blockedByAuthor = authorId
      ? await this.store.blockedByAmong(
          authorId,
          conns.map((c) => c.state.user.id)
        )
      : new Set();
    const masked = { ...message, replyTo: { ...quote, text: null, imageUrl: null, blocked: true } };
    for (const c of conns) {
      const hide = authorId && (c.state.blocked?.has(authorId) || blockedByAuthor.has(c.state.user.id));
      c.send({ type, message: hide ? masked : message });
    }
  }

  // A brand-new message looks the same to everyone (nobody has reacted yet),
  // so one payload goes to the whole room.
  fresh(message) {
    return { ...message, reactions: emptyReactions() };
  }

  filterBlocked(conn, messages) {
    return messages.filter((m) => !m.sender || !conn.state.blocked.has(m.sender.id));
  }

  // Sends, reactions and edits share one budget ('sent'); read-only requests
  // ('looked') have their own, larger one, and so does the @mention picker
  // ('asked'), which asks as you type.
  rateLimited(conn, budget = 'sent', max = RATE_MAX) {
    const now = Date.now();
    conn.state[budget] = conn.state[budget].filter((t) => now - t < RATE_WINDOW_MS);
    if (conn.state[budget].length >= max) return true;
    conn.state[budget].push(now);
    return false;
  }

  lookLimited(conn) {
    return this.rateLimited(conn, 'looked', LOOK_MAX);
  }

  // The mentions to keep of those a client asked for, over the text as it
  // will be stored: well-formed ones (readMentions), of people who can read
  // the chat, with no block either way. The rest are dropped quietly. None in
  // DMs, nor before the database has the column.
  // lead: how much trimming took off the front of the client's text.
  async checkMentions(asked, { body, lead = 0, room, senderId }) {
    if (room.kind === 'DIRECT') return [];
    const found = readMentions(asked, body, lead);
    if (!found.length || !(await this.store.hasMentions())) return [];
    const allowed = await this.store.mentionable(room.id, senderId, mentionedIds(found));
    return found.filter((m) => allowed.has(m.userId)).slice(0, MAX_MENTIONS);
  }

  // These members' chat lists are out of date (a message that mentions them
  // came, changed or went), whether or not they have the chat open.
  // exceptIn: leaves out phones and browsers with this chat open, which have
  // had the message itself (and are marking it read).
  refreshLists(userIds, { exceptIn = null } = {}) {
    for (const id of userIds) this.forEachConnOf(id, (c) => !c.state.rooms.has(exceptIn) && c.send({ type: 'rooms_changed' }));
  }

  // A chat's line in the chat list changed (a message came, changed or
  // went): tell everyone who has it in their list and is connected. Straight
  // away, then together with any others that follow within LIST_NEWS_MS.
  //   senderId  whose message: people who've blocked them hear nothing
  //   exceptIn  not to phones and browsers with the chat open, which have had
  //             the message itself
  //   told      members who know already (refreshLists)
  // Never throws: the message itself is sent and saved by now.
  async listsChanged(room, { senderId = null, exceptIn = false, told = [] } = {}) {
    const change = { senderId, exceptIn, told: new Set(told) };
    const waiting = this.listNews.get(room.id);
    if (waiting) {
      waiting.push(change);
      return;
    }
    this.listNews.set(room.id, []);
    this.setTimer(() => this.moreListNews(room), room.kind === 'COMMUNITY' ? COMMUNITY_LIST_NEWS_MS : LIST_NEWS_MS);
    await this.sendListNews(room, [change]);
  }

  moreListNews(room) {
    const [first, ...rest] = this.listNews.get(room.id) || [];
    this.listNews.delete(room.id);
    if (!first) return undefined;
    // One send for all of them, and the wait starts again.
    this.listNews.set(room.id, []);
    this.setTimer(() => this.moreListNews(room), room.kind === 'COMMUNITY' ? COMMUNITY_LIST_NEWS_MS : LIST_NEWS_MS);
    return this.sendListNews(room, [first, ...rest]);
  }

  async sendListNews(room, changes) {
    try {
      const listedTo = await this.store.listedTo(room);
      for (const c of this.conns) {
        const id = c.state.user?.id;
        if (!id || (listedTo && !listedTo.has(id))) continue;
        const news = changes.some(
          ({ senderId, exceptIn, told }) => !told.has(id) && !(senderId && c.state.blocked.has(senderId)) && !(exceptIn && c.state.rooms.has(room.id))
        );
        if (!news) continue;
        const tell = () => this.conns.has(c) && c.send({ type: 'rooms_changed' });
        if (room.kind === 'COMMUNITY') this.setTimer(tell, Math.random() * COMMUNITY_SPREAD_MS);
        else tell();
      }
    } catch (error) {
      this.log.error('telling chat lists failed', error?.message || error);
    }
  }

  // Who can be mentioned here, for the picker shown while "@…" is typed: at
  // most 8 people who can read the chat, by the name or handle members see.
  async mentionCandidates(conn, req) {
    if (this.rateLimited(conn, 'asked', LOOK_MAX)) return this.fail(conn, req, 'rate_limited', 'Slow down a little.');
    const access = await this.store.getAccess(conn.state.user, req.roomId);
    if (!access.canRead || access.room.kind === 'DIRECT') return this.fail(conn, req, 'forbidden', 'Not in this chat.');
    const q = typeof req.q === 'string' ? req.q.slice(0, 64) : '';
    const people = pickCandidates(await this.store.mentionPeople(access.room.id, conn.state.user.id, q), q);
    this.reply(conn, req, { type: 'mention_candidates', roomId: req.roomId, q, people });
  }

  // A connection's messages are sent one at a time, in the order they came: a
  // client that reconnects sends all it has waiting at once, and one with
  // mentions or a reply to check takes longer than the next. One that fails
  // doesn't hold up the rest, and other requests don't wait.
  inTurn(conn, send) {
    const turn = (conn.state.sending || Promise.resolve()).then(() => (conn.state.dropped ? undefined : send()));
    conn.state.sending = turn.catch(() => {});
    return turn;
  }

  async sendMessage(conn, req, kind = 'TEXT') {
    const user = conn.state.user;
    const raw = typeof req.body === 'string' ? req.body : '';
    const body = raw.trim();
    // Photos are uploaded through the website first (stored privately on
    // Pinstripe as "pinstripe:<id>"; only people in the chat can load them).
    const imageUrl = typeof req.imageUrl === 'string' && /^pinstripe:[A-Za-z0-9_-]+$/.test(req.imageUrl) ? req.imageUrl : null;
    const location = parseLocation(req.location);
    if (!body && !imageUrl && !location) return this.fail(conn, req, 'empty', 'Message is empty.');
    if (body.length > MAX_BODY) return this.fail(conn, req, 'too_long', `Keep it under ${MAX_BODY} characters.`);
    if (this.rateLimited(conn)) return this.fail(conn, req, 'rate_limited', 'Slow down a little.');

    const access = await this.store.getAccess(user, req.roomId);
    if (!access.canPost) return this.fail(conn, req, 'forbidden', 'You can’t post in this chat.');
    if (kind === 'ANNOUNCEMENT' && (!access.isAdmin || access.room.kind === 'DIRECT')) {
      return this.fail(conn, req, 'forbidden', 'Announcements are for admins in event and community chats.');
    }
    // Safeguarding: no photos in one-to-one chats or members' own groups.
    // Checked here so an older app can't send one either.
    if (imageUrl && ['DIRECT', 'GROUP'].includes(access.room.kind)) {
      return this.fail(conn, req, 'photos_off', 'Private chats are photo-free, to help look after everyone. Share photos in the night and community chats.');
    }
    if (imageUrl && (await this.store.isPhotoHeld(imageUrl))) return this.fail(conn, req, 'photo_held', 'That photo can’t be sent.');

    // A reply must quote a message in this same chat (never one from another).
    const replyToId = typeof req.replyToId === 'string' && req.replyToId ? req.replyToId : null;
    if (replyToId) {
      const original = await this.store.getMessage(replyToId);
      if (!original || original.roomId !== req.roomId) return this.fail(conn, req, 'bad_reply', 'Couldn’t find that message.');
    }

    const mentions = await this.checkMentions(req.mentions, { body, lead: raw.length - raw.trimStart().length, room: access.room, senderId: user.id });

    const { message, duplicate } = await this.store.insertMessage({
      roomId: req.roomId,
      userId: user.id,
      kind: kind === 'TEXT' && location ? 'LOCATION' : kind === 'TEXT' && imageUrl ? 'IMAGE' : kind,
      body: body || null,
      imageUrl,
      location,
      replyToId,
      mentions,
      clientId: typeof req.clientId === 'string' ? req.clientId.slice(0, 64) : null
    });
    const [shown] = await this.decorate([message], this.viewer(conn));
    this.reply(conn, req, { type: 'sent', clientId: message.clientId, message: shown });
    if (duplicate) return;
    await this.broadcastMessage(req.roomId, message, { except: conn });
    if (PREVIEW_KINDS.has(message.kind)) this.queuePreview(message.id, firstLink(message.body));

    // Their chat lists show the "@" straight away.
    const mentioned = mentionedIds(message.mentions);
    this.refreshLists(mentioned, { exceptIn: req.roomId });
    await this.listsChanged(access.room, { senderId: user.id, exceptIn: true, told: mentioned });
    if (!this.sendPush) return;

    // One push each: someone mentioned gets "Alfie mentioned you in …" (even
    // with the chat muted, and in the community chat), everyone else the
    // usual one. Nobody who has the chat open now.
    const isAnnouncement = kind === 'ANNOUNCEMENT';
    const inChat = this.onlineUserIds(req.roomId);
    const sender = message.sender?.name || 'Manchester Gents';
    const text = body || (location ? `shared a location${location.name ? `: ${location.name}` : ''}` : 'sent a photo');
    const push = (targets, title, words) => {
      if (!targets.length) return;
      this.sendPush(targets, {
        title,
        body: words,
        data: { roomId: req.roomId, messageId: message.id, url: `mcrgents://chat/${req.roomId}` },
        threadId: `room-${req.roomId}`
      }).catch((e) => this.log.error('push failed', e));
    };
    if (mentioned.length) {
      const where = access.room.kind === 'COMMUNITY' ? 'the community chat' : access.title;
      push(await this.store.mentionPushTargets(mentioned, user.id, { excludeUserIds: inChat }), `${sender} mentioned you in ${where}`, text);
    }
    // The community chat is busy; apart from mentions, only announcements
    // there send a push.
    if (access.room.kind === 'COMMUNITY' && !isAnnouncement) return;
    const isDm = access.room.kind === 'DIRECT';
    push(
      await this.store.pushTargets(access, user.id, { includeMuted: isAnnouncement, excludeUserIds: [...inChat, ...mentioned] }),
      isDm ? sender : isAnnouncement ? `📣 ${access.title || 'Manchester Gents'}` : access.title,
      isDm || isAnnouncement ? text : `${sender}: ${text}`
    );
  }

  async read(conn, req) {
    const access = await this.store.getAccess(conn.state.user, req.roomId);
    if (!access.canRead) return this.fail(conn, req, 'forbidden', 'Not in this chat.');
    const { at, counted, cleared } = await this.store.markRead(req.roomId, conn.state.user.id);
    this.reply(conn, req, { type: 'read', roomId: req.roomId });
    // The unread count and the "@" go from their other phones and browsers too.
    if (cleared) this.forEachConnOf(conn.state.user.id, (c) => c !== conn && c.send({ type: 'rooms_changed' }));
    // Nothing to tell anyone while the reader has receipts off.
    if (counted) this.sendReadState(req.roomId, conn.state.user.id, at, conn.state.blocked);
  }

  // A member's read position (at: ISO, or null to hide it) to everyone else
  // in the chat who sees receipts, except people who have blocked them or
  // whom they've blocked (readerBlocked). No queries, so it keeps order.
  sendReadState(roomId, userId, at, readerBlocked) {
    const payload = { type: 'read_state', roomId, userId, at };
    for (const c of this.rooms.get(roomId) || []) {
      const viewer = c.state.user;
      if (viewer.id === userId || viewer.readReceipts === false) continue;
      if (c.state.blocked?.has(userId) || readerBlocked.has(viewer.id)) continue;
      c.send(payload);
    }
  }

  // Message info, for your own messages: who has read it and when (newest
  // first), who hasn't yet (not in the community chat), and the reactions.
  // No read lists for a viewer with receipts off, or for a message sent
  // before receipts launched.
  async messageInfo(conn, req) {
    if (this.lookLimited(conn)) return this.fail(conn, req, 'rate_limited', 'Slow down a little.');
    const found = await this.reactable(conn, req);
    if (!found) return;
    const { msg, access } = found;
    if (msg.userId !== conn.state.user.id) return this.fail(conn, req, 'forbidden', 'Not your message.');
    const viewer = this.viewer(conn);
    const [states, reactions, from] = await Promise.all([
      this.store.readStates(msg.roomId, viewer),
      this.store.reactionPeople(msg.id, viewer),
      this.store.readReceiptsFrom()
    ]);
    const sentAt = new Date(msg.createdAt).getTime();
    const shown = viewer.readReceipts && from !== null && sentAt >= Date.parse(from);
    const readBy = shown
      ? states.filter((s) => Date.parse(s.at) >= sentAt).map((s) => ({ user: { id: s.userId, name: s.name, photoUrl: s.photoUrl }, at: s.at }))
      : [];
    const notYet =
      shown && access.room.kind !== 'COMMUNITY' ? await this.store.notYetRead(msg.roomId, viewer, [msg.userId, ...readBy.map((r) => r.user.id)]) : null;
    this.reply(conn, req, { type: 'message_info', messageId: msg.id, readBy, notYet, reactions });
  }

  typing(conn, req) {
    if (!conn.state.rooms.has(req.roomId)) return;
    const now = Date.now();
    if (now - conn.state.typingAt < TYPING_TTL_MS / 2) return;
    conn.state.typingAt = now;
    const user = conn.state.user;
    const payload = { type: 'typing', roomId: req.roomId, user: { id: user.id, name: displayName(user) } };
    // Not to anyone who has blocked this member (they never see the
    // messages), nor anyone this member has blocked.
    for (const c of this.rooms.get(req.roomId) || []) {
      if (c === conn || c.state.blocked?.has(user.id) || conn.state.blocked?.has(c.state.user.id)) continue;
      c.send(payload);
    }
  }

  // A message the member can see: in a chat they can read, not deleted.
  async reactable(conn, req) {
    const msg = typeof req.messageId === 'string' ? await this.store.getMessage(req.messageId) : null;
    const access = msg ? await this.store.getAccess(conn.state.user, msg.roomId) : null;
    if (msg && !access.canRead) {
      this.fail(conn, req, 'forbidden', 'Not in this chat.');
      return null;
    }
    if (!msg || msg.deletedAt) {
      this.fail(conn, req, 'not_found', 'Message not found.');
      return null;
    }
    return { msg, access };
  }

  // One reaction per member per message; emoji null takes it off.
  async react(conn, req) {
    const emoji = req.emoji === null ? null : normaliseEmoji(req.emoji);
    if (emoji === null && req.emoji !== null) return this.fail(conn, req, 'bad_emoji', 'Pick one emoji.');
    if (this.rateLimited(conn)) return this.fail(conn, req, 'rate_limited', 'Slow down a little.');
    const found = await this.reactable(conn, req);
    if (!found) return;
    const { msg, access } = found;
    if (msg.kind === 'SYSTEM') return this.fail(conn, req, 'not_reactable', 'You can’t react to that.');
    if (!access.canPost) return this.fail(conn, req, 'forbidden', 'You can’t react in this chat.');
    const user = conn.state.user;
    const changed = await this.store.setReaction(msg.id, user.id, emoji);
    this.reply(conn, req, { type: 'ok' });
    if (!changed) return;
    await this.sendReaction(msg, conn);
    if (emoji) await this.pushReaction(conn, msg, access, emoji);
  }

  // Everyone in the chat gets the summary as they see it. Nobody hears about
  // a reaction from someone they've blocked or who has blocked them. One
  // lookup of the message's reactions, then each viewer's summary is worked
  // out here and the sends are synchronous. A message's reaction sends run one
  // after another, so the newest summary always arrives last. One that fails
  // is logged by its own request (handle) and doesn't stop the next.
  sendReaction(msg, reactorConn) {
    const previous = this.reactionSends.get(msg.id) || Promise.resolve();
    const next = previous.catch(() => {}).then(() => this.sendReactionNow(msg, reactorConn));
    this.reactionSends.set(msg.id, next);
    const forget = () => this.reactionSends.get(msg.id) === next && this.reactionSends.delete(msg.id);
    next.then(forget, forget);
    return next;
  }

  async sendReactionNow(msg, reactorConn) {
    const reactor = reactorConn.state.user.id;
    const conns = [...(this.rooms.get(msg.roomId) || [])].filter((c) => !c.state.blocked.has(reactor) && !reactorConn.state.blocked.has(c.state.user.id));
    if (!conns.length) return;
    const viewerIds = [...new Set(conns.map((c) => c.state.user.id))];
    // Each row: a reaction, and which of these viewers its reactor has blocked.
    const rows = await this.store.reactionRows(msg.id, viewerIds);
    const summaries = new Map();
    for (const c of conns) {
      const id = c.state.user.id;
      if (!summaries.has(id)) {
        const visible = rows.filter((r) => !c.state.blocked.has(r.userId) && !r.blocks.includes(id));
        summaries.set(id, summariseReactions(visible, id));
      }
      c.send({ type: 'reaction', roomId: msg.roomId, messageId: msg.id, reactions: summaries.get(id) });
    }
  }

  // The author hears about it in DMs and groups (event and community chats
  // are too busy), unless they're in the chat, muted it, or blocked either way.
  async pushReaction(conn, msg, access, emoji) {
    const user = conn.state.user;
    const kind = access.room.kind;
    if (!this.sendPush || (kind !== 'DIRECT' && kind !== 'GROUP')) return;
    if (!msg.userId || msg.userId === user.id || conn.state.blocked.has(msg.userId)) return;
    const targets = (await this.store.pushTargets(access, user.id, { excludeUserIds: this.onlineUserIds(msg.roomId) })).filter((t) => t.userId === msg.userId);
    if (!targets.length) return;
    this.sendPush(targets, {
      title: displayName(user),
      body: `reacted ${emoji} to ${quoteForPush(msg)}`,
      data: { roomId: msg.roomId, messageId: msg.id, url: `mcrgents://chat/${msg.roomId}` },
      threadId: `room-${msg.roomId}`
    }).catch((e) => this.log.error('push failed', e));
  }

  // Who reacted to a message, with what.
  async reactionsList(conn, req) {
    if (this.lookLimited(conn)) return this.fail(conn, req, 'rate_limited', 'Slow down a little.');
    const found = await this.reactable(conn, req);
    if (!found) return;
    const people = await this.store.reactionPeople(found.msg.id, this.viewer(conn));
    this.reply(conn, req, { type: 'reactions', messageId: found.msg.id, people });
  }

  async mute(conn, req) {
    const access = await this.store.getAccess(conn.state.user, req.roomId);
    if (!access.canRead) return this.fail(conn, req, 'forbidden', 'Not in this chat.');
    await this.store.setMuted(req.roomId, conn.state.user.id, req.muted);
    const muted = Boolean(req.muted);
    this.reply(conn, req, { type: 'muted', roomId: req.roomId, muted });
    // Their other phones and browsers follow. rooms_changed is for builds
    // that don't know the muted event.
    this.forEachConnOf(conn.state.user.id, (c) => {
      if (c === conn) return;
      c.send({ type: 'muted', roomId: req.roomId, muted });
      c.send({ type: 'rooms_changed' });
    });
  }

  async deleteMessage(conn, req) {
    const msg = await this.store.getMessage(req.messageId);
    if (!msg) return this.fail(conn, req, 'not_found', 'Message not found.');
    const user = conn.state.user;
    const access = await this.store.getAccess(user, msg.roomId);
    const isOwn = msg.userId === user.id;
    // Admins moderate event chats; DMs stay private, so only the author deletes there.
    const canModerate = access.isAdmin && access.room?.kind === 'EVENT';
    if (!access.canRead || (!isOwn && !canModerate)) return this.fail(conn, req, 'forbidden', 'Not your message.');
    await this.store.softDelete(msg.id);
    this.broadcast(msg.roomId, { type: 'deleted', roomId: msg.roomId, messageId: msg.id });
    this.reply(conn, req, { type: 'ok' });
    // With the chat open too: old builds and tabs don't reload their list on
    // `deleted`, and would go on showing its words there.
    const mentioned = mentionedIds(msg.mentions);
    this.refreshLists(mentioned);
    await this.listsChanged(access.room, { senderId: msg.userId, told: mentioned });
  }

  // Your own text message or photo caption (or your own announcement), any
  // time. Earlier versions are kept for the admins' report screens. No push,
  // not even for a mention it adds. Its mentions are sent again with it; an
  // old build that doesn't send any keeps those its edit didn't move.
  async editMessage(conn, req) {
    const raw = typeof req.body === 'string' ? req.body : '';
    const body = raw.trim();
    if (body.length > MAX_BODY) return this.fail(conn, req, 'too_long', `Keep it under ${MAX_BODY} characters.`);
    if (this.rateLimited(conn)) return this.fail(conn, req, 'rate_limited', 'Slow down a little.');
    const user = conn.state.user;
    const msg = typeof req.messageId === 'string' ? await this.store.getMessage(req.messageId) : null;
    if (!msg) return this.fail(conn, req, 'not_found', 'Message not found.');
    if (msg.userId !== user.id) return this.fail(conn, req, 'forbidden', 'Not your message.');
    if (msg.deletedAt || !['TEXT', 'IMAGE', 'ANNOUNCEMENT'].includes(msg.kind)) return this.fail(conn, req, 'not_editable', 'You can’t edit that.');
    // A photo can lose its caption; text needs some words.
    if (!body && msg.kind !== 'IMAGE') return this.fail(conn, req, 'empty', 'Message is empty.');
    const access = await this.store.getAccess(user, msg.roomId);
    if (!access.canPost) return this.fail(conn, req, 'forbidden', 'You can’t post in this chat.');

    const viewer = this.viewer(conn);
    const had = shapeMentions(msg.mentions);
    const resent = req.mentions !== undefined;
    const mentions = await this.checkMentions(resent ? req.mentions : keptMentions(had, msg.body, body), {
      body,
      lead: resent ? raw.length - raw.trimStart().length : 0,
      room: access.room,
      senderId: user.id
    });
    // The same words again: nothing to save or tell anyone.
    if (body === (msg.body ?? '') && (!resent || sameMentions(mentions, had))) {
      const current = await this.store.messageWithSender(msg.id);
      if (!current) return this.fail(conn, req, 'not_found', 'Message not found.');
      const [shown] = await this.decorate([current], viewer);
      return this.reply(conn, req, { type: 'edited', message: shown });
    }
    // The same first link keeps its preview (not asked for again); a new
    // link clears the old card and asks for the new one; no link clears it.
    // A preview the sender removed stays removed.
    const link = firstLink(body);
    const keepPreview = link === firstLink(msg.body);
    const saved = await this.store.editMessage(msg.id, body || null, { keepPreview, seenBody: msg.body, mentions });
    if (!saved) return this.fail(conn, req, 'not_editable', 'You can’t edit that.');
    const { message, previewCleared, stale } = saved;
    const [shown] = await this.decorate([message], viewer);
    this.reply(conn, req, { type: 'edited', message: shown });
    // Without reactions: everyone keeps the ones they have.
    await this.sendToRoom(msg.roomId, 'edited', message, { except: conn });
    if (previewCleared) this.sendPreview(msg.roomId, msg.id, user.id, null);
    if (!msg.previewRemoved && (!keepPreview || stale)) this.queuePreview(msg.id, link);
    // Anyone it stopped or started mentioning: their "@" in the chat list.
    const [before, after] = [mentionedIds(had), mentionedIds(message.mentions)];
    const told = [...before.filter((id) => !after.includes(id)), ...after.filter((id) => !before.includes(id))];
    this.refreshLists(told);
    // The chat list shows the latest message's words.
    if ((await this.store.latestMessageId(msg.roomId)) === msg.id) await this.listsChanged(access.room, { senderId: user.id, told });
  }

  // The sender doesn't want their message's card (Remove preview). Saying it
  // twice is fine; everyone hears once.
  async removePreview(conn, req) {
    const found = await this.reactable(conn, req);
    if (!found) return;
    const { msg } = found;
    if (msg.userId !== conn.state.user.id) return this.fail(conn, req, 'forbidden', 'Not your message.');
    const changed = await this.store.removePreview(msg.id);
    this.reply(conn, req, { type: 'ok' });
    if (changed) this.sendPreview(msg.roomId, msg.id, msg.userId, null);
  }

  // A message's preview (or null: gone) to everyone in the chat who sees its
  // sender's messages. The same for every viewer, and no queries, so it
  // keeps its place in the order.
  sendPreview(roomId, messageId, senderId, preview) {
    const payload = { type: 'preview', roomId, messageId, preview };
    for (const c of this.rooms.get(roomId) || []) {
      if (senderId && c.state.blocked?.has(senderId)) continue;
      c.send(payload);
    }
  }

  // Asks the website about a message's link, without holding up the send or
  // edit. The answer is kept only if the message still wants it (see
  // store.setPreview); errors are logged, never thrown.
  queuePreview(messageId, url) {
    if (!this.requestPreview || !url) return;
    if (this.previewQueue.length >= PREVIEW_QUEUE_MAX) {
      this.log.warn?.('link preview queue full; skipped one');
      return;
    }
    this.previewQueue.push({ messageId, url });
    this.pumpPreviews();
  }

  pumpPreviews() {
    while (this.previewsInFlight < PREVIEWS_AT_ONCE && this.previewQueue.length) {
      const { messageId, url } = this.previewQueue.shift();
      this.previewsInFlight++;
      Promise.resolve()
        .then(() => this.fetchPreview(messageId, url))
        .catch((error) => this.log.error('link preview failed', error?.message || error))
        .finally(() => {
          this.previewsInFlight--;
          this.pumpPreviews();
          if (!this.previewsInFlight && !this.previewQueue.length) this.previewWaiters.splice(0).forEach((resolve) => resolve());
        });
    }
  }

  async fetchPreview(messageId, url) {
    const answer = await this.requestPreview(url);
    if (!answer?.id) return;
    const saved = await this.store.setPreview(messageId, answer.id, url);
    if (saved) this.sendPreview(saved.roomId, messageId, saved.senderId, saved.preview);
  }

  // Resolves once no preview request is waiting or running.
  previewsSettled() {
    if (!this.previewsInFlight && !this.previewQueue.length) return Promise.resolve();
    return new Promise((resolve) => this.previewWaiters.push(resolve));
  }

  async report(conn, req) {
    const msg = await this.store.getMessage(req.messageId);
    if (!msg) return this.fail(conn, req, 'not_found', 'Message not found.');
    const access = await this.store.getAccess(conn.state.user, msg.roomId);
    if (!access.canRead) return this.fail(conn, req, 'forbidden', 'Not in this chat.');
    if (this.rateLimited(conn, 'reported', REPORT_MAX)) return this.fail(conn, req, 'rate_limited', 'Slow down a little.');
    const lock = isUnder18(req.reason);
    await this.store.report(msg.id, conn.state.user.id, req.reason, { lock });
    const photo = msg.imageUrl ? await this.store.holdPhoto(msg.id, conn.state.user.id, req.reason, { lock }) : null;
    this.reply(conn, req, { type: 'ok' });
    for (const { id, roomId } of photo?.hidden || []) await this.onMessageDeleted({ roomId, messageId: id });
    if (photo?.banned) await this.onUserChanged({ userId: photo.banned });
    // Reports from the automated test accounts are kept, but don't alert anyone.
    if (await this.store.isTestUser?.(conn.state.user.id)) return;
    // Alert admins without quoting the message, which may be a private DM, or
    // the reporter's note.
    const locked = lock && photo?.held;
    const alert = {
      title: locked ? 'Urgent: a photo has been locked' : 'New report',
      body: locked ? 'A member says someone in it may be under 18. Don’t try to find or open it. Open the reports page to see what to do.' : alertWords(photo ? CHAT_PHOTO : CHAT_MESSAGE, req.reason)
    };
    await this.store
      .saveNotifications(await this.store.adminIds(), { ...alert, path: '/admin/reports' })
      .catch((error) => this.log.error('saving report notification failed', error?.message || error));
    this.emailReport?.({ messageId: msg.id, reporterId: conn.state.user.id });
    if (this.sendPush) {
      const admins = await this.store.adminPushTargets();
      if (admins.length) {
        this.sendPush(admins, {
          ...alert,
          urgent: true,
          // The app's screen, and the website's page for browsers.
          data: { path: '/admin/reports', webPath: '/admin/chat-reports' }
        }).catch((error) => this.log.error('report push failed', error?.message || error));
      }
    }
  }

  async block(conn, req) {
    if (!req.userId || req.userId === conn.state.user.id) return this.fail(conn, req, 'bad_request', 'Invalid user.');
    await this.store.block(conn.state.user.id, req.userId);
    this.forEachConnOf(conn.state.user.id, (c) => c.state.blocked.add(req.userId));
    this.reply(conn, req, { type: 'ok' });
  }

  async unblock(conn, req) {
    await this.store.unblock(conn.state.user.id, req.userId);
    this.forEachConnOf(conn.state.user.id, (c) => c.state.blocked.delete(req.userId));
    this.reply(conn, req, { type: 'ok' });
  }

  forEachConnOf(userId, fn) {
    for (const c of this.conns) if (c.state.user?.id === userId) fn(c);
  }

  // From the website: a message it posted (an admin announcement) goes out
  // live, and the lists that show the chat update. That includes people who've
  // blocked whoever posted it: an announcement is the club's.
  async onMessageCreated({ roomId, messageId }) {
    const message = await this.store.messageWithSender(messageId);
    if (!message || message.roomId !== roomId) return;
    await this.broadcastMessage(roomId, message);
    const room = await this.store.roomById(roomId);
    if (room) await this.listsChanged(room);
  }

  // From the website (admin moderation): a message was removed.
  async onMessageDeleted({ roomId, messageId }) {
    if (!roomId || !messageId) return;
    this.broadcast(roomId, { type: 'deleted', roomId, messageId });
    const [msg, room] = await Promise.all([this.store.getMessage(messageId), this.store.roomById(roomId)]);
    const mentioned = mentionedIds(msg?.mentions);
    this.refreshLists(mentioned);
    if (room) await this.listsChanged(room, { senderId: msg?.userId, told: mentioned });
  }

  // From the website: a member was banned/unbanned from chat, or changed
  // their read receipts or their email address. Reload their details so the
  // change applies to connections that are already open.
  async onUserChanged({ userId }) {
    const conns = [...this.conns].filter((c) => c.state.user?.id === userId);
    const openRooms = [...this.rooms].filter(([, room]) => room.size).map(([roomId]) => roomId);
    if (!conns.length && !openRooms.length) return;
    const user = await this.store.getUser(userId);
    // Removed, signed out everywhere (password reset), or with an address to
    // confirm: close their sockets. Their clients ask the website for a new
    // token, and its answer says which it is.
    // Only a change to the read-receipt switch changes anyone's read states
    // (a ban, the note or a password reset doesn't). A member not seen since
    // the server started may have changed it: their states go out.
    const seen = this.receiptsSeen.get(userId);
    const switched = Boolean(user) && (!seen || seen !== receiptSwitch(user));
    if (user) this.receiptsSeen.set(userId, receiptSwitch(user));
    else this.receiptsSeen.delete(userId);
    conns.forEach((c) => {
      if (!user || !user.emailConfirmed || (user.sessionVersion ?? 0) !== (c.state.uv ?? 0)) return this.drop(c);
      const before = receiptSettings(c.state.user);
      c.state.user = user;
      // Their other phones and browsers show the switch as it is now.
      const now = receiptSettings(user);
      if (before.readReceipts !== now.readReceipts || before.readReceiptsNoteSeen !== now.readReceiptsNoteSeen) c.send({ type: 'me', user: now });
    });
    if (switched) await this.resendReadStates(user, openRooms);
  }

  // Receipts switched off (or on): everyone with one of the member's chats
  // open gets their read position as it now counts, null hiding it.
  async resendReadStates(user, roomIds) {
    const [states, blocked] = await Promise.all([this.store.memberReadStates(user.id, roomIds), this.store.blockedIds(user.id)]);
    const theirBlocks = new Set(blocked);
    for (const { roomId, at } of states) this.sendReadState(roomId, user.id, at, theirBlocks);
  }

  // From the website: send these members' browsers a notification (it has
  // no VAPID private key). Anything that isn't a valid notice is dropped.
  async onWebPush(notice) {
    if (!this.sendWebPush) return;
    const parsed = parseWebPushNotice(notice);
    if (!parsed) return this.log.warn?.('web_push notice ignored: not valid');
    await this.sendWebPush(parsed.userIds, parsed.msg);
  }

  // "Log everyone out" on the website: every socket has to sign in again.
  onSessionVersionChanged() {
    [...this.conns].forEach((c) => c.state.user && c.close());
  }

  // Called from Postgres NOTIFY when an RSVP is created, cancelled or removed.
  async onMembershipChange({ eventId, userId, op, status }) {
    const stillMember = op !== 'DELETE' && status === 'CONFIRMED';
    if (stillMember) {
      this.forEachConnOf(userId, (c) => c.send({ type: 'rooms_changed' }));
      return;
    }
    const roomId = await this.store.roomIdForEvent(eventId);
    this.forEachConnOf(userId, (c) => {
      if (c.state.user.role === 'ADMIN') return;
      if (roomId && c.state.rooms.delete(roomId)) this.rooms.get(roomId)?.delete(c);
      c.send({ type: 'removed', roomId, eventId });
      c.send({ type: 'rooms_changed' });
    });
  }
}
