// Where you were in a chat, across folding or unfolding an iPhone Duo: the
// chat moves between the pushed screen and the pane beside the list, which is
// another copy of its screen (src/lib/duo.js). A new copy opens at the newest
// message and counts everything as seen, so without this the fold took you
// there, and marked read what waited below. The copy that goes leaves its
// place here for the one that comes; any other way of leaving a chat, opening
// one from the list, and signing out drop it. Tested in Node
// (test/chatPlace.test.mjs).
import { unseen } from './chatBelow.js';
import { leave, rejoin } from './chatWindow.js';

let held = null;

// The copy of `roomId` goes, because of the fold. `place` is null for one that
// hadn't opened yet (folded back quickly): the place left for it is still the
// one to go to.
export function holdPlace(roomId, place) {
  if (place) held = { roomId, place };
}

// The chat is left for good, or there's nothing to come back to.
export function dropPlace(roomId) {
  if (held?.roomId === roomId) held = null;
}

// The place for the copy that opens, once: either side's, as it may have been
// folded and unfolded under another screen. Only for one that's there because
// of a fold (`byFold`: the pane's, or the one folding pushes): the same chat
// opened from a notification, a profile or New message starts at its newest,
// and the place is gone.
export function takePlace(roomId, { byFold }) {
  if (held?.roomId !== roomId) return null;
  const { place } = held;
  held = null;
  return byFold ? place : null;
}

// Where the new copy goes: to a message ({ jump }), or back to where the old
// one was ({ id }). One picked in the search meanwhile (`wanted`, chatJump.js)
// comes first, as it's the last thing asked for. Null: it stays at its foot.
export function whereTo(place, wanted) {
  const jump = wanted || place.jump;
  if (jump) return { jump };
  return place.id ? { id: place.id } : null;
}

export const clearPlace = () => {
  held = null;
};

// A chat's place now, or null when opening it as usual is the same: at its
// foot with nothing new, or on its way there.
//   w, seen, myId  as in chatBelow.js
//   finding    a message it's on its way to ({ id, place? }), if any
//   toNewest   it's loading the newest messages, to go there
//   sticks     it keeps to its foot (chatFollow.js)
//   offset     how far it is from its foot
//   viewable   the ids on screen (a Set)
//   noted      { id, gap }: how far the newest message on screen was from the
//              foot of the list, when that was last measured
//   held       { id, gap }: where a fold has put it, or is still putting it,
//              and the member hasn't moved it since (chatHold.js). What it
//              says is on screen may not be, and a second fold would be off
//              by a little more.
// Gives { w, seen, id, gap, offset } or, on its way to a message, { …, jump }.
export function placeNow({ w, seen, myId, finding, toNewest, sticks, offset, viewable, noted, held }) {
  if (!seen || toNewest) return null;
  if (finding) return finding.place || { w, seen, jump: finding.id };
  if (held) return { w, seen, id: held.id, gap: held.gap, offset };
  if (!w.hasNewer && sticks) return unseen(w, seen, myId) ? { w, seen } : null;
  const id = w.messages.findLast((m) => !m.status && viewable.has(m.id))?.id;
  return { w, seen, id, gap: noted && noted.id === id ? noted.gap : 0, offset };
}

// The chat's window for the new copy, from the `joined` reply: what was
// loaded, and what came meanwhile. When that's more than a page, the newest
// page would replace the lot: then it's an older part of the chat, and the
// rest loads as it's scrolled to.
export function windowAt(place, reply) {
  const away = leave(place.w);
  const next = rejoin(away, reply);
  if (!place.id || next.messages.some((m) => m.id === place.id)) return next;
  return away.messages.some((m) => m.id === place.id) ? rejoin({ ...away, hasNewer: true }, reply) : next;
}

// How far the message's foot should be from the list's, where there's another
// shape of screen: as it was, but never so far below that none of it shows.
const SHOWS = 40;
export const gapFor = (gap, height) => Math.max(gap, Math.min(0, SHOWS - height));

// Whether the new copy's list has got to its place, looked at as a jump's
// landing is (chatJump.js; `row`, `list` as there, `newest` and `oldest` the
// rows at its ends, null when not drawn). Gives 'there', 'wait' (still
// moving), 'again' (scroll to it again), or 'lost' when it never got there.
//
// While the iPhone unfolds, the screen can be busy for well over a second: the
// list is asked to scroll and doesn't, then does all of it at once. So a few
// tries that did nothing say nothing: it's only as near as it gets when the
// list is at its end.
const NEAR = 2;
const MOST_LOOKS = 80;
const footOf = (row, list) => list.top + list.height - row.top - row.height;
export function placing(gap) {
  let looks = 0;
  let last = null;
  return ({ row, list, newest, oldest }) => {
    looks += 1;
    if (looks >= MOST_LOOKS) return 'lost';
    if (!(row?.height > 0 && list?.height > 0)) return 'again';
    const now = footOf(row, list);
    const moving = last === null || Math.abs(now - last) > 1;
    last = now;
    if (moving) return 'wait';
    const off = now - gapFor(gap, row.height);
    if (Math.abs(off) <= NEAR) return 'there';
    const atEnd = off > 0 ? oldest?.height > 0 && oldest.top >= list.top : newest?.height > 0 && footOf(newest, list) >= 0;
    return atEnd ? 'there' : 'again';
  };
}
