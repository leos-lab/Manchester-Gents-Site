// A copy of the app's mobile/src/lib/chatList.js, shared by the website chat.
// test/chatList.test.mjs runs the app's cases against both copies: change both together.
//
// The chat list, kept up to date without asking for it more than it needs:
// used by the app and, as a copy, the website. Plain JS, tested in Node
// (mobile/test/cases/chatList.mjs).

const WAIT_MS = 250; // others that follow (a read, a burst of messages) join in
const GAP_MS = 1000; // between one load and the next

// Loads the list when asked, never twice at once. Everything asked for within
// a moment gets one load, and anything asked for while one is on its way gets
// another after it, as that one may have missed what it's about.
//   load     () => Promise, which shows what it got
//   refresh  ({ now }) => Promise, done when a load asked for from then on is.
//            now: straight away (pulled down, just connected)
export function listRefresher({ load, now: clock = Date.now, setTimer = (fn, ms) => setTimeout(fn, ms), clearTimer = (id) => clearTimeout(id) }) {
  let timer = null;
  let loading = false;
  let wanted = null; // { promise, resolve, now } for the next load
  let last = -Infinity;

  const start = async () => {
    timer = null;
    const { resolve } = wanted;
    wanted = null;
    loading = true;
    last = clock();
    try {
      await load();
    } catch {
      // Offline: it's asked for again on connecting.
    }
    loading = false;
    resolve();
    if (wanted) plan();
  };

  const plan = () => {
    if (loading) return;
    if (timer !== null) {
      if (!wanted.now) return;
      clearTimer(timer);
      timer = null;
    }
    if (wanted.now) start();
    else timer = setTimer(start, Math.max(WAIT_MS, last + GAP_MS - clock()));
  };

  return {
    refresh({ now = false } = {}) {
      if (!wanted) {
        wanted = { now: false };
        wanted.promise = new Promise((resolve) => (wanted.resolve = resolve));
      }
      const { promise } = wanted;
      wanted.now = wanted.now || now === true;
      plan();
      return promise;
    },
    cancel() {
      if (timer !== null) clearTimer(timer);
      timer = null;
      wanted?.resolve();
      wanted = null;
    }
  };
}

// The list once a chat has just been read here: its count goes at once.
export function withRead(rooms, roomId) {
  if (!rooms.some((r) => r.id === roomId && (r.unread || r.unreadMentions))) return rooms;
  return rooms.map((r) => (r.id === roomId ? { ...r, unread: 0, unreadMentions: 0 } : r));
}

// Who sent the message a chat's row shows: "You: ", "Bertie: ", or nothing
// (the other member of a DM, an announcement, a line like "Bertie left", and
// chat servers that don't say).
export function lastSaidBy(room, myId) {
  const sender = room?.lastSender;
  if (!sender || !room.lastKind || room.lastKind === 'SYSTEM' || room.lastKind === 'ANNOUNCEMENT') return '';
  if (sender.id === myId) return 'You: ';
  if (room.kind === 'DIRECT') return '';
  const first = String(sender.name || '').trim().split(/\s+/)[0];
  return first ? `${first}: ` : '';
}

// The nights in the list, as text that changes when one is added or its own
// cover does (taken down, say). Their covers are asked for again then.
export function nightsKey(rooms) {
  const nights = new Map(rooms.filter((r) => r.eventId).map((r) => [r.eventId, r.coverImageUrl || null]));
  return JSON.stringify([...nights].sort(([a], [b]) => (a < b ? -1 : 1)));
}
