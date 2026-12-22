// A copy of the app's mobile/src/lib/chatWindow.js, shared by the website chat.
// test/chatSearch.test.mjs runs the app's cases against both copies: change both together.
//
// The part of a chat that's loaded: one unbroken run of its messages, never
// two with a gap between. Plain JS with no React Native imports so it can be
// tested in Node.
//
// Usually the run reaches the newest message, and live messages join its
// end. After a jump far back (a search result, an old quote) it's the
// messages around that one (`hasNewer`): scrolling down loads the rest, a
// page at a time, and what arrives live meanwhile waits until the run
// reaches it.
//
//   messages  oldest -> newest, what the list shows
//   waiting   live and unsent messages the run hasn't reached yet
//   hasOlder  there may be more before the run
//   hasNewer  the run stops short of the newest message
//   oldest, newest  where the loaded pages start and end ({ createdAt, id }),
//             kept apart from the list, as blocking someone takes theirs out
//             (at the newest end, `newest` only counts while `away`)
//   away      out of the room or offline (`leave`): messages may be missed
//             until it's joined again, so the newest end isn't certain
//   opened    goes up when the list is replaced rather than added to
//   breaks    goes up when live messages may have been missed (joined again)
//             or let go of (a jump away from the newest): "no more" from a
//             request made before then isn't believed
//
// Inputs are never changed. When nothing changes, the same window comes back.
import { insertMessage } from './chatMerge.js';

// The server's page of history. Older servers don't say whether there's
// more: then a full page means there may be.
export const PAGE_SIZE = 50;

export const EMPTY_WINDOW = { messages: [], waiting: [], hasOlder: false, hasNewer: false, oldest: null, newest: null, away: false, opened: 0, breaks: 0 };

const unsent = (m) => m.status === 'pending' || m.status === 'failed';
const placeOf = (m) => (m ? { createdAt: m.createdAt, id: m.id } : null);
const isBefore = (a, b) => (a.createdAt !== b.createdAt ? a.createdAt < b.createdAt : a.id < b.id);
const samePlace = (a, b) => a === b || Boolean(a && b && a.id === b.id && a.createdAt === b.createdAt);
const isCopy = (a, b) => a.id === b.id || Boolean(b.clientId && a.clientId === b.clientId);
const olderThan = (reply) => reply.hasOlder ?? (reply.messages || []).length >= PAGE_SIZE;

// A message in its place. An unsent one goes last, whatever this device's
// clock says, until the server gives it its time.
const put = (list, m) => (unsent(m) && !list.some((x) => isCopy(x, m)) ? [...list, m] : insertMessage(list, m));

// Puts each of `more` in its place. A copy that's already there stays (live
// changes have reached it), unless it's the unsent one of a sent message.
function addAll(list, more) {
  return more.reduce((all, m) => {
    const there = all.find((x) => isCopy(x, m));
    return there && !(unsent(there) && !unsent(m)) ? all : put(all, m);
  }, list);
}

// A page may have been read before a change that has since reached a waiting
// copy: that copy is used.
const latestCopies = (w, page) => (w.waiting.length ? page.map((m) => w.waiting.find((x) => x.id === m.id) || m) : page);

// The run has reached the newest message: what waited joins it, but for any
// from before the run (loaded with the rest when it's scrolled to).
function settle(w) {
  if (w.hasNewer || !w.waiting.length) return w;
  const ready = w.waiting.filter((m) => unsent(m) || !w.oldest || !isBefore(m, w.oldest));
  return { ...w, messages: addAll(w.messages, ready), waiting: [] };
}

// A list replaced by a page from elsewhere in the chat. Unsent messages wait,
// and so do any after the newest page (they came while it was on its way).
function replaceWith(w, page, { hasOlder, hasNewer }) {
  const last = page[page.length - 1];
  return settle({
    ...w,
    messages: latestCopies(w, page),
    waiting: addAll(w.waiting, w.messages.filter((m) => unsent(m) || (!hasNewer && (!last || isBefore(last, m))))),
    hasOlder,
    hasNewer,
    oldest: placeOf(page[0]),
    newest: placeOf(last),
    opened: w.opened + 1,
    breaks: hasNewer && !w.hasNewer ? w.breaks + 1 : w.breaks
  });
}

// What a page says about there being newer messages, asked for when `breaks`
// was this.
const newerThan = (w, reply, breaks) => Boolean(reply.hasNewer) || w.away || breaks !== w.breaks;

// The newest page (`joined`, or `history` with no place): the chat opening,
// or going back to the newest from a jump. `breaks` as it was when asked.
export function openLatest(w, reply, breaks = w.breaks) {
  return replaceWith(w, reply.messages || [], { hasOlder: olderThan(reply), hasNewer: newerThan(w, reply, breaks) });
}

// The messages around one (`history` with `around`). They join what's loaded
// when the two runs meet, otherwise they replace it.
export function openAround(w, reply, breaks = w.breaks) {
  const page = reply.messages || [];
  if (!page.length) return w;
  const first = placeOf(page[0]);
  const last = placeOf(page[page.length - 1]);
  const hasNewer = newerThan(w, reply, breaks);
  // At the newest end, everything after `oldest` is loaded, unless `away`.
  const ends = w.hasNewer || w.away;
  const meets = w.oldest && !isBefore(last, w.oldest) && (!ends || !isBefore(w.newest, first));
  if (!meets) return replaceWith(w, page, { hasOlder: Boolean(reply.hasOlder), hasNewer });
  const older = isBefore(first, w.oldest);
  const joined = {
    ...w,
    messages: addAll(w.messages, latestCopies(w, page)),
    hasOlder: older ? Boolean(reply.hasOlder) : w.hasOlder,
    oldest: older ? first : w.oldest
  };
  if (!ends || !isBefore(w.newest, last)) return joined;
  // Past the loaded end: anything after the page isn't known to follow it.
  const after = joined.messages.filter((m) => unsent(m) || isBefore(last, m));
  return settle({
    ...joined,
    messages: joined.messages.filter((m) => !after.includes(m)),
    waiting: addAll(w.waiting, after),
    hasNewer,
    newest: last
  });
}

// The page before `from` (the window's `oldest` when it was asked for). A
// page for a list that's since been replaced isn't used.
export function addOlder(w, reply, from) {
  if (!samePlace(w.oldest, from)) return w;
  const page = reply.messages || [];
  return { ...w, messages: addAll(w.messages, page), hasOlder: olderThan(reply), oldest: placeOf(page[0]) || w.oldest };
}

// The page after `from` (the window's `newest` when it was asked for, with
// `breaks` as it was then).
export function addNewer(w, reply, from, breaks) {
  if (!w.hasNewer || !samePlace(w.newest, from)) return w;
  const page = reply.messages || [];
  if (!page.length && newerThan(w, reply, breaks)) return w;
  return settle({
    ...w,
    messages: addAll(w.messages, latestCopies(w, page)),
    hasNewer: newerThan(w, reply, breaks),
    newest: placeOf(page[page.length - 1]) || w.newest
  });
}

// Out of the room for now (out of sight), or offline: see `away`. What waited
// is let go of, but for unsent messages: it may be edited or deleted
// meanwhile, so it's loaded again when it's scrolled to.
export function leave(w) {
  if (w.away) return w;
  const sent = w.messages.filter((m) => !unsent(m));
  return { ...w, away: true, newest: w.hasNewer ? w.newest : placeOf(sent[sent.length - 1]), waiting: w.waiting.filter(unsent) };
}

// The chat joined again (back online, back in sight), with its newest page.
// At the newest end that's merged in, or, when more was missed than one page
// holds, opened instead. Further back nothing's shown yet: scrolling down
// loads it (what's already on screen there: see `refresh`).
export function rejoin(w, reply) {
  const page = reply.messages || [];
  const first = placeOf(page[0]);
  const last = placeOf(page[page.length - 1]);
  // One that came just as it was left may have changed since, like those
  // `leave` lets go of. Any after the page came since joining: they're kept.
  const waiting = w.waiting.filter((m) => unsent(m) || !last || isBefore(last, m));
  const next = { ...w, waiting, away: false, breaks: w.breaks + 1 };
  if (w.hasNewer || !page.length) return next;
  const sent = w.messages.filter((m) => !unsent(m));
  const older = sent.filter((m) => isBefore(m, first));
  // How far the list surely had everything: when it went away, else its end.
  const until = w.away ? w.newest : placeOf(sent[sent.length - 1]);
  if (until && isBefore(until, first) && olderThan(reply)) return openLatest(next, reply);
  // The server's copies are the latest; what's loaded either side stays (one
  // may have come live while the page was on its way).
  return {
    ...next,
    messages: addAll([...older, ...page], w.messages.filter((m) => unsent(m) || isBefore(last, m))),
    hasOlder: older.length ? w.hasOlder : olderThan(reply),
    oldest: older.length ? w.oldest : first
  };
}

// After joining again (`reply`, once `rejoin` has had it): the message to ask
// for `history` around, for `refresh`. That's the one in the middle of the
// screen (`inView`, its id), or of the list if that isn't known. Null when
// the reply has brought its latest copy already.
export function refreshAround(w, reply, inView) {
  const sent = w.messages.filter((m) => !unsent(m));
  const middle = sent.find((m) => m.id === inView) || sent[Math.floor(sent.length / 2)];
  return !middle || (reply.messages || []).some((m) => m.id === middle.id) ? null : middle.id;
}

// The server's latest copies of loaded messages (a `history` page), in their
// places: edited, deleted or reacted to while away. Nothing's added or taken
// out. `asked` is the window's `messages` when the page was asked for: one
// that has changed since is newer than the page, and stays.
export function refresh(w, reply, asked) {
  const fresh = new Map((reply.messages || []).map((m) => [m.id, m]));
  const before = new Set(asked);
  if (!w.messages.some((m) => fresh.has(m.id) && before.has(m))) return w;
  return { ...w, messages: w.messages.map((m) => (before.has(m) && fresh.get(m.id)) || m) };
}

// A live message, or your own just sent (or being sent): in its place if the
// run reaches the newest, otherwise it waits. A copy already shown is
// replaced where it is.
export function receive(w, message) {
  if (!w.hasNewer || w.messages.some((m) => isCopy(m, message))) {
    const messages = put(w.messages, message);
    const waiting = w.waiting.some((m) => isCopy(m, message)) ? w.waiting.filter((m) => !isCopy(m, message)) : w.waiting;
    return messages === w.messages && waiting === w.waiting ? w : { ...w, messages, waiting };
  }
  return { ...w, waiting: put(w.waiting, message) };
}

// A change to the messages (an edit, a reaction, someone blocked):
// `change(list)` gives the new list, for those shown and those waiting.
export function changeMessages(w, change) {
  const messages = change(w.messages);
  const waiting = w.waiting.length ? change(w.waiting) : w.waiting;
  return messages === w.messages && waiting === w.waiting ? w : { ...w, messages, waiting };
}
